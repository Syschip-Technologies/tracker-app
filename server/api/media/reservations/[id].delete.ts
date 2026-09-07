import { createError } from 'h3';
import { requireUserId, disableCache } from '~~/server/utils/auth';
import { cancelMediaUploadReservation } from '~~/server/db/repositories/usage';

export default defineEventHandler(async (event) => {
  disableCache(event);
  const userId = await requireUserId(event);
  const id = event.context.params?.id;
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing reservation ID' });
  }

  await cancelMediaUploadReservation(userId, id);
  return { ok: true };
});
