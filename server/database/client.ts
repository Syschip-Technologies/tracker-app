import { drizzle } from 'drizzle-orm/d1';
import type { D1Database } from '@cloudflare/workers-types';
import * as schema from './schema';

type DbInstance = ReturnType<typeof drizzle>;

let dbInstance: DbInstance | null = null;

export function getDb(): DbInstance {
  if (!dbInstance) {
    const database = hubDatabase() as unknown as D1Database;
    dbInstance = drizzle(database, { schema });
  }
  return dbInstance;
}

export type DbClient = DbInstance;

// Backwards-compatible lazy export for code that still imports { db }.
// This avoids calling hubDatabase() at module load while keeping the db API surface.
export const db: DbClient = new Proxy({} as DbClient, {
  get(_target, prop, receiver) {
    const instance = getDb() as any;
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === 'function' ? value.bind(instance) : value;
  }
}) as DbClient;
