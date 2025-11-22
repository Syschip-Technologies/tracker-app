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
