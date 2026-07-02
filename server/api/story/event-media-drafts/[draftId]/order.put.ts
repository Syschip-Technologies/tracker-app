import { createError } from 'h3';
import { z } from 'zod';
import { reorderMediaForEventDraft } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';

const orderSchema = z.object({
  mediaIds: z.array(z.string().min(1)).default([])
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const draftId = getRouterParam(event, 'draftId');
  if (!draftId || !/^[A-Za-z0-9_-]{8,96}$/.test(draftId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid draft id' });
  }

  const payload = orderSchema.parse(await readBody(event).catch(() => ({})) ?? {});
  const items = await reorderMediaForEventDraft(userId, draftId, payload.mediaIds);
  disableCache(event);
  return { ok: true, items };
});
