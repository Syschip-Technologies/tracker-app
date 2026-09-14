import { createError } from 'h3';
import { z } from 'zod';
import { requireUserId, disableCache } from '~~/server/utils/auth';
import { createMediaUploadReservation } from '~~/server/db/repositories/usage';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';

const reservationInputSchema = z.object({
  mediaId: z.string().min(1),
  expectedBytes: z.number().int().positive(),
  contentType: z.string().min(1).max(100),
  allowedPathnames: z.array(z.string().min(1)).length(1),
  batchId: z.string().max(128).nullable().optional()
}).strict();

export default defineEventHandler(async (event) => {
  disableCache(event);
  const userId = await requireUserId(event);
  await enforceBurstRateLimit(event, 'upload', userId);

  const rawBody = await readBoundedJsonBody(event, 16 * 1024, 'Reservation request is too large');
  const parsed = reservationInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid reservation input', data: parsed.error.format() });
  }

  // Ensure all allowedPathnames belong to this user
  const allowedPrefix = `users/${userId}/media/`;
  for (const p of parsed.data.allowedPathnames) {
    if (!p.startsWith(allowedPrefix) || p.includes('..')) {
      throw createError({ statusCode: 403, statusMessage: 'Invalid pathname in reservation' });
    }
  }

  return await createMediaUploadReservation({
    userId,
    mediaId: parsed.data.mediaId,
    expectedBytes: parsed.data.expectedBytes,
    contentType: parsed.data.contentType,
    allowedPathnames: parsed.data.allowedPathnames,
    batchId: parsed.data.batchId
  });
});
