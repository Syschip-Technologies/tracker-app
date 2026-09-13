import { readBody } from 'h3';
import { createPhase } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { storyPhaseCreateSchema } from '~~/lib/domain/story';
import { invalidateStoryCaches } from '~~/server/utils/storyCache';
import { armAcquisitionOffer } from '~~/server/utils/acquisitionOffer';
import { recordRetentionActivityAfterCommit } from '~~/server/db/repositories/retentionActivity';
import { recordAnalyticsStoryThreshold } from '~~/server/db/repositories/analyticsMeasurement';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const body = await readBoundedJsonBody(event, 64 * 1024, 'Story phase is too large');
  const payload = storyPhaseCreateSchema.parse(body ?? {});
  const phase = await createPhase(userId, payload);
  await invalidateStoryCaches(userId);
  await Promise.allSettled([armAcquisitionOffer(event, userId), recordRetentionActivityAfterCommit(userId, { actionKind: 'story' }), recordAnalyticsStoryThreshold(userId)]);
  event.node.res.statusCode = 201;
  return phase;
});
