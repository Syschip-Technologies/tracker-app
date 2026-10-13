import { createError } from 'h3';
import { createHabitConfigVersion } from '~~/server/db/repositories/habits';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { habitConfigInputSchema } from '~~/lib/domain/habits';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  const habitId = event.context.params?.id;
  if (!habitId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing habit id' });
  }
  const body = await readBoundedJsonBody(event, 16 * 1024, 'Request is too large');
  const payload = habitConfigInputSchema.parse(body ?? {});
  const config = await createHabitConfigVersion(userId, habitId, payload);
  return config;
});
