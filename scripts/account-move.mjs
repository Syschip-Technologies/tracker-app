#!/usr/bin/env node
// One-off owner account move (T0035 A2): copies one account from preview into a target D1/R2 in an order
// every trigger accepts, inserting only missing rows, then verifies every row and object hash. Re-runnable
// until it completes; a completed or source-changed move refuses to run again. Prints counts and names only.
// Design: T0035 A2 (Astra-reviewed 2026-10-16). Run the read-only preflight first.
//
//   node scripts/account-move.mjs <uuid> --to local [--apply]          dry run into _ops/account-move/local-<uuid>
//   node scripts/account-move.mjs <uuid> --to production [--apply --confirm-production]
//   node scripts/account-move.mjs <uuid> --to production --auth --email <email> [--password-hash-file <file>] [--apply --confirm-production]
//     (TARGET_SUPABASE_SERVICE_ROLE_KEY in the environment; the project is wrangler.jsonc's SUPABASE_URL)
// Without --apply it only plans. --drop-custom-reminders is required when the account has retired custom
// reminders, which 0049 refuses to insert.
// Video originals whose index (moov) follows the media are written faststart (T0046, owner 2026-10-28): the copy is
// proven by ffmpeg/ffprobe to carry the same packets, streams and metadata, its row gets
// original_normalization='mp4-faststart', and the manifest lists it. Unsupported layouts (e.g. C2PA-signed files)
// copy unchanged. Needs ffmpeg and ffprobe; --keep-video-layout copies every video unchanged instead.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig } from './lib/release.mjs';
import { faststartBuffer, ffmpegAvailable, verifyFaststart } from './lib/mp4Faststart.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const [userId, ...flags] = process.argv.slice(2);
const flag = name => flags.includes(name);
const option = name => (flags.indexOf(name) >= 0 ? flags[flags.indexOf(name) + 1] : undefined);
const fail = message => { console.error(`account-move: ${message}`); process.exit(1); };
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(userId || '') || !['local', 'production'].includes(option('--to'))) {
  fail('usage: node scripts/account-move.mjs <uuid> --to <local|production> [--auth --email <email>] [--apply] [--confirm-production] [--drop-custom-reminders]');
}
const toProduction = option('--to') === 'production';
const apply = flag('--apply');
if (apply && toProduction && !flag('--confirm-production')) fail('production writes require --confirm-production');

const wranglerBin = join(root, 'node_modules/.bin/wrangler');
// Every write is idempotent, so a failed Cloudflare API call is retried; a statement error is not.
function wrangler(args, attempts = 4) {
  for (let attempt = 1; ; attempt += 1) {
    try { return execFileSync(wranglerBin, args, { cwd: root, maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (error) {
      const message = String(error.stdout || '').match(/"text":\s*"([^"]*)"/)?.[1] || String(error.stderr || error.message).slice(-400);
      if (attempt < attempts && /request to the Cloudflare API|fetch failed|ETIMEDOUT|ECONNRESET|Internal Server Error/.test(message)) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000 * attempt);
        continue;
      }
      throw new Error(`wrangler ${args.slice(0, 3).join(' ')} failed: ${message}`);
    }
  }
}
const environment = (configFile, mode, persistTo) => {
  const config = readConfig(join(root, configFile));
  return { configFile, mode, persistTo, vars: config.vars, database: config.d1_databases.find(db => db.binding === 'DB').database_name,
    bucket: config.r2_buckets.find(bucket => bucket.binding === 'BLOB').bucket_name };
};
const where = env => (env.mode === 'local' ? ['--local', '--persist-to', env.persistTo] : ['--remote']);
const source = environment('wrangler.staging.jsonc', 'remote');
const workDir = join(root, '_ops/account-move');
const target = toProduction ? environment('wrangler.jsonc', 'remote') : environment('wrangler.staging.jsonc', 'local', join(workDir, `local-${userId}`));
const manifestFile = join(workDir, `${userId}.${option('--to')}.json`);

