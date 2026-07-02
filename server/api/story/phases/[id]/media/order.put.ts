import { createError } from 'h3';
import { z } from 'zod';
import { reorderMediaForPhase } from '~~/server/db/repositories/story';
import { invalidateAppDataCache } from '~~/server/db/repositories/appData';
import { disableCache, requireUserId } from '~~/server/utils/auth';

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
  invalidateAppDataCache(userId);
  disableCache(event);
  return { ok: true, items };
});
