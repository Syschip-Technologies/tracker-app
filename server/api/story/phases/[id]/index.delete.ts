import { createError } from 'h3';
import { deletePhase } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { invalidateStoryCaches } from '~~/server/utils/storyCache';
import { removeOwnedMediaBlob } from '~~/server/utils/reservedMultipartUpload';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const phaseId = event.context.params?.id;
  if (!phaseId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing phase id' });
  }

  const deletedMedia = await deletePhase(userId, phaseId);
  if (deletedMedia.length) {
    await Promise.allSettled(deletedMedia.flatMap(item => [
      removeOwnedMediaBlob(userId, item.originalPathname),
      ...(item.displayPathname ? [removeOwnedMediaBlob(userId, item.displayPathname)] : []),
      removeOwnedMediaBlob(userId, item.thumbPathname)
    ]));
  }
  await invalidateStoryCaches(userId);
  event.node.res.statusCode = 204;
  return null;
});
