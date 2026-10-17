#!/usr/bin/env node
// D1 logical backup and restore (T0037). `wrangler d1 export` refuses a database holding a virtual
// table (`days_fts`), so data is exported table by table and the schema comes from sqlite_master.
// Restore order: tables, data, FTS rebuild, then indexes and triggers, so guard triggers never fire
// on restored rows. Every export is proven by restoring it into a fresh local D1.
//
//   node scripts/d1-backup.mjs export <preview|production> --out <dir>
//   node scripts/d1-backup.mjs verify <dir>
//   node scripts/d1-backup.mjs restore <dir> --into <database name> --config <wrangler config>
//   node scripts/d1-backup.mjs restore-ledger <dir> --namespace-id <KV id> --config <wrangler config>
//
// A backup directory holds schema.json, data.sql, deletion-ledger.json and manifest.json. It
// contains personal data: keep it in a private, encrypted location (scripts/d1-backup.sh).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readConfig } from './lib/release.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const configs = { production: 'wrangler.jsonc', preview: 'wrangler.staging.jsonc' };
const LEDGER_PREFIX = 'account-deletion:';
const fail = message => { console.error(`d1-backup: ${message}`); process.exit(1); };
const flag = name => { const at = process.argv.indexOf(name); return at > 0 ? process.argv[at + 1] : undefined; };
const sha256 = file => createHash('sha256').update(readFileSync(file)).digest('hex');

const wrangler = args => execFileSync('npx', ['wrangler', ...args], {
  cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024
});
const binding = configFile => readConfig(join(root, configFile));
const query = (database, where, configFile, sql) => {
  const out = wrangler(['d1', 'execute', database, ...where, '--json', '--command', sql, '--config', configFile]);
  return JSON.parse(out.slice(out.indexOf('[')))[0].results;
};

// Internal tables are owned by SQLite or D1; FTS shadow tables are recreated by their virtual table.
const SCHEMA_SQL = `SELECT type, name, tbl_name, sql FROM sqlite_master
  WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY rowid`;
function classify(schema) {
  const virtual = schema.filter(item => item.type === 'table' && /^CREATE VIRTUAL TABLE/i.test(item.sql));
  const shadow = new Set(schema.filter(item => virtual.some(vt =>
    item.type === 'table' && item.name.startsWith(`${vt.name}_`) && item.name !== vt.name)).map(item => item.name));
  const tables = schema.filter(item => item.type === 'table' && !virtual.includes(item) && !shadow.has(item.name));
  return { virtual, shadow, tables, rest: schema.filter(item => !['table'].includes(item.type)) };
}

function restoreSql(dir) {
  const schema = JSON.parse(readFileSync(join(dir, 'schema.json'), 'utf8'));
  const { virtual, tables, rest } = classify(schema);
  const order = { index: 0, view: 1, trigger: 2 };
  return [
    'PRAGMA defer_foreign_keys=TRUE;',
    ...tables.map(item => `${item.sql};`),
    readFileSync(join(dir, 'data.sql'), 'utf8'),
    ...virtual.map(item => `${item.sql};`),
    ...virtual.filter(item => /USING\s+fts5/i.test(item.sql)).map(item => `INSERT INTO "${item.name}"("${item.name}") VALUES('rebuild');`),
    ...rest.sort((a, b) => order[a.type] - order[b.type]).map(item => `${item.sql};`)
  ].join('\n');
}

