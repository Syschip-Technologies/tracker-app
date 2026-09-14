import { createError } from 'h3';
import { attachMediaToEvent } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { parseStoryMediaAttachment } from '~~/server/utils/storyMediaAttachment';
import { invalidateStoryCaches } from '~~/server/utils/storyCache';
import { recordRetentionActivityAfterCommit } from '~~/server/db/repositories/retentionActivity';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const eventId = event.context.params?.id;
  if (!eventId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing event id' });
  }

  const mediaInput = await parseStoryMediaAttachment(event, userId);
  const items = await attachMediaToEvent(userId, eventId, mediaInput);
  await invalidateStoryCaches(userId);
  await Promise.allSettled([recordRetentionActivityAfterCommit(userId, { actionKind: 'media' })]);

  event.node.res.statusCode = 201;
  return { items };
});
