#!/usr/bin/env node
// Read-only preflight for the one-off owner account move (T0035 A2): inventories one preview account
// and lists what the import must decide or cannot copy under today's triggers. Prints counts only.
//
//   node scripts/account-move-preflight.mjs <user-uuid>
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig } from './lib/release.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const [userId] = process.argv.slice(2);
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(userId || '')) {
  console.error('usage: node scripts/account-move-preflight.mjs <user-uuid>');
  process.exit(2);
}
const config = 'wrangler.staging.jsonc';
const database = readConfig(join(root, config)).d1_databases.find(db => db.binding === 'DB').database_name;
const query = sql => {
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', database, '--remote', '--json', '--command', sql, '--config', config],
    { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(out.slice(out.indexOf('[')))[0].results[0];
};
const u = `'${userId}'`;
const count = (table, where = '') => `(SELECT COUNT(*) FROM ${table} WHERE user_id = ${u}${where ? ` AND ${where}` : ''})`;
const copied = ['user_preferences', 'analytics_consent', 'reminder_account_settings', 'habits', 'habit_config_versions', 'habit_entries',
  'reminder_schedules', 'days', 'day_habits', 'story_phases', 'story_events', 'media', 'media_storage_objects', 'day_media',
  'story_event_media', 'story_phase_media', 'home_resurfacing_suppressions', 'home_resurfacing_history', 'home_resurfacing_seen'];

const rows = query(`SELECT ${copied.map(table => `${count(table)} AS ${table}`).join(', ')}`);
const checks = query(`SELECT
  ${count('reminder_schedules', "kind = 'custom'")} AS custom_reminders,
  ${count('habits', 'archived_at IS NOT NULL')} AS archived_habits,
  ${count('habits', "archive_periods_json <> '[]'")} AS habits_with_archive_periods,
  (SELECT COUNT(*) FROM habit_entries e JOIN habits h ON h.user_id = e.user_id AND h.id = e.habit_id
    WHERE e.user_id = ${u} AND (h.archived_at IS NOT NULL OR h.archive_periods_json <> '[]')) AS entries_on_archived_habits,
  (SELECT COUNT(*) FROM reminder_schedules r JOIN habits h ON h.user_id = r.user_id AND h.id = r.habit_id
    WHERE r.user_id = ${u} AND h.archived_at IS NOT NULL) AS reminders_on_archived_habits,
  ${count('story_plans')} AS story_plans,
  ${count('media', 'original_bytes IS NULL OR thumb_bytes IS NULL OR (display_pathname IS NOT NULL AND display_bytes IS NULL)')} AS media_unknown_size,
  ${count('media_storage_objects', "status <> 'stored'")} AS storage_rows_not_stored,
  (SELECT COUNT(*) FROM media m WHERE m.user_id = ${u} AND (
    NOT EXISTS (SELECT 1 FROM media_storage_objects s WHERE s.user_id = m.user_id AND s.media_id = m.id AND s.role = 'original' AND s.status = 'stored')
    OR NOT EXISTS (SELECT 1 FROM media_storage_objects s WHERE s.user_id = m.user_id AND s.media_id = m.id AND s.role = 'preview' AND s.status = 'stored')
    OR (m.display_pathname IS NOT NULL AND NOT EXISTS (SELECT 1 FROM media_storage_objects s WHERE s.user_id = m.user_id AND s.media_id = m.id AND s.role = 'display' AND s.status = 'stored'))
  )) AS media_missing_stored_roles,
  (SELECT COUNT(*) FROM media_storage_objects s WHERE s.user_id = ${u} AND s.status = 'stored'
    AND NOT EXISTS (SELECT 1 FROM media m WHERE m.user_id = s.user_id AND m.id = s.media_id)) AS stored_objects_without_media,
  (SELECT COALESCE(SUM(byte_size), 0) FROM media_storage_objects WHERE user_id = ${u} AND status = 'stored') AS stored_bytes,
  ${count('account_storage_producers')} AS unresolved_storage_producers,
  ${count('media_upload_reservations', "status = 'active'")} AS active_upload_reservations,
  ${count('apple_sign_in_credentials')} AS apple_credentials,
  ${count('habits', 'archived_at IS NULL')} AS active_habits,
  (${count('story_phases')} + ${count('story_events')}) AS story_items,
  (SELECT max_active_habits FROM billing_plan_limits WHERE plan = 'pro') AS pro_max_active_habits,
  (SELECT max_story_items FROM billing_plan_limits WHERE plan = 'pro') AS pro_max_story_items,
  (SELECT max_storage_bytes FROM billing_plan_limits WHERE plan = 'pro') AS pro_max_storage_bytes`);

console.log(`Account move preflight: ${database}, one account (counts only).\n\nRows the import copies:`);
for (const table of copied) console.log(`  ${table.padEnd(32)} ${rows[table]}`);
console.log(`  stored bytes                     ${checks.stored_bytes}`);

const blockers = [], decisions = [];
if (checks.unresolved_storage_producers || checks.active_upload_reservations) blockers.push(`uploads in flight (${checks.unresolved_storage_producers} producers, ${checks.active_upload_reservations} reservations): quiesce and reconcile first`);
if (checks.media_unknown_size) blockers.push(`${checks.media_unknown_size} media rows with unknown sizes: finish media accounting first`);
if (checks.media_missing_stored_roles) blockers.push(`${checks.media_missing_stored_roles} media rows missing a stored original/preview/display object`);
if (checks.active_habits > checks.pro_max_active_habits || checks.story_items > checks.pro_max_story_items || checks.stored_bytes > checks.pro_max_storage_bytes) blockers.push('account exceeds Pro limits');
if (checks.custom_reminders) decisions.push(`${checks.custom_reminders} retired custom reminders: 0049 rejects inserting them; drop or convert`);
if (checks.reminders_on_archived_habits) decisions.push(`${checks.reminders_on_archived_habits} reminders on archived habits: need the temporary-unarchive procedure`);
if (checks.archived_habits || checks.habits_with_archive_periods) decisions.push(`${checks.archived_habits} archived habits / ${checks.habits_with_archive_periods} with archive periods (${checks.entries_on_archived_habits} entries): import active, then restore archive fields`);
if (checks.story_plans) decisions.push(`${checks.story_plans} retired story plans: still exported; copy or accept the loss`);
if (checks.stored_objects_without_media) decisions.push(`${checks.stored_objects_without_media} stored objects not attached to media: leave behind (cleanup candidates)`);
if (checks.apple_credentials) decisions.push('Apple sign-in linked: relink Apple on production (relay email may differ)');
decisions.push('production Pro access must exist before import (quota triggers read the production billing projection; sandbox approval alone is not Pro)');

console.log(`\nBlockers (${blockers.length}):${blockers.map(line => `\n  - ${line}`).join('') || ' none'}`);
console.log(`Decisions (${decisions.length}):${decisions.map(line => `\n  - ${line}`).join('')}`);
process.exitCode = blockers.length ? 1 : 0;
