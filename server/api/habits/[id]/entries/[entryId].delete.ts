import { createError } from 'h3';
import { deleteHabitEntry } from '~~/server/database/repositories/habits';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const habitId = event.context.params?.id;
  const entryId = event.context.params?.entryId;
  if (!habitId || !entryId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing habit id or entry id' });
  }
  await deleteHabitEntry(userId, habitId, entryId);
  event.node.res.statusCode = 204;
  return null;
});
