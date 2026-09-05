import { createError } from 'h3';
import { z } from 'zod';
import { reorderMediaForEvent } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { invalidateStoryCaches } from '~~/server/utils/storyCache';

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
  await invalidateStoryCaches(userId);
  disableCache(event);
  return { ok: true, items };
});
