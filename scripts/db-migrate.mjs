#!/usr/bin/env node
// Explicit D1 migration runner for the NuxtHub `_hub_migrations` ledger.
// `wrangler d1 migrations apply` records names WITH `.sql`, while NuxtHub records
// them without, so wrangler would treat every applied migration as pending and
// replay history. Always use this runner for remote databases.
//
//   node scripts/db-migrate.mjs <preview|production>                 status / plan (read-only)
//   node scripts/db-migrate.mjs <env> --apply [--confirm-production] apply pending, in filename order
//   node scripts/db-migrate.mjs <env> --mark <name> [--confirm-production]  record an already-applied migration
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig } from './lib/release.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const migrationsDir = join(root, 'server/db/migrations');
const configs = { preview: 'wrangler.staging.jsonc', production: 'wrangler.jsonc' };

const [envName, ...flags] = process.argv.slice(2);
const fail = (message) => { console.error(`db-migrate: ${message}`); process.exit(1); };
if (!configs[envName]) fail('usage: node scripts/db-migrate.mjs <preview|production> [--apply | --mark <name>] [--confirm-production]');
// The Wrangler config's DB binding is the only owner of which database an environment uses.
const target = { config: configs[envName], database: readConfig(join(root, configs[envName])).d1_databases?.find(db => db.binding === 'DB')?.database_name };
if (!target.database) fail(`${target.config} has no DB binding`);
const apply = flags.includes('--apply');
const markIndex = flags.indexOf('--mark');
const markName = markIndex >= 0 ? flags[markIndex + 1] : null;
const mutating = apply || markName;
if (apply && markName) fail('choose either --apply or --mark');
if (mutating && envName === 'production' && !flags.includes('--confirm-production')) fail('production changes require --confirm-production');

function wrangler(args) {
  return execFileSync('npx', ['wrangler', 'd1', ...args, '--config', target.config], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024
  });
}
function query(sql) {
  const out = wrangler(['execute', target.database, '--remote', '--json', '--command', sql]);
  return JSON.parse(out.slice(out.indexOf('[')))[0].results;
}
function executeFile(sql) {
  const dir = mkdtempSync(join(tmpdir(), 'amd-migrate-'));
  try {
    const file = join(dir, 'migration.sql');
    writeFileSync(file, sql);
    wrangler(['execute', target.database, '--remote', '--yes', '--file', file]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const sqlString = (value) => `'${value.replaceAll("'", "''")}'`;

const files = readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort().map(name => name.slice(0, -4));
const hasLedger = query("SELECT 1 FROM sqlite_master WHERE type='table' AND name='_hub_migrations'").length > 0;
if (!hasLedger && mutating) {
  query('CREATE TABLE _hub_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)');
}
const applied = hasLedger ? query('SELECT name FROM _hub_migrations ORDER BY id').map(row => row.name) : [];
const pending = files.filter(name => !applied.includes(name));
const orphans = applied.filter(name => !files.includes(name));

console.log(`${envName} (${target.database}): ${applied.length} recorded, ${pending.length} pending`);
if (orphans.length) console.log(`WARNING ledger entries with no migration file in this checkout (unmerged branch or renamed file): ${orphans.join(', ')}`);
for (const name of pending) console.log(`  pending ${name}`);

if (markName) {
  if (!files.includes(markName)) fail(`no migration file named ${markName}.sql`);
  if (applied.includes(markName)) fail(`${markName} is already recorded`);
  query(`INSERT INTO _hub_migrations (name) VALUES (${sqlString(markName)})`);
  console.log(`Recorded ${markName} as applied. Only do this after verifying its effects in the database.`);
} else if (apply && pending.length) {
  const info = wrangler(['time-travel', 'info', target.database]);
  const bookmark = info.match(/bookmark is '([^']+)'/)?.[1];
  if (!bookmark) fail('could not record a Time Travel bookmark; refusing to migrate');
  console.log(`Restore point: wrangler d1 time-travel restore ${target.database} --bookmark=${bookmark} --config ${target.config}`);
  for (const name of pending) {
    // The ledger insert shares the file so a failed migration is never recorded.
    const sql = `${readFileSync(join(migrationsDir, `${name}.sql`), 'utf8')}\nINSERT INTO _hub_migrations (name) VALUES (${sqlString(name)});\n`;
    try { executeFile(sql); } catch (error) {
      fail(`${name} failed; later migrations were not attempted.\n${String(error.stderr || error.message).slice(-2000)}`);
    }
    console.log(`  applied ${name}`);
  }
  console.log('Done.');
}