function sql(env, statement) {
  const out = wrangler(['d1', 'execute', env.database, ...where(env), '--json', '--command', statement, '--config', env.configFile]).toString();
  return JSON.parse(out.slice(out.indexOf('['))).flatMap(result => result.results || []);
}
const literal = value => {
  if (value === null) return 'NULL';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : fail('non-finite number');
  if (typeof value === 'string') return `'${value.replaceAll("'", "''")}'`;
  return fail(`unsupported value type ${typeof value}`);
};
const u = literal(userId);

// --- Auth: the same UUID in the target Supabase project, before any content. ---
if (flag('--auth')) {
  if (!toProduction) fail('--auth targets the production Supabase project');
  const url = target.vars.SUPABASE_URL, key = process.env.TARGET_SUPABASE_SERVICE_ROLE_KEY, email = option('--email');
  if (!url || !key || !email) fail('needs SUPABASE_URL in wrangler.jsonc, TARGET_SUPABASE_SERVICE_ROLE_KEY and --email');
  const headers = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' };
  const existing = await fetch(`${url}/auth/v1/admin/users/${userId}`, { headers });
  if (existing.ok) {
    const user = await existing.json();
    if (user.email !== email) fail('the target project already has this UUID with a different email');
    console.log('Target auth user already exists with this UUID and email.');
  } else if (existing.status !== 404) {
    fail(`could not read the target auth user (HTTP ${existing.status})`);
  } else if (!apply) {
    console.log('Plan: create the auth user with this UUID (run with --apply).');
  } else {
    const passwordHash = option('--password-hash-file') ? readFileSync(option('--password-hash-file'), 'utf8').trim() : undefined;
    const created = await fetch(`${url}/auth/v1/admin/users`, { method: 'POST', headers,
      body: JSON.stringify({ id: userId, email, email_confirm: true, ...(passwordHash ? { password_hash: passwordHash } : {}) }) });
    if (!created.ok) fail(`auth user creation failed (HTTP ${created.status})`);
    console.log('Created the target auth user. Before copying content, confirm password, Google, refresh and recovery all return this UUID.');
  }
  process.exit(0);
}

// --- Source snapshot (frozen by digest) ---
const contentTables = ['user_preferences', 'analytics_consent', 'reminder_account_settings', 'retention_activity_state',
  'habits', 'habit_config_versions', 'habit_entries', 'reminder_schedules', 'days', 'day_habits', 'story_phases', 'story_events',
  'story_plans', 'media', 'media_storage_objects', 'day_media', 'story_event_media', 'story_phase_media',
  'home_resurfacing_suppressions', 'home_resurfacing_history', 'home_resurfacing_seen'];
// Rows the app creates on first open; replaced while the target account has no content yet.
const bootstrapTables = ['user_preferences', 'analytics_consent', 'reminder_account_settings', 'retention_activity_state'];

const schema = {};
for (const table of contentTables) {
  const columns = sql(source, `PRAGMA table_info(${table})`);
  schema[table] = { columns: columns.map(column => column.name), key: columns.filter(column => column.pk).sort((a, b) => a.pk - b.pk).map(column => column.name) };
  if (!schema[table].key.length) fail(`${table} has no primary key`);
}
function readSource() {
  const rows = {};
  for (const table of contentTables) rows[table] = sql(source, `SELECT * FROM ${table} WHERE user_id = ${u} ORDER BY ${schema[table].key.join(', ')}`);
  rows.media_storage_objects = rows.media_storage_objects.filter(row => row.status === 'stored' && rows.media.some(media => media.id === row.media_id));
  return rows;
}
const digest = rows => createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const rows = readSource();
const sourceDigest = digest(rows);

