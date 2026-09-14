import { createError } from 'h3';
import { z } from 'zod';
import { attachEventDraftMediaToEvent, attachEventDraftMediaToPhase } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { invalidateStoryCaches } from '~~/server/utils/storyCache';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';

const BodySchema = z.object({
  eventId: z.string().min(1).optional(),
  phaseId: z.string().min(1).optional()
}).strict().refine((value) => !!value.eventId !== !!value.phaseId, {
  message: 'Provide exactly one target id'
});

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);
  await enforceBurstRateLimit(event, 'upload', userId);

  const draftId = getRouterParam(event, 'draftId');
  if (!draftId || !/^[A-Za-z0-9_-]{8,96}$/.test(draftId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid draft id' });
  }

  const body = await readBoundedJsonBody(event, 8 * 1024, 'Draft attachment request is too large');
  const { eventId, phaseId } = BodySchema.parse(body ?? {});
  const items = eventId
    ? await attachEventDraftMediaToEvent(userId, draftId, eventId)
    : await attachEventDraftMediaToPhase(userId, draftId, phaseId!);
  await invalidateStoryCaches(userId);
  return { items };
});
