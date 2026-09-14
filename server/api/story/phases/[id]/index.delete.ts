import { createError } from 'h3';
import { deletePhase } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { blob } from 'hub:blob';
import { invalidateStoryCaches } from '~~/server/utils/storyCache';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const phaseId = event.context.params?.id;
  if (!phaseId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing phase id' });
  }

  const deletedMedia = await deletePhase(userId, phaseId);
  if (deletedMedia.length) {
    await blob.delete(deletedMedia.flatMap(item => [item.originalPathname, item.thumbPathname])).catch(() => {});
  }
  await invalidateStoryCaches(userId);
  event.node.res.statusCode = 204;
  return null;
});
