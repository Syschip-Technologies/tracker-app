import { createError } from 'h3';
import { cancelOwnedMediaReservation } from '~~/server/utils/reservedMultipartUpload';
import { disableCache } from '~~/server/utils/auth';
import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token');
  const reservationId = getRouterParam(event, 'id');
  const session = await requireValidMediaUploadToken(token, event);
  if (!reservationId) throw createError({ statusCode: 400, statusMessage: 'Missing reservation ID' });
  const result = await cancelOwnedMediaReservation(session.userId, reservationId);
  disableCache(event);
  return { ok: true, ...result };
});
