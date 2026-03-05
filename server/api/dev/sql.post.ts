import { createError, readBody } from 'h3';
import { sql as sqlTag } from 'drizzle-orm';
import { getDb } from '~~/server/db/client';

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

const describeSqlExecutionError = (error: unknown): string => {
  const visited = new Set<unknown>();

  const walk = (value: unknown): string[] => {
    if (!value || visited.has(value)) {
      return [];
    }
    visited.add(value);

    if (value instanceof Error) {
      return [
        value.message,
        ...walk((value as Error & { cause?: unknown }).cause)
      ].filter(Boolean);
    }

    if (typeof value === 'object') {
      const record = value as {
        message?: unknown;
        statusMessage?: unknown;
        data?: {
          error?: unknown;
          message?: unknown;
          errors?: Array<{ message?: unknown }>;
        };
        cause?: unknown;
      };

      const dataErrors = Array.isArray(record.data?.errors)
        ? record.data.errors.map((item) => item?.message).filter((message): message is string => typeof message === 'string' && message.trim().length > 0)
        : [];
      const direct = [
        typeof record.message === 'string' ? record.message : null,
        typeof record.statusMessage === 'string' ? record.statusMessage : null,
        typeof record.data?.error === 'string' ? record.data.error : null,
        typeof record.data?.message === 'string' ? record.data.message : null,
        ...dataErrors
      ].filter((message): message is string => Boolean(message && message.trim()));

      return [
        ...direct,
        ...walk(record.cause)
      ];
    }

    if (typeof value === 'string' && value.trim()) {
      return [value];
    }

    return [];
  };

  const messages = walk(error)
    .map((message) => message.trim())
    .filter(Boolean);

  const queryMessage = messages.find((message) => !message.startsWith('Failed query:'));
  return queryMessage || messages[0] || 'SQL execution failed';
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

  if (params.length) {
    throw createError({ statusCode: 400, statusMessage: 'params are not supported; embed values directly in the SQL string' });
  }

  // Heuristic: treat these as result-returning.
  const shouldAll = ['select', 'pragma', 'with', 'explain'].includes(kw);
  try {
    const db = getDb();
    if (shouldAll) {
      const results = await db.all(sqlTag.raw(sql));
      return { ok: true, kind: 'all', results };
    }

    const res = (await db.run(sqlTag.raw(sql))) as Record<string, unknown>;
    return { ok: true, kind: 'run', ...res };
  } catch (error) {
    throw createError({ statusCode: 400, statusMessage: describeSqlExecutionError(error) });
  }
});
