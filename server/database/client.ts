import { drizzle } from 'drizzle-orm/d1';
import type { D1Database } from '@cloudflare/workers-types';
import * as schema from './schema';

const database = hubDatabase() as unknown as D1Database;

export const db = drizzle(database, { schema });
export type DbClient = typeof db;