// Restores into a fresh local D1 and returns what it holds; throws on any schema or integrity gap.
function verify(dir, expectedSchema) {
  const configFile = configs.preview;
  const database = binding(configFile).d1_databases.find(db => db.binding === 'DB').database_name;
  const scratch = mkdtempSync(join(tmpdir(), 'd1-restore-'));
  try {
    const sqlFile = join(scratch, 'restore.sql');
    writeFileSync(sqlFile, restoreSql(dir));
    const where = ['--local', '--persist-to', join(scratch, 'state')];
    wrangler(['d1', 'execute', database, ...where, '--yes', '--file', sqlFile, '--config', configFile]);
    const restored = query(database, where, configFile, SCHEMA_SQL);
    const normalize = items => items.map(item => `${item.type}\u0000${item.name}\u0000${item.sql.replace(/\s+/g, ' ')}`).sort();
    const missing = normalize(expectedSchema).filter(item => !normalize(restored).includes(item));
    const extra = normalize(restored).filter(item => !normalize(expectedSchema).includes(item));
    if (missing.length || extra.length) throw new Error(`schema parity failed: ${missing.length} missing, ${extra.length} extra`);
    const { tables, virtual } = classify(restored);
    const counts = query(database, where, configFile,
      `SELECT ${tables.map(item => `(SELECT COUNT(*) FROM "${item.name}") AS "${item.name}"`).join(', ')}`)[0];
    for (const vt of virtual.filter(item => /USING\s+fts5/i.test(item.sql))) {
      query(database, where, configFile, `INSERT INTO "${vt.name}"("${vt.name}") VALUES('integrity-check')`);
    }
    const orphans = query(database, where, configFile, 'PRAGMA foreign_key_check');
    if (orphans.length) throw new Error(`foreign key check failed: ${orphans.length} rows`);
    const head = tables.some(item => item.name === '_hub_migrations')
      ? query(database, where, configFile, 'SELECT name FROM _hub_migrations ORDER BY id DESC LIMIT 1')[0]?.name ?? null
      : null;
    return { counts, ledgerHead: head, schemaObjects: restored.length };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

// The ledger with its values, in `wrangler kv bulk put` format: replay needs each entry's operation ID.
function exportLedger(namespaceId, configFile) {
  const kv = args => { const out = wrangler(['kv', ...args, '--namespace-id', namespaceId, '--remote', '--config', configFile]); return JSON.parse(out.slice(out.search(/[[{]/))); };
  const keys = kv(['key', 'list', '--prefix', LEDGER_PREFIX]);
  const scratch = mkdtempSync(join(tmpdir(), 'd1-ledger-'));
  try {
    const entries = [];
    for (let at = 0; at < keys.length; at += 100) {
      const batch = keys.slice(at, at + 100);
      writeFileSync(join(scratch, 'keys.json'), JSON.stringify(batch.map(key => key.name)));
      const values = kv(['bulk', 'get', join(scratch, 'keys.json')]);
      for (const key of batch) {
        const value = values[key.name]?.value ?? values[key.name];
        if (typeof value !== 'string') {
          // Only a key whose listed expiration has passed may be missing; anything else would drop a deletion.
          if (key.expiration && key.expiration * 1000 <= Date.now()) continue;
          fail(`deletion ledger entry ${key.name} could not be read; retry`);
        }
        let entry;
        try { entry = JSON.parse(value); } catch { entry = null; }
        if (!entry || entry.userId !== key.name.slice(LEDGER_PREFIX.length) || !entry.operationId || !entry.acceptedAt) {
          fail(`deletion ledger entry ${key.name} is malformed`);
        }
        entries.push({ key: key.name, value, ...(key.expiration ? { expiration: key.expiration } : {}) });
      }
    }
    return entries;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

function exportBackup(environment, out) {
  const configFile = configs[environment];
  if (!configFile) fail('environment must be preview or production');
  if (!out) fail('--out <dir> is required');
  const config = binding(configFile);
  const database = config.d1_databases.find(db => db.binding === 'DB').database_name;
  const remote = ['--remote'];
  mkdirSync(out, { recursive: true });
  const schema = query(database, remote, configFile, SCHEMA_SQL);
  const { tables } = classify(schema);
  const data = join(resolve(out), 'data.sql');
  // One export call: D1 serves it from a single consistent snapshot.
  wrangler(['d1', 'export', database, ...remote, '--no-schema', ...tables.flatMap(item => ['--table', item.name]),
    '--output', data, '--config', configFile]);
  // Schema read separately: refuse a backup that straddles a migration.
  const after = query(database, remote, configFile, SCHEMA_SQL);
  if (JSON.stringify(after) !== JSON.stringify(schema)) fail('schema changed during export; retry');
  writeFileSync(join(out, 'schema.json'), `${JSON.stringify(schema, null, 2)}\n`);

  const ledger = exportLedger(config.kv_namespaces.find(ns => ns.binding === 'KV').id, configFile);
  writeFileSync(join(out, 'deletion-ledger.json'), `${JSON.stringify(ledger, null, 2)}\n`);

  const proof = verify(out, schema);
  const files = Object.fromEntries(['schema.json', 'data.sql', 'deletion-ledger.json'].map(name => [name, sha256(join(out, name))]));
  const revision = process.env.GITHUB_SHA || execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const manifest = {
    environment, database, createdAt: new Date().toISOString(), revision, ledgerHead: proof.ledgerHead,
    schemaObjects: proof.schemaObjects, rows: proof.counts, deletionLedgerEntries: ledger.length, files
  };
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const rows = Object.values(proof.counts).reduce((sum, n) => sum + Number(n), 0);
  console.log(`d1-backup: ${environment} ${database}: ${tables.length} tables, ${rows} rows, ledger head ${proof.ledgerHead}, ${ledger.length} deletion ledger entries; restore verified`);
}

function checkFiles(dir) {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  for (const [name, digest] of Object.entries(manifest.files)) {
    if (sha256(join(dir, name)) !== digest) fail(`${name} does not match its manifest checksum`);
  }
  return manifest;
}

const [command, target] = process.argv.slice(2);
if (command === 'export') exportBackup(target, flag('--out'));
else if (command === 'verify') {
  if (!target) fail('usage: verify <dir>');
  const manifest = checkFiles(target);
  const proof = verify(target, JSON.parse(readFileSync(join(target, 'schema.json'), 'utf8')));
  const differs = Object.keys({ ...manifest.rows, ...proof.counts }).filter(name => Number(manifest.rows[name]) !== Number(proof.counts[name]));
  if (differs.length || proof.ledgerHead !== manifest.ledgerHead) fail(`restored rows differ from the manifest: ${differs.join(', ') || 'ledger head'}`);
  console.log(`d1-backup: ${target} restores with schema parity, matching row counts and ledger head ${proof.ledgerHead}`);
} else if (command === 'restore') {
  const into = flag('--into'), configFile = flag('--config');
  if (!target || !into || !configFile) fail('usage: restore <dir> --into <database name> --config <wrangler config>');
  checkFiles(target);
  // Never the live databases: restores go into a new database that a disposable Worker version is
  // pointed at (docs/backup-recovery.md).
  const live = Object.values(configs).map(file => binding(file).d1_databases.find(db => db.binding === 'DB').database_name);
  if (live.includes(into)) fail(`${into} is a live database; restore into a new database instead`);
  if (query(into, ['--remote'], configFile, "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'").length) {
    fail(`${into} is not empty`);
  }
  const scratch = mkdtempSync(join(tmpdir(), 'd1-restore-'));
  try {
    writeFileSync(join(scratch, 'restore.sql'), restoreSql(target));
    wrangler(['d1', 'execute', into, '--remote', '--yes', '--file', join(scratch, 'restore.sql'), '--config', configFile]);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  console.log(`d1-backup: restored ${target} into ${into}. Next: replay the deletion ledger before serving traffic.`);
} else if (command === 'restore-ledger') {
  // Only after losing KV itself: re-puts the backed-up ledger so the replay endpoint can read it.
  const namespaceId = flag('--namespace-id'), configFile = flag('--config');
  if (!target || !namespaceId || !configFile) fail('usage: restore-ledger <dir> --namespace-id <id> --config <wrangler config>');
  checkFiles(target);
  // KV rejects past expirations; an entry expired since the backup was completed long before it.
  const soon = Math.floor(Date.now() / 1000) + 120;
  const recorded = JSON.parse(readFileSync(join(target, 'deletion-ledger.json'), 'utf8'));
  const entries = recorded.filter(entry => !entry.expiration || entry.expiration > soon);
  if (entries.length < recorded.length) console.log(`d1-backup: skipping ${recorded.length - entries.length} expired ledger entries (their deletions completed more than 35 days before this restore).`);
  const scratch = mkdtempSync(join(tmpdir(), 'd1-ledger-'));
  try {
    writeFileSync(join(scratch, 'ledger.json'), JSON.stringify(entries));
    wrangler(['kv', 'bulk', 'put', join(scratch, 'ledger.json'), '--namespace-id', namespaceId, '--remote', '--config', configFile]);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  console.log(`d1-backup: re-put ${entries.length} deletion ledger entries. Next: replay the deletion ledger.`);
} else {
  fail('usage: export <preview|production> --out <dir> | verify <dir> | restore <dir> --into <database> --config <file> | restore-ledger <dir> --namespace-id <id> --config <file>');
}
