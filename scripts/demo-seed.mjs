#!/usr/bin/env node
/**
 * Demo-account seeder for marketing screenshots and recordings.
 *
 * Fills one fictional DEMO account from design/landing/demo-fixture.json through the app's normal
 * authenticated APIs (bearer token, same headers as a same-origin web client), so every server rule,
 * quota and invariant applies. It never writes SQL and never deletes or resets anything.
 *
 * - Dry run is the default and is fully offline: it validates the fixture, resolves dates for the capture
 *   day and prints the planned operations. Pass --apply to write.
 * - Credentials: <main checkout>/_ops/demo/accounts.json  { "<login>": { "email", "password" } }; the login defaults to the
 *   fixture account name, and --login seeds the same fixture into another identity (a rehearsal account).
 * - Manifest of created IDs: <main checkout>/_ops/demo/manifest-<login>.json. Re-runs skip items already
 *   in it; creates also carry deterministic client IDs, so a replayed create returns the existing row.
 * - Any failed request stops the run (no blind retries). Completed items stay in the manifest.
 *
 * Usage: node scripts/demo-seed.mjs --account <archive|beginning> [--login <key>] [--apply] [--pro] [--media]
 *          [--capture-date YYYY-MM-DD] [--base-url http://127.0.0.1:3102] [--allow-host]
 */

import { execFileSync, execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv, promisify } from 'node:util';
import { z } from 'zod';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE_PATH = join(REPO, 'design/landing/demo-fixture.json');
const PHOTO_DIR = join(REPO, 'design/landing/photos');
const DEFAULT_BASE_URL = 'http://127.0.0.1:3102';
const CONCURRENCY = 3;
const MEDIA_CONCURRENCY = 2;
const REQUEST_TIMEOUT_MS = 120_000;
const PART_BYTES = 10 * 1024 * 1024; // MEDIA_UPLOAD_PART_MAX_BYTES
const LIMITS = { original: 25 * 1024 * 1024, display: 8 * 1024 * 1024, thumb: 2 * 1024 * 1024 };
const FREE_MAX_STORY_ITEMS = 8; // PLAN_LIMITS.free.maxStoryItems
// Mirrors createDefaultStoryCategories() (lib/domain/story.ts); colorKey is only the fallback when a category is off.
const STORY_CATEGORY_SWATCH = { work: 'blue', learning: 'violet', home: 'amber', health: 'emerald', relationships: 'rose', travel: 'cyan' };
const MOOD_OPTIONS = ['great', 'okay', 'challenging']; // default "mood" status series options
const MILESTONE_THRESHOLDS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000]; // server/db/repositories/home.ts

// ---------- CLI ----------

function usage(exitCode = 0) {
  console.log(`Usage: node scripts/demo-seed.mjs --account <archive|beginning> [options]

  --account <name>        archive | beginning: the fixture profile (required)
  --login <key>           Credentials key and manifest name (default: the --account name), e.g. rehearsal-archive
  --dry-run               Validate and print the plan without network access (default)
  --apply                 Sign in and write through the app APIs
  --pro                   Set the account to Pro via the dev-only /api/dev/billing-plan route
  --media                 Upload photos from design/landing/photos/<slot>.jpg (a missing file refuses --apply)
  --capture-date <date>   YYYY-MM-DD the screenshots are taken on (default: manifest's, else today in the account timezone)
  --base-url <url>        App origin (default ${DEFAULT_BASE_URL}, the w2 dev server on preview)
  --allow-host            Allow a base URL that is not localhost/127.0.0.1`);
  process.exit(exitCode);
}

function parseArgs(argv) {
  const opts = { account: null, login: null, apply: false, pro: false, media: false, captureDate: null, baseUrl: DEFAULT_BASE_URL, allowHost: false };
  const args = [...argv];
  while (args.length) {
    const arg = args.shift();
    if (arg === '-h' || arg === '--help') usage(0);
    else if (arg === '--account') opts.account = args.shift() ?? null;
    else if (arg === '--login') opts.login = args.shift() ?? null;
    else if (arg === '--dry-run') opts.apply = false;
    else if (arg === '--apply') opts.apply = true;
    else if (arg === '--pro') opts.pro = true;
    else if (arg === '--media') opts.media = true;
    else if (arg === '--capture-date') opts.captureDate = args.shift() ?? null;
    else if (arg === '--base-url') opts.baseUrl = String(args.shift() ?? '').replace(/\/+$/, '');
    else if (arg === '--allow-host') opts.allowHost = true;
    else fail(`Unknown option: ${arg}`);
  }
  if (argv.includes('--dry-run') && argv.includes('--apply')) fail('Pass either --dry-run or --apply, not both.');
  if (!['archive', 'beginning'].includes(opts.account)) fail('--account must be "archive" or "beginning".');
  opts.login ??= opts.account;
  if (!/^[a-z0-9-]+$/.test(opts.login)) fail('--login must be lowercase letters, digits and dashes.');
  // The final accounts only ever take their own profile, so a rehearsal can never write into them by mistake.
  if (['archive', 'beginning'].includes(opts.login) && opts.login !== opts.account) fail(`--login ${opts.login} is a final demo account; it only takes --account ${opts.login}.`);
  if (opts.captureDate !== null && !isDateKey(opts.captureDate)) fail('--capture-date must be a valid YYYY-MM-DD date.');
  return opts;
}

