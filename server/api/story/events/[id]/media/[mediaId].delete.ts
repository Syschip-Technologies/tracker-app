import { createError } from 'h3';
import { blob } from 'hub:blob';
import { detachMediaFromEvent } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { invalidateStoryCaches } from '~~/server/utils/storyCache';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const eventId = event.context.params?.id;
  if (!eventId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing event id' });
  }

  const mediaId = event.context.params?.mediaId;
  if (!mediaId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing media id' });
  }

  const { items, deleted } = await detachMediaFromEvent(userId, eventId, mediaId);
  if (deleted) {
    await blob.delete([deleted.originalPathname, deleted.thumbPathname]).catch(() => {});
  }
  await invalidateStoryCaches(userId);

  return { items };
});
