import { createError } from 'h3';
import { updateHabitEntryWithOutcome } from '~~/server/db/repositories/habits';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { habitEntryUpdateSchema } from '~~/lib/domain/habits';
import { recordRetentionActivityAfterCommit } from '~~/server/db/repositories/retentionActivity';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const habitId = event.context.params?.id;
  const entryId = event.context.params?.entryId;
  if (!habitId || !entryId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing habit id or entry id' });
  }
  const body = await readBoundedJsonBody(event, 16 * 1024, 'Habit entry is too large');
  const payload = habitEntryUpdateSchema.parse(body ?? {});
  const entry = await updateHabitEntryWithOutcome(userId, habitId, entryId, payload);
  if (!entry.value) {
    throw createError({ statusCode: 404, statusMessage: 'Entry not found' });
  }
  if (entry.meaningfulReportChanged) {
    await Promise.allSettled([recordRetentionActivityAfterCommit(userId, { actionKind: 'habit' })]);
  }
  return entry.value;
});
