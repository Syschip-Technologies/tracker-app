import { createError } from 'h3';
import { z } from 'zod';
import { attachEventDraftMediaToEvent } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';

const BodySchema = z.object({
  eventId: z.string().min(1)
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const draftId = getRouterParam(event, 'draftId');
  if (!draftId || !/^[A-Za-z0-9_-]{8,96}$/.test(draftId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid draft id' });
  }

  const body = await readBody(event);
  const { eventId } = BodySchema.parse(body ?? {});
  const items = await attachEventDraftMediaToEvent(userId, draftId, eventId);
  return { items };
});
