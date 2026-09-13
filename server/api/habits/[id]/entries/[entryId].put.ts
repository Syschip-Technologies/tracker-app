import { createError, readBody } from 'h3';
import { updateHabitEntry } from '~~/server/db/repositories/habits';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { habitEntryUpdateSchema } from '~~/lib/domain/habits';
import { recordRetentionActivity } from '~~/server/db/repositories/retentionActivity';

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
  if (!entry) {
    throw createError({ statusCode: 404, statusMessage: 'Entry not found' });
  }
  await Promise.allSettled([recordRetentionActivity(userId, { actionKind: 'habit' })]);
  return entry;
});
