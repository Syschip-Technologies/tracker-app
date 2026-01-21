import { createError, readBody } from 'h3';
import { updateHabitEntry } from '~~/server/database/repositories/habits';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { clearUserHabitsEntriesCache } from '~~/server/utils/cache';
import { habitEntryUpdateSchema } from '~~/lib/domain/habits';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const habitId = event.context.params?.id;
  const entryId = event.context.params?.entryId;
  if (!habitId || !entryId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing habit id or entry id' });
  }
  const body = await readBody(event);
  const payload = habitEntryUpdateSchema.parse(body ?? {});
  const entry = await updateHabitEntry(userId, habitId, entryId, payload);
  await clearUserHabitsEntriesCache(userId);
  if (!entry) {
    throw createError({ statusCode: 404, statusMessage: 'Entry not found' });
  }
  return entry;
});
