import { createError } from 'h3';
import { blob } from 'hub:blob';
import { detachMediaFromEventDraft } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const draftId = getRouterParam(event, 'draftId');
  const mediaId = getRouterParam(event, 'mediaId');
  if (!draftId || !/^[A-Za-z0-9_-]{8,96}$/.test(draftId) || !mediaId) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid draft media request' });
  }

  const { items, deleted } = await detachMediaFromEventDraft(userId, draftId, mediaId);
  if (deleted) {
    await blob.delete([deleted.originalPathname, deleted.thumbPathname]).catch(() => {});
  }
  return { items };
});
