import { createHmac } from 'node:crypto';
import { getCookie, getQuery, setCookie, type H3Event } from 'h3';
import { desc, eq } from 'drizzle-orm';
import { getDb } from '~~/server/db/client';
import { dayHabits, days, habitConfigVersions, habitEntries, habits } from '~~/server/db/schema';
import { DEMO_AUTH_COOKIE, DEMO_MODE_COOKIE, DEMO_SESSION_TTL_SECONDS } from '~~/lib/constants/demo';
import { createHabit } from '~~/server/db/repositories/habits';
import type { HabitCreateInput } from '~~/lib/domain/habits';

const DEMO_SECRET = process.env.DEMO_SESSION_SECRET || 'dev-demo-secret';
export const DEMO_BASE_USER_ID = 'demo-base-user';

const LATEST_CACHE_MS = 60_000;
let cachedLatestDate: string | null = null;
let cachedLatestFetchedAt = 0;
let seedingPromise: Promise<void> | null = null;

const isLatestCacheFresh = () => cachedLatestDate !== null && Date.now() - cachedLatestFetchedAt < LATEST_CACHE_MS;

async function loadLatestDate(forceRefresh = false) {
  if (!forceRefresh && isLatestCacheFresh()) {
    return cachedLatestDate;
  }
  const latest = await getLatestDemoDay();
  cachedLatestDate = latest;
  cachedLatestFetchedAt = Date.now();
  return latest;
}

export type DemoSession = {
  uid: string;
  issuedAt: number;
  expiresAt: number;
  version: number;
};

const baseCookieOptions = () => ({
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
});

function signPayload(payload: string) {
  const hmac = createHmac('sha256', DEMO_SECRET);
  hmac.update(payload);
  return hmac.digest('base64url');
}

function encodeSession(session: DemoSession) {
  const payload = Buffer.from(JSON.stringify(session)).toString('base64url');
  const sig = signPayload(payload);
  return `${payload}.${sig}`;
}

