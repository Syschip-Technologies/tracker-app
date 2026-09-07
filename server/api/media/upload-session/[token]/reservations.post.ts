import { createError, readBody } from 'h3';
import { z } from 'zod';
import { requireValidMediaUploadToken } from '~~/server/utils/mediaUploadSession';
import { createMediaUploadReservation } from '~~/server/db/repositories/usage';
import { disableCache } from '~~/server/utils/auth';

const BodySchema = z.object({
  mediaId: z.string().min(1),
  expectedBytes: z.number().int().nonnegative(),
  allowedPathnames: z.array(z.string().min(1)).min(1),
  batchId: z.string().nullable().optional(),
  leaseDurationMs: z.number().int().positive().optional()
});

export default defineEventHandler(async (event) => {
  const token = getRouterParam(event, 'token');
  const session = await requireValidMediaUploadToken(token);

  const body = await readBody(event);
  const parsed = BodySchema.parse(body ?? {});

  const allowedPrefix = `users/${session.userId}/media/`;
  for (const pathname of parsed.allowedPathnames) {
    if (!pathname.startsWith(allowedPrefix) || pathname.includes('..')) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid allowed pathname' });
    }
  }

  const reservation = await createMediaUploadReservation({
    userId: session.userId,
    mediaId: parsed.mediaId,
    expectedBytes: parsed.expectedBytes,
    allowedPathnames: parsed.allowedPathnames,
    batchId: parsed.batchId,
    leaseDurationMs: parsed.leaseDurationMs
  });

  disableCache(event);
  event.node.res.statusCode = 201;
  return reservation;
});
