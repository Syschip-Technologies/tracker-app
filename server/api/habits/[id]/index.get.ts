import { createError } from 'h3';
import { getHabit } from '~~/server/database/repositories/habits';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const habitId = event.context.params?.id;
  if (!habitId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing habit id' });
  }
  const habit = await getHabit(userId, habitId);
  if (!habit) {
    throw createError({ statusCode: 404, statusMessage: 'Habit not found' });
  }
  return habit;
});
