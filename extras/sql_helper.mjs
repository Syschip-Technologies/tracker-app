#!/usr/bin/env node
/**
 * Dev-only SQL helper for the Tracker App.
 *
 * Designed for LLM/tool-call workflows:
 * - Runs a single SQL statement against the currently-running `pnpm dev` server
 *   (which has NuxtHub D1 bindings wired via `hubDatabase()`).
 * - Prints results to stdout (table by default, JSON with `--json`).
 *
 * Usage:
 *   pnpm sql "select name from sqlite_master limit 5"
 *   pnpm sql --file extras/queries/example.sql
 *   pnpm sql "select * from habits where user_id = ':userId' limit 5" --user <uuid>
 *   pnpm sql "update habits set title = 'X' where id = ?" --params "[\"...\"]" --write
 */

import { readFile } from 'node:fs/promises';

const DEFAULT_URL = process.env.SQL_HELPER_URL || 'http://localhost:3000';

const usage = () => {
  // Keep this short for tool-call readability.
  console.log(
    [
      'Usage:',
      '  pnpm sql "<SQL>" [--json] [--write] [--params <json-array>] [--user <uuid>] [--url <baseUrl>]',
      '  pnpm sql --file <path.sql> [--json] [--write] [--params <json-array>] [--user <uuid>] [--url <baseUrl>]',
      '',
      'Defaults:',
      `  --url ${DEFAULT_URL}`,
      '  --json false (prints a table when possible)',
      '  --write false (blocks INSERT/UPDATE/DELETE/etc unless enabled)',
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
  // For convenience in ad-hoc queries; still validate + escape.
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
      // Nitro/h3 errors usually serialize JSON with statusMessage/message; keep robust.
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

