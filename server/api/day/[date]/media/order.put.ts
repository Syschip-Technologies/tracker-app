import { createError } from 'h3';
import { z } from 'zod';
import { reorderMediaForDay } from '~~/server/db/repositories/media';
import { invalidateAppDataCache, invalidateJournalMetaCache } from '~~/server/db/repositories/appData';
import { invalidateHomeResurfacingCache } from '~~/server/db/repositories/home';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

const orderSchema = z.object({
  mediaIds: z.array(z.string().min(1)).default([])
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const date = getRouterParam(event, 'date');
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid date' });
  }

  // Like readBody(...).catch(), an empty or malformed body falls back to the default order; only oversize fails.
  const body = await readBoundedJsonBody(event, 16 * 1024, 'Request is too large').catch((error: { statusCode?: number }) => {
    if (error?.statusCode === 413) throw error;
    return {};
  });
  const payload = orderSchema.parse(body ?? {});
  const items = await reorderMediaForDay(userId, date, payload.mediaIds);
  invalidateAppDataCache(userId);
  invalidateJournalMetaCache(userId);
  await invalidateHomeResurfacingCache(userId);
  disableCache(event);
  return { ok: true, items };
});
