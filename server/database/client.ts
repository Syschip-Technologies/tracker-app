import { drizzle } from 'drizzle-orm/d1';
import type { D1Database } from '@cloudflare/workers-types';
import { useRuntimeConfig } from '#imports';
import * as schema from './schema';

type D1Result<T = unknown> = {
  results: T[];
  success: boolean;
  meta?: Record<string, unknown>;
};

type D1ExecResult = {
  success: boolean;
  meta?: Record<string, unknown>;
};

type D1Statement<T = unknown> = {
  bind: (...params: unknown[]) => D1Statement<T>;
  all: () => Promise<D1Result<T>>;
  run: () => Promise<D1ExecResult>;
  first: <R = unknown>(colName?: string) => Promise<R | null>;
};

type D1DbLike = {
  prepare: <T = unknown>(query: string) => D1Statement<T>;
  exec: (query: string) => Promise<D1ExecResult>;
};

let _rawDb: D1DbLike | null = null;
let _db: any;

function resolveD1Binding(): D1Database | null {
  const binding =
    (process.env as any).DB ||
    (globalThis as any).__env__?.DB ||
    (globalThis as any).DB;

  if (binding && typeof binding.prepare === 'function') {
    return binding as D1Database;
  }

  return null;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`[db] Missing required env var ${name}`);
  }
  return value;
}

async function d1HttpRaw(sql: string, params: unknown[]) {
  const config = useRuntimeConfig();
  const databaseId = String(config.hubRemoteDev?.previewD1DatabaseId || '').trim();
  if (!databaseId) {
    throw new Error('[db] Missing runtimeConfig.hubRemoteDev.previewD1DatabaseId');
  }

  const accountId = requireEnv('NUXT_HUB_CLOUDFLARE_ACCOUNT_ID');
  const apiToken = requireEnv('NUXT_HUB_CLOUDFLARE_API_TOKEN');

  const { errors, success, result } = await $fetch<any>(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/raw`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'Content-Type': 'application/json',
      },
      body: { sql, params },
    }
  );

  if (errors?.length > 0 || !success) {
    throw new Error(`[db] D1 HTTP error: ${JSON.stringify({ errors, success })}`);
  }

  const queryResult = Array.isArray(result) ? result[0] : null;
  if (!queryResult?.success) {
    throw new Error('[db] D1 HTTP error: query failed');
  }

  return queryResult?.results ?? {};
}

function createHttpD1(): D1DbLike {
  const statement = (query: string): D1Statement => {
    let boundParams: unknown[] = [];

    const bind = (...params: unknown[]) => {
      boundParams = params;
      return api;
    };

    const all = async () => {
      const results = await d1HttpRaw(query, boundParams);
      const rows = (results?.rows ?? []) as any[];
      const meta = (results?.meta ?? {}) as Record<string, unknown>;
      return { results: rows, success: true, meta } satisfies D1Result;
    };

    const run = async () => {
      const results = await d1HttpRaw(query, boundParams);
      const meta = (results?.meta ?? {}) as Record<string, unknown>;
      return { success: true, meta } satisfies D1ExecResult;
    };

    const first = async <R = unknown>(colName?: string): Promise<R | null> => {
      const { results } = await all();
      const row: any = results?.[0] ?? null;
      if (!row) return null;
      if (colName) return (row as any)[colName] ?? null;
      // D1's first() returns the value of first column by default.
      const firstKey = Object.keys(row)[0];
      return (row as any)[firstKey] ?? null;
    };

    const api: D1Statement = { bind, all, run, first };
    return api;
  };

  return {
    prepare: (query: string) => statement(query),
    exec: async (query: string) => {
      await d1HttpRaw(query, []);
      return { success: true } satisfies D1ExecResult;
    },
  };
}

export function getRawDb(): D1DbLike {
  if (_rawDb) return _rawDb;

  const binding = resolveD1Binding();
  if (binding) {
    _rawDb = binding as unknown as D1DbLike;
    return _rawDb;
  }

  _rawDb = createHttpD1();
  return _rawDb;
}

function getDb() {
  if (!_db) {
    _db = drizzle(getRawDb() as unknown as D1Database, { schema });
  }
  return _db;
}

export const db = new Proxy({}, { get(_target, prop) { return getDb()[prop as any]; } }) as any;
export type DbClient = typeof db;
