import { createError, readBody } from 'h3';
import { updatePhase } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { storyPhaseUpdateSchema } from '~~/lib/domain/story';
import { invalidateStoryCaches } from '~~/server/utils/storyCache';
import { recordRetentionActivity } from '~~/server/db/repositories/retentionActivity';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const phaseId = event.context.params?.id;
  if (!phaseId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing phase id' });
  }

  const body = await readBody(event);
  const payload = storyPhaseUpdateSchema.parse(body ?? {});
  const updated = await updatePhase(userId, phaseId, payload);
  await invalidateStoryCaches(userId);
  await Promise.allSettled([recordRetentionActivity(userId, { actionKind: 'story' })]);
  return updated;
});
