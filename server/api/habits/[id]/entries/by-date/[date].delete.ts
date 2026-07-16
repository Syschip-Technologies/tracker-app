import { createError } from 'h3';
import { dateKeySchema } from '~~/lib/domain/appData';
import { deleteHabitEntryForDate } from '~~/server/db/repositories/habits';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const habitId = event.context.params?.id;
  const rawDate = event.context.params?.date;
  if (!habitId || !rawDate) {
    throw createError({ statusCode: 400, statusMessage: 'Missing habit id or entry date' });
  }

  await deleteHabitEntryForDate(userId, habitId, dateKeySchema.parse(rawDate));
  event.node.res.statusCode = 204;
  return null;
});
