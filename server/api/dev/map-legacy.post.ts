import { getDb } from '~~/server/database/client';
import { sql } from 'drizzle-orm';
// readBody is auto-imported

/**
 * One-time mapping endpoint to backfill user_id for legacy rows.
 * Usage: POST /api/dev/map-legacy { userId: 'uuid' }
 * WARNING: Keep this endpoint disabled or remove after use in production.
 */
export default defineEventHandler(async (event) => {
  // Optional soft-guard via env flag
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEV_MIGRATIONS !== 'true') {
    event.node.res.statusCode = 404;
    return { error: 'Not found' };
  }

  const body = await readBody<{ userId?: string }>(event);
  const userId = body?.userId;
  if (!userId) {
    event.node.res.statusCode = 400;
    return { error: 'userId is required' };
  }

  const db = getDb();
  // Run raw updates to avoid dialect quirks with IS NULL
  const res1 = await db.run(sql`UPDATE habits SET user_id = ${userId} WHERE user_id IS NULL`);
  const res2 = await db.run(sql`UPDATE journal_days SET user_id = ${userId} WHERE user_id IS NULL`);
  const res3 = await db.run(sql`UPDATE day_habits SET user_id = ${userId} WHERE user_id IS NULL`);

  return {
    ok: true,
    mapped: {
      habits: (res1 as any)?.rowsAffected ?? null,
      days: (res2 as any)?.rowsAffected ?? null,
      day_habits: (res3 as any)?.rowsAffected ?? null,
    }
  };
});
