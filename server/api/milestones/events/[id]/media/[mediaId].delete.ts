import { createError } from 'h3';
import { blob } from 'hub:blob';
import { detachMediaFromMilestoneEvent } from '~~/server/db/repositories/milestoneEventMedia';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const eventId = getRouterParam(event, 'id');
  const mediaId = getRouterParam(event, 'mediaId');
  if (!eventId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing event id' });
  }
  if (!mediaId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing media id' });
  }

  const { deleted } = await detachMediaFromMilestoneEvent(userId, eventId, mediaId);
  if (deleted) {
    await blob.delete([deleted.originalPathname, deleted.thumbPathname]).catch(() => {});
  }

  disableCache(event);
  return { ok: true };
});
