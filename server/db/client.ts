import { db } from 'hub:db';

export function getDb() {
  return db;
}

export type DbClient = typeof db;
