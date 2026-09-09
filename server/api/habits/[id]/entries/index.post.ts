import { createError, readBody } from 'h3';
import { createHabitEntry } from '~~/server/db/repositories/habits';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { habitEntryInputSchema } from '~~/lib/domain/habits';
import { armAcquisitionOffer } from '~~/server/utils/acquisitionOffer';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const habitId = event.context.params?.id;
  if (!habitId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing habit id' });
  }
  const body = await readBody(event);
  const payload = habitEntryInputSchema.parse(body ?? {});
  const entry = await createHabitEntry(userId, habitId, payload);
  await Promise.allSettled([armAcquisitionOffer(event, userId)]);
  event.node.res.statusCode = 201;
  return entry;
});
