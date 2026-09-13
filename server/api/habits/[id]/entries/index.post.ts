import { createError } from 'h3';
import { createHabitEntryWithOutcome } from '~~/server/db/repositories/habits';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { habitEntryInputSchema } from '~~/lib/domain/habits';
import { armAcquisitionOffer } from '~~/server/utils/acquisitionOffer';
import { recordRetentionActivityAfterCommit } from '~~/server/db/repositories/retentionActivity';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const habitId = event.context.params?.id;
  if (!habitId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing habit id' });
  }
  const body = await readBoundedJsonBody(event, 16 * 1024, 'Habit entry is too large');
  const payload = habitEntryInputSchema.parse(body ?? {});
  const entry = await createHabitEntryWithOutcome(userId, habitId, payload);
  if (entry.meaningfulReportChanged) {
    await Promise.allSettled([armAcquisitionOffer(event, userId), recordRetentionActivityAfterCommit(userId, { actionKind: 'habit' })]);
  }
  event.node.res.statusCode = 201;
  return entry.value;
});