function fail(message, code = 1) {
  console.error(`[demo-seed] ${message}`);
  process.exit(code);
}

// ---------- Dates (UTC arithmetic; mirrors server/db/repositories/home.ts) ----------

function isDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return y >= 1900 && y <= 2100 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}
const keyOf = (date) => date.toISOString().slice(0, 10);
const partsOf = (key) => key.split('-').map(Number);
const lastDayOfMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
function addDays(key, n) {
  const [y, m, d] = partsOf(key);
  return keyOf(new Date(Date.UTC(y, m - 1, d + n)));
}
function addMonths(key, n) {
  const [y, m, d] = partsOf(key);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const ty = first.getUTCFullYear();
  const tm = first.getUTCMonth() + 1;
  return `${ty}-${String(tm).padStart(2, '0')}-${String(Math.min(d, lastDayOfMonth(ty, tm))).padStart(2, '0')}`;
}
function anniversaryInYear(key, year) {
  const [, m, d] = partsOf(key);
  return `${year}-${String(m).padStart(2, '0')}-${String(Math.min(d, lastDayOfMonth(year, m))).padStart(2, '0')}`;
}
function todayIn(timeZone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
/** Fixture Story dates are YYYY-MM (month precision) or YYYY-MM-DD (day). The API takes the projected day key. */
function storyDate(value, boundary) {
  if (/^\d{4}-\d{2}$/.test(value)) {
    const [y, m] = value.split('-').map(Number);
    return { date: boundary === 'end' ? `${value}-${String(lastDayOfMonth(y, m)).padStart(2, '0')}` : `${value}-01`, precision: 'month' };
  }
  return { date: value, precision: 'day' };
}

// ---------- Fixture ----------

const storyDateSchema = z.string().refine((v) => isDateKey(v) || (/^\d{4}-\d{2}$/.test(v) && isDateKey(`${v}-01`)), 'Use YYYY-MM or YYYY-MM-DD');
const slotSchema = z.string().regex(/^[a-z0-9-]+$/);
const tagIdSchema = z.string().min(1).max(48);
const journalItemBase = {
  key: z.string().min(1),
  mood: z.enum(MOOD_OPTIONS),
  tags: z.array(tagIdSchema).max(2),
  summary: z.string().trim().min(1).max(280),
  body: z.string().trim().min(1).max(4000),
  photos: z.array(slotSchema).default([])
};
const accountSettingsShape = {
  timezone: z.string().min(1),
  reminderSettings: z.object({ deliveryOptIn: z.boolean(), reactivationEnabled: z.boolean() }).strict(),
  analyticsConsent: z.enum(['denied']).optional()
};
const fixtureSchema = z.object({
  version: z.literal(1),
  about: z.string().optional(),
  persona: z.record(z.string(), z.unknown()),
  accounts: z.object({
    beginning: z.object({ description: z.string().optional(), ...accountSettingsShape }).strict(),
    archive: z.object({
      description: z.string().optional(),
      ...accountSettingsShape,
      preferences: z.record(z.string(), z.unknown()),
      story: z.object({
        phases: z.array(z.object({
          key: z.string().min(1), title: z.string().trim().min(1).max(120), start: storyDateSchema, end: storyDateSchema.nullable(),
          categoryId: z.string().min(1).max(48).nullable(), colorKey: z.string().min(1).max(32).optional(),
          description: z.string().max(2000).nullable().optional(), photo: slotSchema.optional()
        }).strict()),
        events: z.array(z.object({
          // '@1y': exactly one year before the capture date, so a trip can match the 1-year journal anniversary
          key: z.string().min(1), title: z.string().trim().min(1).max(120), date: z.union([storyDateSchema, z.literal('@1y')]),
          categoryId: z.string().min(1).max(48).nullable(), colorKey: z.string().min(1).max(32).optional(),
          description: z.string().max(2000).nullable().optional(), photo: slotSchema.optional()
        }).strict())
      }).strict(),
      journal: z.object({
        statusSeriesId: z.literal('mood'),
        entries: z.array(z.object({ ...journalItemBase, offset: z.number().int().max(-1) }).strict()),
        anniversaries: z.array(z.object({ ...journalItemBase, lookback: z.enum(['1y', '6m']) }).strict())
      }).strict(),
      habits: z.array(z.object({
        key: z.string().min(1), title: z.string().min(1).max(120), description: z.string().nullable().optional(),
        startOffset: z.number().int().max(0),
        config: z.record(z.string(), z.unknown()),
        entries: z.array(z.object({ offset: z.number().int().max(-1), value: z.number().positive(), note: z.string().max(500).optional() }).strict()).optional(),
        daily: z.object({ from: z.number().int(), to: z.number().int().max(-1), skip: z.array(z.number().int()).default([]) }).strict().optional()
      }).strict())
    }).strict()
  }).strict()
}).strict();

async function loadFixture() {
  const raw = JSON.parse(await readFile(FIXTURE_PATH, 'utf8'));
  const parsed = fixtureSchema.safeParse(raw);
  if (!parsed.success) {
    fail(`Fixture is invalid:\n${parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n')}`);
  }
  return parsed.data;
}

/** Deterministic UUID-shaped client ID: a replayed create returns the existing row instead of duplicating it. */
function stableId(userId, key) {
  const hex = createHash('sha256').update(`all-my-days-demo:${userId}:${key}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// ---------- Plan ----------

function buildPlan(fixture, accountName, captureDate, opts) {
  const account = fixture.accounts[accountName];
  const errors = [];
  const warnings = [];
  const notes = [];
  const plan = { account: accountName, captureDate, settings: account, preferences: null, phases: [], events: [], days: [], habits: [], media: [] };
  if (accountName !== 'archive') return { plan, errors, warnings, notes };

  const at = (offset) => addDays(captureDate, offset);
  plan.preferences = account.preferences;
  const tagIds = new Set((account.preferences.journalTags ?? []).map((tag) => tag.id));
  const categoryIds = new Set(Object.keys(STORY_CATEGORY_SWATCH));

  for (const phase of account.story.phases) {
    const start = storyDate(phase.start, 'start');
    const end = phase.end ? storyDate(phase.end, 'end') : null;
    if (end && end.date < start.date) errors.push(`Phase ${phase.key}: end is before start`);
    if (start.date > captureDate || (end && end.date > captureDate)) errors.push(`Phase ${phase.key}: dates must not be after the capture date`);
    if (phase.categoryId && !categoryIds.has(phase.categoryId)) errors.push(`Phase ${phase.key}: unknown category ${phase.categoryId}`);
    plan.phases.push({
      key: `phase:${phase.key}`,
      body: {
        title: phase.title, startDate: start.date, startDatePrecision: start.precision,
        endDate: end?.date ?? null, endDatePrecision: end?.precision ?? null,
        categoryId: phase.categoryId, colorKey: phase.colorKey ?? STORY_CATEGORY_SWATCH[phase.categoryId] ?? 'violet',
        description: phase.description ?? null
      },
      photo: phase.photo ?? null
    });
  }
  // STORY_PHASE_MAX_SIMULTANEOUS = 3
  for (const phase of plan.phases) {
    const overlapping = plan.phases.filter((other) => other.body.startDate <= phase.body.startDate
      && (other.body.endDate ?? '9999-12-31') >= phase.body.startDate).length;
    if (overlapping > 3) errors.push(`${phase.key}: more than 3 phases overlap at ${phase.body.startDate}`);
  }

  const yearBack = anniversaryInYear(captureDate, partsOf(captureDate)[0] - 1);
  for (const event of account.story.events) {
    const date = storyDate(event.date === '@1y' ? yearBack : event.date, 'start');
    if (date.date > captureDate) errors.push(`Event ${event.key}: date is after the capture date`);
    if (event.categoryId && !categoryIds.has(event.categoryId)) errors.push(`Event ${event.key}: unknown category ${event.categoryId}`);
    plan.events.push({
      key: `event:${event.key}`,
      body: {
        title: event.title, eventDate: date.date, eventDatePrecision: date.precision, categoryId: event.categoryId,
        colorKey: event.colorKey ?? STORY_CATEGORY_SWATCH[event.categoryId] ?? 'violet', description: event.description ?? null
      },
      photo: event.photo ?? null
    });
  }
  const storyKeys = [...plan.phases, ...plan.events].map((item) => item.key);
  if (new Set(storyKeys).size !== storyKeys.length) errors.push('Story keys must be unique');

  // Home shows ONE resurfacing card per day, frozen on first view. On the capture day the 1-year anniversary must
  // outscore everything else: recent journal days (yesterday..3 days ago) and the temporary week/month/quarter test
  // lookbacks would compete, so ordinary entries are moved off those dates.
  const fireworks = account.journal.anniversaries.find((item) => item.lookback === '1y');
  const year = partsOf(captureDate)[0];
  const halfYearBack = addMonths(captureDate, -6);
  if (anniversaryInYear(yearBack, year) !== captureDate) errors.push(`Capture date ${captureDate} cannot host an exact 1-year anniversary (leap day); pick another date`);
  if (addMonths(halfYearBack, 6) !== captureDate) errors.push(`Capture date ${captureDate} cannot host an exact 6-month anniversary (month-end clamp); pick another date`);
  const protectedDates = new Set([at(-1), at(-2), at(-3), at(-7), addMonths(captureDate, -1), addMonths(captureDate, -3)]);
  const usedDates = new Set();
  const pushDay = (item, date, kind) => {
    for (const tag of item.tags) if (!tagIds.has(tag)) errors.push(`Journal ${item.key}: tag "${tag}" is not in preferences.journalTags`);
    if (usedDates.has(date)) errors.push(`Journal ${item.key}: date ${date} is used twice`);
    usedDates.add(date);
    plan.days.push({
      key: `day:${item.key}`, date, kind,
      body: { text: item.summary, journalEntry: item.body, statusSelections: { [account.journal.statusSeriesId]: item.mood }, tagIds: item.tags },
      photos: item.photos
    });
  };
  for (const item of account.journal.anniversaries) pushDay(item, item.lookback === '1y' ? yearBack : halfYearBack, `anniversary ${item.lookback}`);
  for (const item of [...account.journal.entries].sort((a, b) => b.offset - a.offset)) {
    let date = at(item.offset);
    const original = date;
    while (protectedDates.has(date) || usedDates.has(date)) date = addDays(date, -1);
    if (date !== original) notes.push(`Journal ${item.key} moved ${original} -> ${date} so it cannot outrank the anniversary card`);
    pushDay(item, date, 'entry');
  }
  plan.days.sort((a, b) => a.date.localeCompare(b.date));
  if (!fireworks?.photos.length) warnings.push('The 1-year anniversary has no photo; it then scores below a photo memory on the 1-month lookback');

  for (const habit of account.habits) {
    const startDate = at(habit.startOffset);
    const entries = [];
    for (const entry of habit.entries ?? []) entries.push({ date: at(entry.offset), value: entry.value, note: entry.note ?? null });
    if (habit.daily) {
      const skip = new Set(habit.daily.skip);
      for (let offset = habit.daily.from; offset <= habit.daily.to; offset += 1) {
        if (!skip.has(offset)) entries.push({ date: at(offset), value: 1, note: null });
      }
    }
    entries.sort((a, b) => a.date.localeCompare(b.date));
    if (new Set(entries.map((e) => e.date)).size !== entries.length) errors.push(`Habit ${habit.key}: duplicate entry dates`);
    if (entries.some((e) => e.date < startDate)) errors.push(`Habit ${habit.key}: entries before its start date`);
    const config = { ...habit.config, applyScope: 'history', effectiveFrom: startDate };
    const measured = config.trackingMode === 'measured';
    const milestones = habitMilestones(config, entries);
    for (const milestone of milestones) {
      if (milestone.date === at(-1) || milestone.date === at(-2)) {
        errors.push(`Habit ${habit.key}: ${milestone.label} lands on ${milestone.date}; a fresh milestone card would replace the anniversary on the capture day`);
      }
    }
    plan.habits.push({
      key: `habit:${habit.key}`, fixtureKey: habit.key, title: habit.title, milestones,
      body: { title: habit.title, description: habit.description ?? null, startDate, config },
      entries: entries.map((e) => ({ key: `habit-entry:${habit.key}:${e.date}`, date: e.date, body: measured ? { valueNumber: e.value, note: e.note } : { valueCount: e.value, note: e.note } }))
    });
  }

  for (const item of [...plan.phases, ...plan.events]) {
    if (item.photo) plan.media.push({ key: `media:${item.key}:${item.photo}`, target: item.key.startsWith('phase:') ? 'phase' : 'event', ownerKey: item.key, slot: item.photo });
  }
  for (const day of plan.days) {
    day.photos.forEach((slot, index) => plan.media.push({ key: `media:${day.key}:${index}:${slot}`, target: 'day', ownerKey: day.key, date: day.date, slot }));
  }

  const storyCollisions = plan.events.filter((e) => e.body.eventDatePrecision === 'day' && e.body.eventDate.slice(5) === captureDate.slice(5));
  for (const event of storyCollisions) notes.push(`${event.key} has its exact anniversary on the capture day (scores below the 1-year journal card)`);
  if (!opts.media && plan.media.length) notes.push(`${plan.media.length} photo attachments are planned but skipped without --media`);
  return { plan, errors, warnings, notes };
}

/** Milestone dates per server rules: once-per-day yes/no -> day streaks, other yes/no -> check-in counts,
 * measured distance -> cumulative total. */
function habitMilestones(config, entries) {
  const out = [];
  let count = 0;
  let total = 0;
  let streak = 0;
  let previous = null;
  const ti = { streak: 0, count: 0, total: 0 };
  const isBoolean = config.trackingMode === 'boolean';
  const oncePerDay = isBoolean && Boolean(config.boolean?.oncePerDay);
  const cumulative = !isBoolean && ['distance', 'volume', 'energy', 'money', 'time'].includes(config.measured?.category);
  const unit = config.measured?.goalUnit || config.measured?.unit || '';
  for (const entry of entries) {
    count += 1;
    total += entry.value;
    streak = previous && addDays(previous, 1) === entry.date ? streak + 1 : 1;
    previous = entry.date;
    const hit = (kind, value, label) => {
      while (ti[kind] < MILESTONE_THRESHOLDS.length && value >= MILESTONE_THRESHOLDS[ti[kind]]) {
        out.push({ date: entry.date, label: `${MILESTONE_THRESHOLDS[ti[kind]]} ${label}` });
        ti[kind] += 1;
      }
    };
    if (oncePerDay) hit('streak', streak, 'day streak');
    else if (cumulative) hit('total', total, `${unit} total`);
    else hit('count', count, 'check-ins');
  }
  return out;
}

// ---------- Media preparation (original + optional display copy + thumbnail, as the web client makes them) ----------

const execFileAsync = promisify(execFile);
let ffmpegAvailable = null;
function hasFfmpeg() {
  if (ffmpegAvailable === null) {
    try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); ffmpegAvailable = true; } catch { ffmpegAvailable = false; }
  }
  return ffmpegAvailable;
}

/** Width/height from the JPEG SOF segment plus the EXIF orientation tag (1 when absent); null when unreadable. */
function jpegInfo(bytes) {
  try {
    return readJpegInfo(bytes);
  } catch {
    return null;
  }
}

function readJpegInfo(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let orientation = 1;
  let offset = 2;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) { offset += 1; continue; }
    const marker = bytes[offset + 1];
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (marker === 0xe1 && bytes.toString('ascii', offset + 4, offset + 8) === 'Exif') {
      const tiff = offset + 10;
      const little = bytes.toString('ascii', tiff, tiff + 2) === 'II';
      const u16 = (at) => (little ? bytes.readUInt16LE(at) : bytes.readUInt16BE(at));
      const u32 = (at) => (little ? bytes.readUInt32LE(at) : bytes.readUInt32BE(at));
      const ifd = tiff + u32(tiff + 4);
      for (let i = 0, n = u16(ifd); i < n; i += 1) {
        if (u16(ifd + 2 + i * 12) === 0x0112) orientation = u16(ifd + 2 + i * 12 + 8);
      }
    }
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: (bytes[offset + 5] << 8) | bytes[offset + 6], width: (bytes[offset + 7] << 8) | bytes[offset + 8], orientation };
    }
    offset += 2 + length;
  }
  return null;
}

async function resizeJpeg(input, output, maxDim, quality) {
  await execFileAsync('ffmpeg', ['-v', 'error', '-y', '-i', input, '-vf',
    `scale=w='min(${maxDim},iw)':h='min(${maxDim},ih)':force_original_aspect_ratio=decrease`, '-frames:v', '1', '-q:v', String(quality), output]);
  const bytes = await readFile(output);
  return { bytes, info: jpegInfo(bytes) };
}

const preparedSlots = new Map();
async function prepareSlot(slot, workDir) {
  if (preparedSlots.has(slot)) return preparedSlots.get(slot);
  const promise = (async () => {
    const path = join(PHOTO_DIR, `${slot}.jpg`);
    if (!existsSync(path)) return { skip: `missing ${path}` };
    const original = await readFile(path);
    const info = jpegInfo(original);
    if (!info) return { skip: `${slot}.jpg is not a JPEG` };
    if (info.orientation !== 1) return { skip: `${slot}.jpg has EXIF orientation ${info.orientation}; save it upright without rotation metadata` };
    if (original.length > LIMITS.original) return { skip: `${slot}.jpg is larger than 25 MB` };
    if (!hasFfmpeg()) return { skip: 'ffmpeg is not installed (needed to make the thumbnail)' };
    // Client rule (app/utils/mediaClient.ts): JPEGs over 600 KB get a 2048px viewing copy when it saves >20%.
    let display = null;
    if (original.length > 600 * 1024) {
      const candidate = await resizeJpeg(path, join(workDir, `${slot}.display.jpg`), 2048, 4);
      if (candidate.info && candidate.bytes.length < original.length * 0.8 && candidate.bytes.length <= LIMITS.display) display = candidate;
    }
    const thumb = await resizeJpeg(display ? join(workDir, `${slot}.display.jpg`) : path, join(workDir, `${slot}.thumb.jpg`), 512, 4);
    if (!thumb.info || thumb.bytes.length > LIMITS.thumb) return { skip: `could not make a thumbnail for ${slot}.jpg` };
    return { slot, original: { bytes: original, info }, display, thumb };
  })();
  preparedSlots.set(slot, promise);
  return promise;
}

// ---------- HTTP ----------

class ApiError extends Error {
  constructor(method, path, status, message) {
    super(`${method} ${path} -> ${status || 'network error'}: ${message}`);
    this.status = status;
  }
}

function createClient(baseUrl, accessToken) {
  const origin = new URL(baseUrl).origin;
  return async function api(method, path, { json, bytes, headers = {} } = {}) {
    const unsafe = !['GET', 'HEAD'].includes(method);
    const init = {
      method,
      headers: {
        accept: 'application/json',
        authorization: `Bearer ${accessToken}`,
        // A same-origin browser request always labels unsafe methods with its Origin; dev routes check it.
        ...(unsafe ? { origin } : {}),
        ...(json !== undefined ? { 'content-type': 'application/json' } : {}),
        ...headers
      },
      body: json !== undefined ? JSON.stringify(json) : bytes,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    };
    let response;
    try {
      response = await fetch(`${baseUrl}${path}`, init);
    } catch (error) {
      throw new ApiError(method, path, 0, error?.name === 'TimeoutError' ? 'timed out (outcome unknown)' : String(error?.message || error));
    }
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!response.ok) throw new ApiError(method, path, response.status, data?.statusMessage || data?.message || String(text).slice(0, 200));
    return data;
  };
}

const unwrap = (value) => (value && typeof value === 'object' && 'data' in value ? value.data : value);

/** Same steps as useAppMultipartUpload: reserve -> create -> upload parts -> complete. */
async function uploadFile(api, userId, mediaId, role, bytes) {
  const pathname = `users/${userId}/media/${mediaId}/${role}.jpg`;
  const reservation = await api('POST', '/api/media/reservations', {
    json: { mediaId, expectedBytes: bytes.length, contentType: 'image/jpeg', allowedPathnames: [pathname] }
  });
  const query = (extra) => `?${new URLSearchParams({ reservationId: reservation.id, ...extra })}`;
  let state = null;
  try {
    state = unwrap(await api('POST', `/api/media/blob/create/${pathname}${query({})}`, { headers: { 'x-nuxthub-file-content-type': 'image/jpeg' } }));
    if (state?.pathname !== pathname || !state.uploadId) throw new Error('Storage returned an unexpected multipart identity');
    const parts = [];
    for (let partNumber = 1, start = 0; start < bytes.length; partNumber += 1, start += PART_BYTES) {
      const chunk = bytes.subarray(start, Math.min(start + PART_BYTES, bytes.length));
      parts.push(unwrap(await api('PUT', `/api/media/blob/upload/${pathname}${query({ uploadId: state.uploadId, partNumber: String(partNumber) })}`, { bytes: chunk })));
    }
    const done = unwrap(await api('POST', `/api/media/blob/complete/${pathname}${query({ uploadId: state.uploadId })}`, { json: { parts } }));
    if (done?.pathname !== pathname) throw new Error('Storage completed an unexpected pathname');
    return pathname;
  } catch (error) {
    if (state?.uploadId) await api('DELETE', `/api/media/blob/abort/${pathname}${query({ uploadId: state.uploadId })}`).catch(() => undefined);
    else await api('DELETE', `/api/media/reservations/${encodeURIComponent(reservation.id)}`).catch(() => undefined);
    throw error;
  }
}

// ---------- Manifest ----------

function opsDir() {
  if (process.env.DEMO_OPS_DIR) return process.env.DEMO_OPS_DIR;
  // _ops lives in the main checkout (gitignored), shared by every slot clone under <main>/_slots/<slot>.
  const slotMatch = /^(.*)\/_slots\/[^/]+$/.exec(REPO);
  return join(slotMatch ? slotMatch[1] : REPO, '_ops', 'demo');
}

function createManifestStore(path, initial) {
  const manifest = initial;
  let chain = Promise.resolve();
  const flush = () => {
    chain = chain.then(async () => {
      manifest.updatedAt = new Date().toISOString();
      await mkdir(dirname(path), { recursive: true });
      await writeFile(`${path}.tmp`, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });
      await rename(`${path}.tmp`, path);
    });
    return chain;
  };
  return {
    manifest,
    has: (key) => Boolean(manifest.items[key]),
    get: (key) => manifest.items[key],
    record: (key, value) => { manifest.items[key] = { ...value, at: new Date().toISOString() }; return flush(); },
    flush
  };
}

// ---------- Runner ----------

async function pool(items, limit, worker) {
  let index = 0;
  let failure = null;
  const run = async () => {
    while (!failure && index < items.length) {
      const item = items[index++];
      try { await worker(item); } catch (error) { failure ??= { error, item }; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  if (failure) {
    failure.error.item = failure.item.key;
    throw failure.error;
  }
}

/** Same files the dev server reads (.env.local wins); real environment variables win over both. */
async function loadEnv() {
  const env = {};
  for (const file of ['.env', '.env.local']) {
    const path = join(REPO, file);
    if (existsSync(path)) Object.assign(env, parseEnv(await readFile(path, 'utf8')));
  }
  return { ...env, ...process.env };
}

async function loadCredentials(accountName, path) {
  const instructions = `Create ${path} (outside the repo, chmod 600) with:
  {
    "archive":   { "email": "<demo archive email>",   "password": "<password>" },
    "beginning": { "email": "<demo beginning email>", "password": "<password>" }
  }
Both accounts must first be created through the normal web signup on the preview app (and the email confirmed).`;
  if (!existsSync(path)) return { error: `Missing ${path}.\n${instructions}` };
  let creds;
  try { creds = JSON.parse(await readFile(path, 'utf8'))?.[accountName]; } catch { return { error: `${path} is not valid JSON.\n${instructions}` }; }
  if (!creds?.email || !creds?.password) return { error: `${path} has no "${accountName}" email/password.\n${instructions}` };
  return { creds };
}

async function signIn(env, creds) {
  if (!env.SUPABASE_URL || !env.SUPABASE_KEY) fail('SUPABASE_URL / SUPABASE_KEY are not set (.env/.env.local).');
  const response = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ email: creds.email, password: creds.password }),
    signal: AbortSignal.timeout(30_000)
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.access_token) fail(`Sign-in failed (${response.status}): ${data?.error_description || data?.msg || data?.error || 'unknown error'}`);
  if (String(data.user?.email || '').toLowerCase() !== creds.email.toLowerCase()) fail('Signed-in email does not match the configured demo email; refusing.');
  return { accessToken: data.access_token, userId: data.user.id, email: data.user.email };
}

function printPlan(plan, opts, { errors, warnings, notes }, manifestStore) {
  const skipped = (items) => (manifestStore ? items.filter((item) => manifestStore.has(item.key)).length : 0);
  const line = (label, items) => console.log(`  ${label.padEnd(26)} ${String(items.length).padStart(4)}${skipped(items) ? `  (${skipped(items)} already in manifest)` : ''}`);
  const entries = plan.habits.flatMap((habit) => habit.entries);
  console.log(`\n[demo-seed] ${opts.apply ? 'APPLY' : 'DRY RUN (no network)'}: account=${plan.account} capture-date=${plan.captureDate} base-url=${opts.baseUrl}`);
  console.log('Operations:');
  if (opts.pro) console.log('  POST /api/dev/billing-plan  {"plan":"pro"}');
  console.log(`  PUT  /api/reminders/settings  timezone=${plan.settings.timezone} deliveryOptIn=${plan.settings.reminderSettings.deliveryOptIn} reactivationEnabled=${plan.settings.reminderSettings.reactivationEnabled}`);
  if (plan.settings.analyticsConsent) console.log(`  PUT  /api/analytics/consent  state=${plan.settings.analyticsConsent}`);
  if (plan.preferences) console.log(`  PUT  /api/preferences  keys=${Object.keys(plan.preferences).join(', ')}`);
  line('Story phases', plan.phases);
  line('Story memories', plan.events);
  line('Journal days', plan.days);
  line('Habits', plan.habits);
  line('Habit entries', entries);
  line(`Photo attachments${opts.media ? '' : ' (skipped)'}`, plan.media);
  if (plan.days.length) {
    const ordinary = plan.days.filter((day) => day.kind === 'entry');
    console.log(`Journal window: ${ordinary[0]?.date} .. ${ordinary.at(-1)?.date}; anniversaries: ${plan.days.filter((d) => d.kind !== 'entry').map((d) => `${d.kind} ${d.date}`).join(', ')}`);
  }
  for (const habit of plan.habits) {
    console.log(`Habit ${habit.title}: ${habit.entries.length} entries from ${habit.body.startDate}; milestones: ${habit.milestones.map((m) => `${m.label} on ${m.date}`).join(', ') || 'none'}`);
  }
  if (opts.media && plan.media.length) {
    const slots = [...new Set(plan.media.map((item) => item.slot))];
    const missing = slots.filter((slot) => !existsSync(join(PHOTO_DIR, `${slot}.jpg`)));
    console.log(`Photos: ${slots.length - missing.length}/${slots.length} slot files present${missing.length ? `; missing: ${missing.join(', ')}` : ''}${hasFfmpeg() ? '' : '; ffmpeg not found'}`);
  }
  for (const note of notes) console.log(`note: ${note}`);
  for (const warning of warnings) console.log(`warning: ${warning}`);
  for (const error of errors) console.log(`ERROR: ${error}`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const fixture = await loadFixture();
  const account = fixture.accounts[opts.account];
  const ops = opsDir();
  const credentialsPath = join(ops, 'accounts.json');
  const manifestPath = join(ops, `manifest-${opts.login}.json`);
  const existingManifest = existsSync(manifestPath) ? JSON.parse(await readFile(manifestPath, 'utf8')) : null;

  // A login keeps the profile it was first seeded with: replaying another profile would report success while the
  // account still holds the first one's content (an archive is no first-run account).
  if (existingManifest?.account && existingManifest.account !== opts.account) {
    fail(`Manifest ${manifestPath} holds the "${existingManifest.account}" profile; --login ${opts.login} cannot take --account ${opts.account}. Use a fresh login.`);
  }
  if (opts.captureDate && existingManifest?.captureDate && opts.captureDate !== existingManifest.captureDate) {
    fail(`The manifest was seeded for capture date ${existingManifest.captureDate}. Journal and habit dates are relative to it, so a different --capture-date would add a second copy. Use a fresh demo account for a new capture date.`);
  }
  const captureDate = opts.captureDate ?? existingManifest?.captureDate ?? todayIn(account.timezone);
  const built = buildPlan(fixture, opts.account, captureDate, opts);
  const { plan } = built;
  const host = new URL(opts.baseUrl).hostname;
  if (!['127.0.0.1', 'localhost'].includes(host) && !opts.allowHost) built.errors.push(`Base URL host ${host} is not local; pass --allow-host to target it deliberately`);
  if (opts.account === 'archive' && !opts.pro) built.notes.push(`archive needs Pro (Free allows ${FREE_MAX_STORY_ITEMS} Story items); --apply refuses unless the account is already Pro or --pro is passed`);

  if (!opts.apply) {
    const manifestStore = existingManifest ? createManifestStore(manifestPath, existingManifest) : null;
    printPlan(plan, opts, built, manifestStore);
    const creds = await loadCredentials(opts.login, credentialsPath);
    console.log(creds.error ? `\nCredentials: ${creds.error}` : `\nCredentials: found for ${opts.login} in ${credentialsPath}`);
    console.log(built.errors.length ? '\nDry run found errors; fix them before --apply.' : '\nDry run OK. Re-run with --apply to write.');
    process.exit(built.errors.length ? 1 : 0);
  }

  if (built.errors.length) {
    printPlan(plan, opts, built, null);
    fail('Refusing to apply: the plan has errors.');
  }
  if (opts.media) {
    const missing = [...new Set(plan.media.map((item) => item.slot))].filter((slot) => !existsSync(join(PHOTO_DIR, `${slot}.jpg`)));
    if (missing.length) fail(`Refusing to apply: photo slots missing (${missing.join(', ')}); the capture would show empty memories.`);
  }
  const { creds, error: credsError } = await loadCredentials(opts.login, credentialsPath);
  if (credsError) fail(credsError, 2);
  const session = await signIn(await loadEnv(), creds);
  if (existingManifest && existingManifest.userId !== session.userId) {
    fail(`Manifest ${manifestPath} belongs to a different user (${existingManifest.userId}); the account was recreated. Move the old manifest aside first.`);
  }
  const store = createManifestStore(manifestPath, existingManifest ?? {
    account: opts.account, login: opts.login, email: session.email, userId: session.userId, baseUrl: opts.baseUrl, captureDate, items: {}
  });
  printPlan(plan, opts, built, store);
  const api = createClient(opts.baseUrl, session.accessToken);
  const id = (key) => stableId(session.userId, key);
  let current = 'start';
  const workDir = await mkdtemp(join(tmpdir(), 'demo-seed-'));

  try {
    current = 'billing';
    if (opts.pro) await api('POST', '/api/dev/billing-plan', { json: { plan: 'pro' } });
    const billing = await api('GET', '/api/billing/status');
    console.log(`Plan: ${billing.plan}${billing.isPro ? ' (Pro)' : ''}`);
    const storyCount = plan.phases.length + plan.events.length;
    if (!billing.isPro && storyCount > FREE_MAX_STORY_ITEMS) throw new Error(`Account is not Pro and the plan has ${storyCount} Story items; re-run with --pro.`);

    current = 'settings:reminders';
    if (!store.has(current)) {
      await api('PUT', '/api/reminders/settings', { json: { timezone: account.timezone, followDevice: false, ...account.reminderSettings } });
      await store.record(current, account.reminderSettings);
    }
    if (account.analyticsConsent) {
      current = 'settings:analytics';
      if (!store.has(current)) {
        const { consent } = await api('GET', '/api/analytics/consent');
        if (consent.state !== account.analyticsConsent) {
          await api('PUT', '/api/analytics/consent', { json: { state: account.analyticsConsent, expectedRevision: consent.revision, source: 'account' } });
        }
        await store.record(current, { state: account.analyticsConsent });
      }
    }
    if (plan.preferences) {
      current = 'preferences';
      if (!store.has(current)) {
        await api('PUT', '/api/preferences', { json: plan.preferences });
        await store.record(current, { keys: Object.keys(plan.preferences) });
      }
    }

    // Phases one at a time: the server's overlap rule reads the phases already saved.
    for (const phase of plan.phases) {
      current = phase.key;
      if (store.has(phase.key)) continue;
      const created = await api('POST', '/api/story/phases', { json: { id: id(phase.key), ...phase.body } });
      await store.record(phase.key, { id: created.id });
    }
    await pool(plan.events.filter((event) => !store.has(event.key)), CONCURRENCY, async (event) => {
      const created = await api('POST', '/api/story/events', { json: { id: id(event.key), ...event.body } });
      await store.record(event.key, { id: created.id });
    });
    await pool(plan.days.filter((day) => !store.has(day.key)), CONCURRENCY, async (day) => {
      await api('PUT', `/api/day/${day.date}`, { json: day.body });
      await store.record(day.key, { date: day.date });
    });
    for (const habit of plan.habits) {
      current = habit.key;
      if (!store.has(habit.key)) {
        const created = await api('POST', '/api/habits', { json: { id: id(habit.key), ...habit.body } });
        await store.record(habit.key, { id: created.id });
      }
      const habitId = store.get(habit.key).id;
      await pool(habit.entries.filter((entry) => !store.has(entry.key)), CONCURRENCY, async (entry) => {
        await api('PUT', `/api/habits/${habitId}/entries/by-date/${entry.date}`, { json: entry.body });
        await store.record(entry.key, { habitId, date: entry.date });
      });
    }

    if (opts.media) {
      const skippedSlots = new Map();
      await pool(plan.media.filter((item) => !store.has(item.key)), MEDIA_CONCURRENCY, async (item) => {
        const prepared = await prepareSlot(item.slot, workDir);
        if (prepared.skip) { skippedSlots.set(item.slot, prepared.skip); return; }
        // Fresh media ID per attempt: a half-finished earlier attempt never collides with this one.
        const mediaId = randomUUID();
        const uploaded = [];
        try {
          const originalPathname = await uploadFile(api, session.userId, mediaId, 'original', prepared.original.bytes);
          uploaded.push(originalPathname);
          const displayPathname = prepared.display ? await uploadFile(api, session.userId, mediaId, 'display', prepared.display.bytes) : null;
          if (displayPathname) uploaded.push(displayPathname);
          const thumbPathname = await uploadFile(api, session.userId, mediaId, 'thumb', prepared.thumb.bytes);
          uploaded.push(thumbPathname);
          const attachment = {
            mediaId, mediaKind: 'image', originalPathname, displayPathname, thumbPathname,
            originalWidth: prepared.original.info.width, originalHeight: prepared.original.info.height,
            displayWidth: prepared.display?.info.width ?? null, displayHeight: prepared.display?.info.height ?? null,
            thumbWidth: prepared.thumb.info.width, thumbHeight: prepared.thumb.info.height,
            durationMs: null, posterTimeMs: null, originalFilename: `${item.slot}.jpg`, originalNormalization: null
          };
          const path = item.target === 'day'
            ? `/api/day/${item.date}/media`
            : `/api/story/${item.target === 'event' ? 'events' : 'phases'}/${store.get(item.ownerKey).id}/media`;
          // Once attach is sent its outcome is the server's (it cleans up a rejected attach itself; a timed-out one
          // may have succeeded), so only bytes that never reached attach are removed below, as the web client does.
          const sent = uploaded.splice(0);
          try {
            await api('POST', path, { json: item.target === 'day' ? attachment : { ...attachment, source: 'desktop' } });
          } catch (error) {
            error.message += ` (mediaId ${mediaId}; files: ${sent.join(', ')})`;
            throw error;
          }
          await store.record(item.key, { mediaId, slot: item.slot });
        } finally {
          for (const pathname of uploaded) await api('DELETE', `/api/media/blob/remove/${pathname}`).catch(() => undefined);
        }
      });
      for (const [slot, reason] of skippedSlots) console.log(`warning: photo ${slot} skipped: ${reason}`);
    }
  } catch (error) {
    await store.flush().catch(() => undefined);
    console.error(`\n[demo-seed] STOPPED at ${error.item ?? current}: ${error.message}`);
    console.error('Nothing was retried. Completed items are in the manifest. A timeout or 5xx may still have committed on the server:');
    console.error('re-running is safe for Story/habit creates (deterministic IDs) and journal/habit-entry upserts; check the item in the app first.');
    process.exitCode = 1;
    return;
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
  await store.flush();
  console.log(`\n[demo-seed] Done. Manifest: ${manifestPath}`);
}

await main();
