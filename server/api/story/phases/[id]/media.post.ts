import { createError } from 'h3';
import { attachMediaToPhase } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { parseStoryMediaAttachment } from '~~/server/utils/storyMediaAttachment';
import { invalidateStoryCaches } from '~~/server/utils/storyCache';
import { recordRetentionActivityAfterCommit } from '~~/server/db/repositories/retentionActivity';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const phaseId = event.context.params?.id;
  if (!phaseId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing phase id' });
  }

  const mediaInput = await parseStoryMediaAttachment(event, userId);
  const items = await attachMediaToPhase(userId, phaseId, mediaInput);
  await invalidateStoryCaches(userId);
  await Promise.allSettled([recordRetentionActivityAfterCommit(userId, { actionKind: 'media' })]);

  event.node.res.statusCode = 201;
  return { items };
});
