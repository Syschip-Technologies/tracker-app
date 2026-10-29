import { getDb } from '~~/server/db/client';
import { sql } from 'drizzle-orm';
import { unwrapRows } from '~~/server/db/utils';
import { assertDevApiRoute } from '~~/server/utils/devApi';

export default defineEventHandler(async (event) => {
  assertDevApiRoute(event);

  const db = getDb();
  const daysBy = await db.run(sql`SELECT user_id, COUNT(*) as c FROM days GROUP BY user_id`);
  const habitsBy = await db.run(sql`SELECT user_id, COUNT(*) as c FROM habits GROUP BY user_id`);
  const linksBy = await db.run(sql`SELECT user_id, COUNT(*) as c FROM day_habits GROUP BY user_id`);

  return {
    ok: true,
    days: unwrapRows(daysBy),
    habits: unwrapRows(habitsBy),
    day_habits: unwrapRows(linksBy)
  };
});
