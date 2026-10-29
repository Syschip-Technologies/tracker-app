import { getDb } from '~~/server/db/client';
import { sql } from 'drizzle-orm';
import { assertDevApiRoute } from '~~/server/utils/devApi';
// readBody is auto-imported

export default defineEventHandler(async (event) => {
  assertDevApiRoute(event);

  const body = await readBody<{ userId?: string }>(event);
  const userId = body?.userId;
  if (!userId) {
    event.node.res.statusCode = 400;
    return { error: 'userId is required' };
  }

  const db = getDb();
  // Run raw updates to avoid dialect quirks with IS NULL
  const res1 = await db.run(sql`UPDATE habits SET user_id = ${userId} WHERE user_id IS NULL`);
  const res2 = await db.run(sql`UPDATE days SET user_id = ${userId} WHERE user_id IS NULL`);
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
