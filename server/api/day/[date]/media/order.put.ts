import { createError } from 'h3';
import { z } from 'zod';
import { reorderMediaForDay } from '~~/server/db/repositories/media';
import { invalidateAppDataCache, invalidateJournalMetaCache } from '~~/server/db/repositories/appData';
import { invalidateHomeResurfacingCache } from '~~/server/db/repositories/home';
import { disableCache, requireUserId } from '~~/server/utils/auth';

const orderSchema = z.object({
  mediaIds: z.array(z.string().min(1)).default([])
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const date = getRouterParam(event, 'date');
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid date' });
  }

  const payload = orderSchema.parse(await readBody(event).catch(() => ({})) ?? {});
  const items = await reorderMediaForDay(userId, date, payload.mediaIds);
  invalidateAppDataCache(userId);
  invalidateJournalMetaCache(userId);
  await invalidateHomeResurfacingCache(userId);
  disableCache(event);
  return { ok: true, items };
});
