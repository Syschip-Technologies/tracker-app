import { createError, getQuery } from 'h3';
import { z } from 'zod';
import { listHabitEntries } from '~~/server/database/repositories/habits';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { dateKeySchema } from '~~/lib/domain/appData';

const querySchema = z.object({
  from: dateKeySchema.optional(),
  to: dateKeySchema.optional()
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const habitId = event.context.params?.id;
  if (!habitId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing habit id' });
  }
  const query = querySchema.parse(getQuery(event));
  const entries = await listHabitEntries(userId, habitId, query);
  return entries;
});
