import { createError } from 'h3';
import { deleteHabit } from '~~/server/database/repositories/habits';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { clearUserAppDataCache, clearUserHabitsEntriesCache } from '~~/server/utils/cache';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const habitId = event.context.params?.id;
  if (!habitId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing habit id' });
  }
  await deleteHabit(userId, habitId);
  await clearUserAppDataCache(userId);
  await clearUserHabitsEntriesCache(userId);
  event.node.res.statusCode = 204;
  return null;
});
