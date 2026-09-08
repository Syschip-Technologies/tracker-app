import { createError } from 'h3';
import { requireUserId, disableCache } from '~~/server/utils/auth';
import { cancelOwnedMediaReservation } from '~~/server/utils/reservedMultipartUpload';

export default defineEventHandler(async (event) => {
  disableCache(event);
  const userId = await requireUserId(event);
  const id = event.context.params?.id;
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Missing reservation ID' });
  }

  return { ok: true, ...await cancelOwnedMediaReservation(userId, id) };
});
