import { createError } from 'h3';
import { z } from 'zod';
import { reorderMediaForEvent } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { invalidateStoryCaches } from '~~/server/utils/storyCache';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

const orderSchema = z.object({
  mediaIds: z.array(z.string().min(1)).default([])
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const eventId = event.context.params?.id;
  if (!eventId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing event id' });
  }

  // Like readBody(...).catch(), an empty or malformed body falls back to the default order; only oversize fails.
  const body = await readBoundedJsonBody(event, 16 * 1024, 'Request is too large').catch((error: { statusCode?: number }) => {
    if (error?.statusCode === 413) throw error;
    return {};
  });
  const payload = orderSchema.parse(body ?? {});
  const items = await reorderMediaForEvent(userId, eventId, payload.mediaIds);
  await invalidateStoryCaches(userId);
  disableCache(event);
  return { ok: true, items };
});