const customReminders = rows.reminder_schedules.filter(row => row.kind === 'custom');
if (customReminders.length && !flag('--drop-custom-reminders')) fail(`${customReminders.length} retired custom reminders cannot be inserted (0049); pass --drop-custom-reminders to leave them behind`);
rows.reminder_schedules = rows.reminder_schedules.filter(row => row.kind !== 'custom');
for (const media of rows.media) {
  const roles = rows.media_storage_objects.filter(row => row.media_id === media.id);
  const need = [[media.original_pathname, 'original'], [media.thumb_pathname, 'preview'], ...(media.display_pathname ? [[media.display_pathname, 'display']] : [])];
  if (need.some(([pathname, role]) => !roles.some(row => row.pathname === pathname && row.role === role))) fail(`media ${media.id} is missing a stored ${need.map(([, role]) => role).join('/')} object`);
}

// --- Target preconditions ---
if (!toProduction && !existsSync(join(target.persistTo, 'migrated'))) {
  if (!apply) fail('the local dry-run database does not exist yet; run with --apply to create it');
  mkdirSync(target.persistTo, { recursive: true });
  const migrations = join(root, 'server/db/migrations');
  for (const file of readdirSync(migrations).filter(name => name.endsWith('.sql')).sort()) {
    wrangler(['d1', 'execute', target.database, ...where(target), '--yes', '--file', join(migrations, file), '--config', target.configFile]);
  }
  // Mirror production: quotas enforced, and the owner already holds Pro there.
  sql(target, `INSERT INTO billing_runtime_state (id, environment, policy_version, quota_enforcement_enabled, reminder_dispatch_enabled, updated_at)
    VALUES (1, 'production', 1, 1, 0, '2026-01-01T00:00:00.000Z')
    ON CONFLICT(id) DO UPDATE SET environment = 'production', policy_version = 1, quota_enforcement_enabled = 1;
    INSERT INTO billing_access_projection (user_id, environment, plan, valid_until, policy_version, updated_at)
    VALUES (${u}, 'production', 'pro', '2099-01-01T00:00:00.000Z', 1, '2026-01-01T00:00:00.000Z');`);
  writeFileSync(join(target.persistTo, 'migrated'), '');
  console.log(`Created the local dry-run database with all migrations: ${target.persistTo}`);
}
const [lifecycle] = sql(target, `SELECT state FROM account_lifecycle WHERE user_id = ${u}`);
if (lifecycle && lifecycle.state !== 'active') fail('the target account is not active');
const [pro] = sql(target, `SELECT 1 AS ok FROM billing_access_projection p JOIN billing_runtime_state r ON r.id = 1
  WHERE p.user_id = ${u} AND p.plan = 'pro' AND p.valid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
    AND p.environment = r.environment AND p.policy_version = r.policy_version`);
if (!pro) fail('the target account has no current Pro access; quota triggers would reject the import (T0035 A2)');

const manifest = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : null;
if (manifest?.completedAt && !flag('--verify')) fail(`this move completed at ${manifest.completedAt}; it never runs again over newer target edits (use --verify to recheck)`);
if (manifest && manifest.sourceDigest !== sourceDigest) fail('the source account changed since this move started; quiesce owner writes and investigate before resuming');

const normalizeVideos = !flag('--keep-video-layout');
const faststartCandidate = media => normalizeVideos && media.media_kind === 'video' && media.original_normalization == null
  && ['video/mp4', 'video/quicktime'].includes(media.original_content_type);
if (rows.media.some(faststartCandidate)) {
  if (!ffmpegAvailable()) fail('video faststart needs ffmpeg and ffprobe; install them or pass --keep-video-layout');
  if (!schema.media.columns.includes('original_normalization')) fail('apply 0060_media_original_normalization to preview and the target first');
}

const targetCount = table => sql(target, `SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ${u}`)[0].n;
const contentStarted = ['habits', 'days', 'media', 'story_phases', 'story_events'].some(table => targetCount(table) > 0);
if (contentStarted && !manifest) fail('the target account already has content that this move did not write');

console.log(`Source ${source.database}: ${contentTables.map(table => `${table} ${rows[table].length}`).join(', ')}.`);
console.log(`Target ${target.database} (${target.mode}): Pro present; ${contentStarted ? 'resuming' : 'empty'}.`);
if (!apply && !flag('--verify')) { console.log('Plan only. Run with --apply to copy.'); process.exit(0); }

