#!/usr/bin/env node
/**
 * Dev-only SQL helper for quick D1 schema/data inspection.
 *
 * Standalone by design:
 * - No package.json scripts required.
 * - Configure via env vars (optional) and run with `node tools/sql_helper.mjs ...`.
 *
 * Requirements:
 * - The dev server must be running (`pnpm dev`) because this calls the app's
 *   dev-only endpoint `/api/dev/sql`, which executes against NuxtHub's D1 binding.
 *
 * Env:
 * - SQL_HELPER_URL: base URL (default: http://localhost:3000)
 *
 * Usage:
 *   node tools/sql_helper.mjs "select name from sqlite_master where type='table'" --json
 *   node tools/sql_helper.mjs --file ./query.sql
 *   node tools/sql_helper.mjs "select * from habits where user_id = :userId limit 5" --user <uuid>
 *   node tools/sql_helper.mjs "update habits set title='X' where id=?" --params "[\"...\"]" --write
 */

import { readFile } from 'node:fs/promises';

const DEFAULT_URL = process.env.SQL_HELPER_URL || 'http://localhost:3000';

const usage = () => {
  console.log(
    [
      'Usage:',
      '  node tools/sql_helper.mjs "<SQL>" [--json] [--write] [--params <json-array>] [--user <uuid>] [--url <baseUrl>]',
      '  node tools/sql_helper.mjs --file <path.sql> [--json] [--write] [--params <json-array>] [--user <uuid>] [--url <baseUrl>]',
      '',
      'Env:',
      `  SQL_HELPER_URL=${DEFAULT_URL}`,
      '',
      'Notes:',
      '  - Requires the dev server to be running (pnpm dev).',
      '  - Executes only ONE statement per call.'
    ].join('\n')
  );
};

const parseArgs = (argv) => {
  const out = {
    sql: null,
    file: null,
    json: false,
    write: false,
    paramsJson: null,
    user: null,
    url: DEFAULT_URL,
    help: false
  };

  const args = [...argv];
  while (args.length) {
    const a = args.shift();
    if (!a) continue;

    if (a === '-h' || a === '--help') out.help = true;
    else if (a === '--json') out.json = true;
    else if (a === '--write') out.write = true;
    else if (a === '--file') out.file = args.shift() ?? null;
    else if (a === '--params') out.paramsJson = args.shift() ?? null;
    else if (a === '--user') out.user = args.shift() ?? null;
    else if (a === '--url') out.url = args.shift() ?? DEFAULT_URL;
    else if (a.startsWith('-')) {
      throw new Error(`Unknown option: ${a}`);
    } else {
      // First positional becomes the SQL string.
      if (out.sql == null) out.sql = a;
      else out.sql += ` ${a}`;
    }
  }

  return out;
};

const escapeSqlString = (value) => String(value).replace(/'/g, "''");

const isUuidLike = (value) =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const applyUserSubstitution = (sql, user) => {
  if (!user) return sql;
  if (!isUuidLike(user)) {
    throw new Error(`--user must be a UUID (got "${user}")`);
  }
  return sql.replaceAll(':userId', `'${escapeSqlString(user)}'`);
};

const parseParams = (paramsJson) => {
  if (!paramsJson) return [];
  try {
    const parsed = JSON.parse(paramsJson);
    if (!Array.isArray(parsed)) throw new Error('params must be a JSON array');
    return parsed;
  } catch (e) {
    throw new Error(`Failed to parse --params JSON: ${(e && e.message) || String(e)}`);
  }
};

const run = async () => {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    usage();
    process.exit(0);
  }

  let sql = opts.sql;
  if (!sql && opts.file) {
    sql = await readFile(opts.file, 'utf8');
  }
  if (!sql) {
    usage();
    process.exit(1);
  }

  sql = applyUserSubstitution(sql, opts.user).trim();
  const params = parseParams(opts.paramsJson);

  const url = `${opts.url.replace(/\/+$/g, '')}/api/dev/sql`;

  let res;
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sql, params, allowWrite: opts.write })
    });
    const text = await r.text();
    if (!r.ok) {
      let msg = text;
      try {
        const parsed = JSON.parse(text);
        msg = parsed?.statusMessage || parsed?.message || msg;
      } catch {
        // ignore
      }
      throw new Error(`HTTP ${r.status}: ${msg}`);
    }
    res = text ? JSON.parse(text) : {};
  } catch (e) {
    console.error(`[sql_helper] Failed to run SQL via ${url}`);
    console.error((e && e.message) || String(e));
    console.error('Is `pnpm dev` running? This endpoint is dev-only.');
    process.exit(1);
  }

  if (opts.json) {
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (res?.kind === 'all') {
    const rows = Array.isArray(res.results) ? res.results : [];
    if (rows.length) console.table(rows);
    else console.log('(no rows)');
    if (res.meta) console.log('meta:', res.meta);
    return;
  }

  if (res?.kind === 'run') {
    if (res.meta) console.log('meta:', res.meta);
    console.log(res.success === false ? 'success: false' : 'success: true');
    return;
  }

  console.log(res);
};

run();

