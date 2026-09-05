import { createError } from 'h3';
import { z } from 'zod';
import { reorderMediaForPhase } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { invalidateStoryCaches } from '~~/server/utils/storyCache';

const orderSchema = z.object({
  mediaIds: z.array(z.string().min(1)).default([])
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const phaseId = event.context.params?.id;
  if (!phaseId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing phase id' });
  }

  const payload = orderSchema.parse(await readBody(event).catch(() => ({})) ?? {});
  const items = await reorderMediaForPhase(userId, phaseId, payload.mediaIds);
  await invalidateStoryCaches(userId);
  disableCache(event);
  return { ok: true, items };
});
