import { createError } from 'h3';
import { listMediaForDay } from '~~/server/db/repositories/media';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const date = getRouterParam(event, 'date');
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid date' });
  }

  const items = await listMediaForDay(userId, date);
  disableCache(event);
  return { items };
});

