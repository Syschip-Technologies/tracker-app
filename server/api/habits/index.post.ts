import { readBody } from 'h3';
import { createHabit } from '~~/server/database/repositories/habits';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { habitCreateSchema } from '~~/lib/domain/habits';
import { clearUserAppDataCache, clearUserHabitsEntriesCache } from '~~/server/utils/cache';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const body = await readBody(event);
  const payload = habitCreateSchema.parse(body ?? {});
  const habit = await createHabit(userId, payload);
  await clearUserAppDataCache(userId);
  await clearUserHabitsEntriesCache(userId);
  event.node.res.statusCode = 201;
  return habit;
});
