import { createError } from 'h3';
import { z } from 'zod';
import { reorderMediaForEvent } from '~~/server/db/repositories/story';
import { invalidateAppDataCache } from '~~/server/db/repositories/appData';
import { disableCache, requireUserId } from '~~/server/utils/auth';

const orderSchema = z.object({
  mediaIds: z.array(z.string().min(1)).default([])
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const eventId = event.context.params?.id;
  if (!eventId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing event id' });
  }

  const payload = orderSchema.parse(await readBody(event).catch(() => ({})) ?? {});
  const items = await reorderMediaForEvent(userId, eventId, payload.mediaIds);
  invalidateAppDataCache(userId);
  disableCache(event);
  return { ok: true, items };
});
