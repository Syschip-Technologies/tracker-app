import { createError, readBody } from 'h3';
import { updateHabit } from '~~/server/database/repositories/habits';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { habitUpdateSchema } from '~~/lib/domain/habits';
import { clearUserAppDataCache, clearUserHabitsEntriesCache } from '~~/server/utils/cache';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const habitId = event.context.params?.id;
  if (!habitId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing habit id' });
  }
  const body = await readBody(event);
  const payload = habitUpdateSchema.parse(body ?? {});
  const habit = await updateHabit(userId, habitId, payload);
  await clearUserAppDataCache(userId);
  await clearUserHabitsEntriesCache(userId);
  if (!habit) {
    throw createError({ statusCode: 404, statusMessage: 'Habit not found' });
  }
  return habit;
});
