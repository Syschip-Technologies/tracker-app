import { createError } from 'h3';
import { listHabitConfigVersions } from '~~/server/database/repositories/habits';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const habitId = event.context.params?.id;
  if (!habitId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing habit id' });
  }
  const configs = await listHabitConfigVersions(userId, habitId);
  return configs;
});
