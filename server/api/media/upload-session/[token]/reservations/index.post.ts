import { createError } from 'h3';
import { z } from 'zod';
import { createMediaUploadReservation } from '~~/server/db/repositories/usage';
import { disableCache } from '~~/server/utils/auth';
import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

const reservationInputSchema = z.object({
  mediaId: z.string().min(1),
  expectedBytes: z.number().int().positive(),
  contentType: z.string().min(1).max(100),
  allowedPathnames: z.array(z.string().min(1)).length(1),
  batchId: z.string().min(1).max(128).nullable().optional()
}).strict();

export default defineEventHandler(async (event) => {
  disableCache(event);
  const token = getRouterParam(event, 'token');
  const session = await requireValidMediaUploadToken(token, event);
  const parsed = reservationInputSchema.safeParse(
    await readBoundedJsonBody(event, 16 * 1024, 'Reservation request is too large')
  );
  if (!parsed.success) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid reservation input', data: parsed.error.format() });
  }
  const pathname = parsed.data.allowedPathnames[0]!;
  if (!pathname.startsWith(`users/${session.userId}/media/${parsed.data.mediaId}/`)) {
    throw createError({ statusCode: 403, statusMessage: 'Invalid pathname in reservation' });
  }
  return await createMediaUploadReservation({
    userId: session.userId,
    mediaId: parsed.data.mediaId,
    expectedBytes: parsed.data.expectedBytes,
    contentType: parsed.data.contentType,
    allowedPathnames: [pathname],
    batchId: parsed.data.batchId
  });
});
