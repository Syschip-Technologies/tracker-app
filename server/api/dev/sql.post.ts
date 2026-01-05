import { createError, readBody } from 'h3';

type SqlBody = {
  sql?: string;
  params?: unknown[];
  allowWrite?: boolean;
};

const isDev = () => process.env.NODE_ENV === 'development';

const firstKeyword = (sql: string) => {
  const s = sql.trim().replace(/^--.*$/gm, '').trim();
  const m = s.match(/^[a-zA-Z]+/);
  return (m?.[0] ?? '').toLowerCase();
};

const isWriteKeyword = (kw: string) => {
  return [
    'insert',
    'update',
    'delete',
    'drop',
    'alter',
    'create',
    'replace',
    'truncate',
    'vacuum',
    'reindex'
  ].includes(kw);
};

export default defineEventHandler(async (event) => {
  // This endpoint is intentionally dev-only; never expose raw SQL execution in
  // preview/prod deployments.
  if (!isDev()) {
    throw createError({ statusCode: 404, statusMessage: 'Not found' });
  }

  const body = (await readBody<SqlBody>(event)) ?? {};
  const sql = String(body.sql ?? '').trim();
  const params = Array.isArray(body.params) ? body.params : [];
  const allowWrite = Boolean(body.allowWrite);

  if (!sql) {
    throw createError({ statusCode: 400, statusMessage: 'Missing SQL' });
  }
  if (sql.length > 50_000) {
    throw createError({ statusCode: 400, statusMessage: 'SQL too large' });
  }

  // Safety: keep this a single-statement executor to reduce accidental damage.
  const compact = sql.replace(/;\s*$/g, '');
  const nonEmptyStatements = compact
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
  if (nonEmptyStatements.length > 1) {
    throw createError({ statusCode: 400, statusMessage: 'Only one SQL statement is supported per request' });
  }

  const kw = firstKeyword(sql);
  if (!allowWrite && isWriteKeyword(kw)) {
    throw createError({ statusCode: 400, statusMessage: 'Write queries require allowWrite=true' });
  }

  const db = hubDatabase();
  const stmt = db.prepare(sql);
  const bound = params.length ? stmt.bind(...params) : stmt;

  // Heuristic: treat these as result-returning.
  const shouldAll = ['select', 'pragma', 'with', 'explain'].includes(kw);
  if (shouldAll) {
    const res = await bound.all();
    return { ok: true, kind: 'all' as const, ...res };
  }

  const res = await bound.run();
  return { ok: true, kind: 'run' as const, ...res };
});

