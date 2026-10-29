import { drizzle as drizzleD1 } from 'drizzle-orm/d1';
import { drizzle as drizzleSqliteProxy } from 'drizzle-orm/sqlite-proxy';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core/db';
import { useRuntimeConfig } from '#imports';
import * as schema from './schema';
import { buildRemoteD1BatchBody, runNativeD1Batch, validateRemoteD1BatchResponse, type D1BatchStatement, type D1BindingLike } from '~~/lib/database/d1Batch';
export { runNativeD1Batch, validateRemoteD1BatchResponse } from '~~/lib/database/d1Batch';

type D1Binding = D1BindingLike;

export type DbClient = BaseSQLiteDatabase<'async', unknown, typeof schema>;

let cachedDb: DbClient | null = null;
let testBatchExecutor: ((statements: D1BatchStatement[]) => Promise<unknown[]>) | null = null;
const D1_PROXY_MAX_RETRIES = 2;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function normalizeD1ProxyRows(rows: unknown[], method: string): unknown[] | undefined {
  return method === 'get' ? rows[0] as unknown[] | undefined : rows;
}

function describeD1ProxyError(error: unknown): string {
  const err = error as {
    data?: {
      errors?: Array<{ message?: string }>;
      error?: string;
      message?: string;
    };
    statusCode?: number;
    statusMessage?: string;
    message?: string;
  };

  const apiErrors = Array.isArray(err?.data?.errors)
    ? err.data.errors.map((item) => item?.message).filter((message): message is string => Boolean(message))
    : [];
  const detail =
    apiErrors[0]
    || err?.data?.error
    || err?.data?.message
    || err?.statusMessage
    || err?.message
    || 'Unknown D1 HTTP error';
  const statusCode = typeof err?.statusCode === 'number' ? err.statusCode : null;

  return `[db] D1 HTTP error${statusCode ? ` ${statusCode}` : ''}: ${detail}`;
}

function resolveD1Binding(): D1Binding | null {
  const binding =
    (process.env as any).DB ||
    (globalThis as any).__env__?.DB ||
    (globalThis as any).DB;

  if (binding && typeof binding.prepare === 'function') {
    return binding as D1Binding;
  }

  return null;
}

export async function executeD1Batch(statements: D1BatchStatement[]) {
  if (!statements.length) return [];
  if (testBatchExecutor) return await testBatchExecutor(statements);
  const binding = resolveD1Binding();
  if (binding) return await runNativeD1Batch(binding, statements);

  const config = useRuntimeConfig();
  const databaseId = String(config.hubRemoteDev?.previewD1DatabaseId || '').trim();
  if (!databaseId) throw new Error('[db] Missing runtimeConfig.hubRemoteDev.previewD1DatabaseId');
  const accountId = requireEnv('NUXT_HUB_CLOUDFLARE_ACCOUNT_ID');
  const apiToken = requireEnv('NUXT_HUB_CLOUDFLARE_API_TOKEN');
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;
  const response = await $fetch(endpoint, {
    method: 'POST',
    retry: 0,
    headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
    body: buildRemoteD1BatchBody(statements)
  }).catch((error: unknown) => {
    // Match single-query failures so local remote-D1 callers can recognize
    // constraint/quota violations rather than treating them as network failures.
    throw new Error(describeD1ProxyError(error));
  });
  return await validateRemoteD1BatchResponse(response, statements.length);
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`[db] Missing required env var ${name}`);
  }
  return value;
}

export function getDb() {
  if (cachedDb) {
    return cachedDb;
  }

  const d1 = resolveD1Binding();
  if (d1) {
    cachedDb = drizzleD1(d1 as any, { schema }) as unknown as DbClient;
    return cachedDb;
  }

  const config = useRuntimeConfig();
  const databaseId = String(config.hubRemoteDev?.previewD1DatabaseId || '').trim();
  if (!databaseId) {
    throw new Error('[db] Missing runtimeConfig.hubRemoteDev.previewD1DatabaseId');
  }

  const accountId = requireEnv('NUXT_HUB_CLOUDFLARE_ACCOUNT_ID');
  const apiToken = requireEnv('NUXT_HUB_CLOUDFLARE_API_TOKEN');

  cachedDb = drizzleSqliteProxy(async (sql, params, method) => {
    if (method === 'values') method = 'all';

    const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/raw`;
    let response: any;
    let lastError: unknown;
    // A lost mutation response may already have committed. Domain idempotency,
    // not a transport retry, decides whether it is safe to replay that write.
    const maxRetries = /^\s*SELECT\b/i.test(sql) ? D1_PROXY_MAX_RETRIES : 0;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        response = await $fetch(endpoint, {
          method: 'POST',
          retry: 0,
          headers: {
            Authorization: `Bearer ${apiToken}`,
            'Content-Type': 'application/json',
          },
          body: { sql, params },
        });
        lastError = null;
        break;
      } catch (error: any) {
        lastError = error;
        const statusCode = typeof error?.statusCode === 'number'
          ? error.statusCode
          : typeof error?.response?.status === 'number'
            ? error.response.status
            : null;
        const message = String(error?.message || '');
        const isTransient =
          statusCode == null
          || statusCode >= 500
          || statusCode === 429
          || message.includes('fetch failed')
          || message.includes('<no response>');

        if (!isTransient || attempt === maxRetries) {
          break;
        }

        await sleep(200 * (attempt + 1));
      }
    }

    if (lastError) {
      throw new Error(describeD1ProxyError(lastError));
    }

    const { errors, success, result } = response ?? {};
    if (errors?.length > 0 || !success) {
      throw new Error(`[db] D1 HTTP error: ${JSON.stringify({ errors, success })}`);
    }

    const queryResult = Array.isArray(result) ? result[0] : null;
    if (!queryResult?.success) {
      throw new Error('[db] D1 HTTP error: query failed');
    }

    const rows = queryResult.results?.rows || [];
    // Drizzle types every proxy response as an array, while its `.get()` path
    // expects one row or undefined at runtime.
    return { rows: normalizeD1ProxyRows(rows, method) as unknown[] };
  }, { schema }) as unknown as DbClient;

  return cachedDb;
}

export function setDbClientForTesting(db: DbClient | null) {
  if (process.env.NODE_ENV !== 'test') throw new Error('Test database injection is disabled outside tests');
  cachedDb = db;
}

export function setD1BatchExecutorForTesting(executor: ((statements: D1BatchStatement[]) => Promise<unknown[]>) | null) {
  if (process.env.NODE_ENV !== 'test') throw new Error('Test batch injection is disabled outside tests');
  testBatchExecutor = executor;
}
