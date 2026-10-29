import { createError } from 'h3';
import { z } from 'zod';
import { reorderMediaForEventDraft } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

const orderSchema = z.object({
  mediaIds: z.array(z.string().min(1)).default([])
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const draftId = getRouterParam(event, 'draftId');
  if (!draftId || !/^[A-Za-z0-9_-]{8,96}$/.test(draftId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid draft id' });
  }

  // Like readBody(...).catch(), an empty or malformed body falls back to the default order; only oversize fails.
  const body = await readBoundedJsonBody(event, 16 * 1024, 'Request is too large').catch((error: { statusCode?: number }) => {
    if (error?.statusCode === 413) throw error;
    return {};
  });
  const payload = orderSchema.parse(body ?? {});
  const items = await reorderMediaForEventDraft(userId, draftId, payload.mediaIds);
  disableCache(event);
  return { ok: true, items };
});
