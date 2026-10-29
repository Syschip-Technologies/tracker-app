import { createError } from 'h3';
import { detachMediaFromEventDraft } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { removeOwnedMediaBlob } from '~~/server/utils/reservedMultipartUpload';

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
    await Promise.allSettled([
      removeOwnedMediaBlob(userId, deleted.originalPathname),
      ...(deleted.displayPathname ? [removeOwnedMediaBlob(userId, deleted.displayPathname)] : []),
      removeOwnedMediaBlob(userId, deleted.thumbPathname)
    ]);
  }
  return { items };
});
