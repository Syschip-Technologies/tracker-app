import { getDb } from '~~/server/db/client';
import { sql } from 'drizzle-orm';
import { unwrapRows } from '~~/server/db/utils';

export default defineEventHandler(async (event) => {
  // Soft guard
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEV_MIGRATIONS !== 'true') {
    event.node.res.statusCode = 404;
    return { error: 'Not found' };
  }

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