// --- Writes ---
const pending = [];
const flush = () => { if (pending.length) sql(target, pending.splice(0).join('\n')); };
const queue = statement => { pending.push(statement); if (pending.join('\n').length > 80_000) flush(); };
const keyMatch = (table, row) => schema[table].key.map(column => `${column} = ${literal(row[column])}`).join(' AND ');
const insertMissing = (table, row, overrides = {}) => {
  const values = { ...row, ...overrides };
  queue(`INSERT INTO ${table} (${schema[table].columns.join(', ')}) SELECT ${schema[table].columns.map(column => literal(values[column] ?? null)).join(', ')}
    WHERE NOT EXISTS (SELECT 1 FROM ${table} WHERE ${keyMatch(table, row)});`);
};

// A video written faststart differs from its source row only in original_normalization (listed in the manifest).
const normalizedMedia = () => new Set(existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')).normalizedMedia ?? [] : []);
const expectedOverrides = (table, row) => (table === 'media' && normalizedMedia().has(row.id) ? { original_normalization: 'mp4-faststart' } : {});

if (apply && !flag('--verify')) {
  mkdirSync(workDir, { recursive: true });
  if (!manifest) writeFileSync(manifestFile, `${JSON.stringify({ userId, target: option('--to'), sourceDigest, startedAt: new Date().toISOString() }, null, 2)}\n`);
  const now = new Date().toISOString();
  queue(`INSERT INTO account_lifecycle (user_id, state, content_revision, created_at, updated_at)
    SELECT ${u}, 'active', 0, ${literal(now)}, ${literal(now)} WHERE NOT EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id = ${u});`);
  if (!contentStarted) {
    // Defaults the app created on first open give way to the owner's own settings.
    for (const table of bootstrapTables) queue(`DELETE FROM ${table} WHERE user_id = ${u};`);
    queue(`DELETE FROM reminder_schedules WHERE user_id = ${u} AND kind IN ('checkin', 'resurfacing');`);
  }
  for (const table of bootstrapTables) for (const row of rows[table]) insertMissing(table, row);
  for (const row of rows.reminder_schedules.filter(row => row.kind !== 'habit')) insertMissing('reminder_schedules', row);
  flush();

  // Each archived habit is inserted active with no archive periods, filled, then restored; archived ones first,
  // one at a time, so they never count together against the active-habit quota.
  const archived = habit => habit.archived_at !== null || habit.archive_periods_json !== '[]';
  for (const habit of [...rows.habits.filter(archived), ...rows.habits.filter(habit => !archived(habit))]) {
    insertMissing('habits', habit, archived(habit) ? { archived_at: null, archive_periods_json: '[]' } : {});
    for (const table of ['habit_config_versions', 'habit_entries']) for (const row of rows[table].filter(row => row.habit_id === habit.id)) insertMissing(table, row);
    for (const row of rows.reminder_schedules.filter(row => row.kind === 'habit' && row.habit_id === habit.id)) insertMissing('reminder_schedules', row);
    if (archived(habit)) queue(`UPDATE habits SET archived_at = ${literal(habit.archived_at)}, archive_periods_json = ${literal(habit.archive_periods_json)}
      WHERE ${keyMatch('habits', habit)} AND archived_at IS NULL AND archive_periods_json = '[]';`);
    flush();
  }
  for (const table of ['days', 'day_habits', 'story_phases', 'story_events', 'story_plans']) {
    for (const row of rows[table]) insertMissing(table, row);
    flush();
  }

  // Objects before the rows that expose them; an existing object must already match.
  const contentType = (media, role) => ({ original: media.original_content_type, preview: media.thumb_content_type, display: media.display_content_type })[role];
  const scratch = mkdtempSync(join(tmpdir(), 'amd-account-move-'));
  const normalized = new Set(manifest?.normalizedMedia ?? []);
  try {
    for (const object of rows.media_storage_objects) {
      const media = rows.media.find(row => row.id === object.media_id);
      const sourceBytes = wrangler(['r2', 'object', 'get', `${source.bucket}/${object.pathname}`, '--remote', '--pipe', '--config', source.configFile]);
      if (object.byte_size !== null && sourceBytes.length !== object.byte_size) fail(`source object for ${object.id} has ${sourceBytes.length} bytes, ledger says ${object.byte_size}`);
      // Deterministic, so a resumed move expects the same faststart bytes it wrote before.
      const faststart = object.role === 'original' && faststartCandidate(media) ? await faststartBuffer(sourceBytes) : null;
      const bytes = faststart && verifyFaststart(sourceBytes, faststart) ? faststart : sourceBytes;
      if (bytes === faststart) normalized.add(media.id);
      const hash = createHash('sha256').update(bytes).digest('hex');
      const readTarget = () => { try { return wrangler(['r2', 'object', 'get', `${target.bucket}/${object.pathname}`, ...where(target), '--pipe', '--config', target.configFile]); } catch { return null; } };
      let existing = readTarget();
      if (!existing) {
        const file = join(scratch, 'object');
        writeFileSync(file, bytes);
        wrangler(['r2', 'object', 'put', `${target.bucket}/${object.pathname}`, ...where(target), '--file', file, '--content-type', contentType(media, object.role), '--config', target.configFile]);
        existing = readTarget();
      }
      if (!existing || createHash('sha256').update(existing).digest('hex') !== hash) fail(`target object for storage row ${object.id} does not match the source`);
    }
  } finally { rmSync(scratch, { recursive: true, force: true }); }
  const record = JSON.parse(readFileSync(manifestFile, 'utf8'));
  writeFileSync(manifestFile, `${JSON.stringify({ ...record, normalizedMedia: [...normalized].sort() }, null, 2)}\n`);
  console.log(`Copied and verified ${rows.media_storage_objects.length} objects (${normalized.size} videos written faststart).`);

  // Media before its ledger rows, so no stored row is ever unattached and eligible for cleanup.
  for (const table of ['media', 'media_storage_objects', 'day_media', 'story_event_media', 'story_phase_media',
    'home_resurfacing_suppressions', 'home_resurfacing_history', 'home_resurfacing_seen']) {
    for (const row of rows[table]) insertMissing(table, row, expectedOverrides(table, row));
    flush();
  }
}

// --- Verify: every copied row equal to the source, and the source unchanged throughout ---
const mismatches = [];
for (const table of contentTables) {
  const expected = new Map(rows[table].map(row => [JSON.stringify(schema[table].key.map(column => row[column])), row]));
  const actual = sql(target, `SELECT * FROM ${table} WHERE user_id = ${u}`);
  for (const [key, sourceRow] of expected) {
    const row = { ...sourceRow, ...expectedOverrides(table, sourceRow) };
    const found = actual.find(candidate => JSON.stringify(schema[table].key.map(column => candidate[column])) === key);
    if (!found) mismatches.push(`${table}: missing row`);
    else if (schema[table].columns.some(column => found[column] !== row[column])) mismatches.push(`${table}: row differs (${schema[table].columns.filter(column => found[column] !== row[column]).join(', ')})`);
  }
  const extra = actual.length - expected.size;
  if (extra > 0) mismatches.push(`${table}: ${extra} target rows not in the source`);
}
if (digest(readSource()) !== sourceDigest) mismatches.push('the source changed during the move');
if (mismatches.length) fail(`verification failed:\n- ${[...new Set(mismatches)].join('\n- ')}`);
if (apply && !flag('--verify')) {
  const record = JSON.parse(readFileSync(manifestFile, 'utf8'));
  writeFileSync(manifestFile, `${JSON.stringify({ ...record, completedAt: new Date().toISOString() }, null, 2)}\n`);
}
console.log('Verified: every copied row matches the source (faststart videos carry original_normalization) and every object hash matches. Hand over only after a sign-in and a read of journal, habits, story and photos.');