function decodeSession(token: string | undefined | null): DemoSession | null {
  if (!token) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = signPayload(payload);
  if (expected !== sig) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as DemoSession;
    if (!decoded?.uid || typeof decoded.uid !== 'string') return null;
    if (typeof decoded.expiresAt !== 'number' || decoded.expiresAt <= Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function getDemoSession(event: H3Event): DemoSession | null {
  const token = getCookie(event, DEMO_AUTH_COOKIE);
  const session = decodeSession(token);
  if (!session) {
    return null;
  }
  return session;
}

function writeDemoCookies(event: H3Event, session: DemoSession) {
  const opts = baseCookieOptions();
  setCookie(event, DEMO_AUTH_COOKIE, encodeSession(session), {
    ...opts,
    httpOnly: true,
    maxAge: DEMO_SESSION_TTL_SECONDS
  });
  setCookie(event, DEMO_MODE_COOKIE, String(session.expiresAt), {
    ...opts,
    httpOnly: false,
    maxAge: DEMO_SESSION_TTL_SECONDS
  });
}

export function clearDemoCookies(event: H3Event) {
  const opts = baseCookieOptions();
  setCookie(event, DEMO_AUTH_COOKIE, '', { ...opts, httpOnly: true, maxAge: 0 });
  setCookie(event, DEMO_MODE_COOKIE, '', { ...opts, httpOnly: false, maxAge: 0 });
}

export async function deleteDemoUserData(userId: string) {
  const db = getDb();
  await db.delete(habitEntries).where(eq(habitEntries.userId, userId)).run();
  await db.delete(habitConfigVersions).where(eq(habitConfigVersions.userId, userId)).run();
  await db.delete(dayHabits).where(eq(dayHabits.userId, userId)).run();
  await db.delete(days).where(eq(days.userId, userId)).run();
  await db.delete(habits).where(eq(habits.userId, userId)).run();
}

function futureExpiry() {
  return Date.now() + DEMO_SESSION_TTL_SECONDS * 1000;
}

async function getLatestDemoDay() {
  const db = getDb();
  const latest = await db
    .select()
    .from(days)
    .where(eq(days.userId, DEMO_BASE_USER_ID))
    .orderBy(desc(days.date))
    .limit(1)
    .get();
  const row = latest as { date: string } | undefined;
  return row?.date ?? null;
}

export async function ensureDemoBaseFresh(force = false) {
  const todayKey = formatDateKey(new Date());
  if (!force && cachedLatestDate === todayKey && isLatestCacheFresh()) {
    return;
  }

  if (seedingPromise) {
    return seedingPromise;
  }

  let needsSeed = force;
  if (!needsSeed) {
    const latest = await loadLatestDate(false);
    needsSeed = latest !== todayKey;
    if (!needsSeed) {
      return;
    }
  }

  seedingPromise = (async () => {
    await seedDemoData(DEMO_BASE_USER_ID);
    cachedLatestDate = todayKey;
    cachedLatestFetchedAt = Date.now();
  })();

  try {
    await seedingPromise;
  } finally {
    seedingPromise = null;
  }
}

type JournalMood = 'green' | 'yellow' | 'red' | 'neutral';

const curatedDayTemplates: Array<{
  daysAgo: number;
  color: JournalMood;
  summary: string;
  journal?: string;
  habits?: Partial<Record<'deepWork' | 'shutdown' | 'hydration' | 'screen', boolean>>;
}> = [
  {
    daysAgo: 2,
    color: 'green',
    summary: 'Coffee before sunrise, deep work block was actually fun, and I shut the laptop before dinner.',
    journal: 'Blocked two hours, fixed the onboarding bug, then biked to tacos with Bea. Felt like I was steering the day instead of reacting to it.',
    habits: { deepWork: true, shutdown: true, hydration: true, screen: true }
  },
  {
    daysAgo: 4,
    color: 'yellow',
    summary: 'Back-to-back calls, but I kept sneaking outside to reset.',
    journal: 'Roadmap review, latte with Sam, and a lo-fi cleanup session. Not magic, but I stayed steady.',
    habits: { deepWork: true, shutdown: false, hydration: true, screen: false }
  },
  {
    daysAgo: 6,
    color: 'red',
    summary: 'Barely slept, spilled coffee, limped through my to-dos.',
    journal: 'Canceled non-essentials, wrote the absolute minimum, curled up with a heating pad. Tomorrow me can deal with the rest.',
    habits: { deepWork: false, shutdown: false, hydration: true, screen: false }
  },
  {
    daysAgo: 8,
    color: 'neutral',
    summary: 'Mostly errands and inbox zero. Nothing dramatic.',
    habits: { shutdown: true }
  },
  {
    daysAgo: 11,
    color: 'green',
    summary: 'Started with a run and ended with sketching layout ideas on the couch.',
    journal: 'Stretching, journaling, the migration work, ramen with Rory. Felt like I hit all my little rituals.',
    habits: { deepWork: true, shutdown: true, hydration: true, screen: true }
  },
  {
    daysAgo: 14,
    color: 'yellow',
    summary: 'Juggling act, but breaks + water refills saved me.',
    journal: 'Took calls from the balcony, squeezed in yoga, and told Slack I was offline at six.',
    habits: { deepWork: true, shutdown: true, hydration: false, screen: true }
  },
  {
    daysAgo: 18,
    color: 'red',
    summary: 'Quicksand morning, slightly better afternoon.',
    journal: 'Allergies plus alerts made the morning rough. Wrote down three tiny wins so it wasn’t a total wash.',
    habits: { deepWork: false, shutdown: false, hydration: false, screen: false }
  },
  {
    daysAgo: 22,
    color: 'neutral',
    summary: 'Chores, playlists, microwaved leftovers. Cozy and ordinary.',
    habits: { shutdown: true }
  },
  {
    daysAgo: 27,
    color: 'green',
    summary: 'Pairing session lit a spark and I walked to the park at sunset.',
    journal: 'Paired with Jordan, shipped a tiny fix, called my sister from the park bench. Mood stayed bright.',
    habits: { deepWork: true, shutdown: true, hydration: true, screen: true }
  },
  {
    daysAgo: 33,
    color: 'yellow',
    summary: 'Half sparkly, half foggy, called it a draw.',
    journal: 'Read a chapter at lunch, wrangled spreadsheets later, slurped noodles with a comfort show at night.',
    habits: { deepWork: true, shutdown: false, hydration: true, screen: true }
  },
  {
    daysAgo: 38,
    color: 'red',
    summary: 'Energy never really showed up, but I kept nudging forward.',
    journal: 'Overthought every sentence until I texted the group chat. Ended with tea, heat pack, and permission to rest.',
    habits: { deepWork: false, shutdown: true, hydration: true, screen: false }
  },
  {
    daysAgo: 45,
    color: 'neutral',
    summary: 'Weekend-style day: farmer’s market, playlists, minimal laptop time.',
    journal: 'Watered plants, walked to the market, left the laptop zipped shut. Needed the quiet.',
    habits: { hydration: true }
  }
];

function formatDateKey(date: Date) {
  // Build YYYY-MM-DD from local date parts to avoid TZ shifting into previous day
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Curated dataset (above) replaces dynamic generation.

async function createHabitSet(userId: string, payloads: HabitCreateInput[]): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  for (const payload of payloads) {
    const created = await createHabit(userId, payload);
    if (created) {
      map[payload.title] = created.id;
    }
  }
  return map;
}

// Measurement entries are optional in demo. To keep startup
// fast and eliminate sporadic D1 insert edges, we skip them.
// If needed later, re‑enable with conflict-safe batching.
// Removed measurement entry seeding for demo base (no-op)

async function seedJournalData(userId: string, habitLookup: Record<string, string>) {
  const db = getDb();
  const today = new Date();
  const todayKey = formatDateKey(today);
  const maxSpanDays = 60;
  const dayRows: Array<typeof days.$inferInsert> = [];
  const dayHabitRows: Array<typeof dayHabits.$inferInsert> = [];
  const usedDates = new Set<string>();

  for (const template of curatedDayTemplates) {
    const date = new Date(today);
    date.setDate(date.getDate() - template.daysAgo);
    const span = Math.abs((today.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
    if (date > today || span > maxSpanDays) continue;

    let dateKey = formatDateKey(date);
    while (usedDates.has(dateKey)) {
      date.setDate(date.getDate() - 1);
      dateKey = formatDateKey(date);
    }
    usedDates.add(dateKey);

    const [yyStr = '0', mmStr = '1', ddStr = '1'] = dateKey.split('-');
    const yy = Number.parseInt(yyStr, 10);
    const mm = Number.parseInt(mmStr, 10);
    const dd = Number.parseInt(ddStr, 10);
    const timestamp = new Date(Date.UTC(yy, (mm || 1) - 1, dd || 1, 12, 0, 0)).toISOString();

    dayRows.push({
      date: dateKey,
      text: template.summary,
      journalEntry: template.journal ?? null,
      color: template.color,
      createdAt: timestamp,
      updatedAt: timestamp,
      userId
    });

    const habits = template.habits ?? {};
    if (habits.deepWork && habitLookup['Deep Work Sprint']) {
      dayHabitRows.push({ dayDate: dateKey, habitId: habitLookup['Deep Work Sprint'], userId });
    }
    if (habits.shutdown && habitLookup['Evening Shutdown']) {
      dayHabitRows.push({ dayDate: dateKey, habitId: habitLookup['Evening Shutdown'], userId });
    }
    if (habits.hydration && habitLookup['Hydration Goal']) {
      dayHabitRows.push({ dayDate: dateKey, habitId: habitLookup['Hydration Goal'], userId });
    }
    if (habits.screen && habitLookup['Screen Time Limit']) {
      dayHabitRows.push({ dayDate: dateKey, habitId: habitLookup['Screen Time Limit'], userId });
    }
  }

  if (!usedDates.has(todayKey)) {
    const [yyStr = '0', mmStr = '1', ddStr = '1'] = todayKey.split('-');
    const yy = Number.parseInt(yyStr, 10);
    const mm = Number.parseInt(mmStr, 10);
    const dd = Number.parseInt(ddStr, 10);
    const timestamp = new Date(Date.UTC(yy, (mm || 1) - 1, dd || 1, 12, 0, 0)).toISOString();
    dayRows.push({
      date: todayKey,
      text: '',
      journalEntry: null,
      color: 'neutral',
      createdAt: timestamp,
      updatedAt: timestamp,
      userId
    });
  }

  for (const row of dayRows) {
    await db
      .insert(days)
      .values(row)
      .onConflictDoUpdate({
        target: [days.userId, days.date],
        set: {
          text: row.text,
          journalEntry: row.journalEntry ?? null,
          color: row.color,
          updatedAt: row.updatedAt,
        },
      })
      .run();
  }

  if (dayHabitRows.length) {
    // Keep this small for Node local dev (D1 HTTP raw endpoint has practical limits
    // on query size / number of bound params; large multi-row inserts can 400).
    const BATCH = 5;
    for (let i = 0; i < dayHabitRows.length; i += BATCH) {
      const batch = dayHabitRows.slice(i, i + BATCH);
      await db.insert(dayHabits).values(batch).onConflictDoNothing().run();
    }
  }
}



export async function seedDemoData(userId: string) {
  await deleteDemoUserData(userId);

  const startDate = new Date();
  startDate.setMonth(startDate.getMonth() - 1);
  startDate.setDate(1);
  const startDateKey = formatDateKey(startDate);

  const habitPayloads: HabitCreateInput[] = [
    {
      title: 'Deep Work Sprint',
      missedEntryMode: 'neutral',
      startDate: startDateKey,
      config: {
        trackingMode: 'boolean',
        direction: 'at-least',
        boolean: { count: 1, interval: 1, unit: 'day', oncePerDay: false },
        effectiveFrom: startDateKey,
        applyScope: 'future'
      }
    },
    {
      title: 'Evening Shutdown',
      missedEntryMode: 'neutral',
      startDate: startDateKey,
      config: {
        trackingMode: 'boolean',
        direction: 'at-most',
        boolean: { count: 1, interval: 1, unit: 'day', oncePerDay: false },
        effectiveFrom: startDateKey,
        applyScope: 'future'
      }
    },
    {
      title: 'Hydration Goal',
      missedEntryMode: 'neutral',
      startDate: startDateKey,
      config: {
        trackingMode: 'measured',
        direction: 'at-least',
        measured: {
          category: 'volume',
          unit: 'ml',
          goalValue: 2000,
          goalUnit: 'ml',
          cadenceInterval: 1,
          cadenceUnit: 'day'
        },
        effectiveFrom: startDateKey,
        applyScope: 'future'
      }
    },
    {
      title: 'Screen Time Limit',
      missedEntryMode: 'neutral',
      startDate: startDateKey,
      config: {
        trackingMode: 'measured',
        direction: 'at-most',
        measured: {
          category: 'time',
          unit: 'hr',
          timeFormat: 'hours',
          goalValue: 2.5,
          goalUnit: 'hr',
          cadenceInterval: 1,
          cadenceUnit: 'day'
        },
        effectiveFrom: startDateKey,
        applyScope: 'future'
      }
    }
  ];

  const lookup = await createHabitSet(userId, habitPayloads);

  await seedJournalData(userId, lookup);
}

export async function startDemoSession(event: H3Event) {
  const q = getQuery(event) as { force?: string | boolean } | undefined;
  const force = String(q?.force ?? '').toLowerCase() === '1' || q?.force === true;
  await ensureDemoBaseFresh(force);
  const session: DemoSession = {
    uid: DEMO_BASE_USER_ID,
    issuedAt: Date.now(),
    expiresAt: futureExpiry(),
    version: 1
  };
  writeDemoCookies(event, session);
  return session;
}

export async function endDemoSession(event: H3Event) {
  clearDemoCookies(event);
  return null;
}
