import { createError } from 'h3';
import { deleteEvent } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { blob } from 'hub:blob';
import { invalidateStoryCaches } from '~~/server/utils/storyCache';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const eventId = event.context.params?.id;
  if (!eventId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing event id' });
  }

  const deletedMedia = await deleteEvent(userId, eventId);
  if (deletedMedia.length) {
    await blob.delete(deletedMedia.flatMap(item => [item.originalPathname, item.thumbPathname])).catch(() => {});
  }
  await invalidateStoryCaches(userId);
  event.node.res.statusCode = 204;
  return null;
});
