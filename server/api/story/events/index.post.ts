import { readBody } from 'h3';
import { createEvent } from '~~/server/db/repositories/story';
import {
  captureServerAnalyticsEvent,
  countStoryEventsForUser,
  syncAnalyticsUserProperties
} from '~~/server/utils/analytics';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { storyEventCreateSchema } from '~~/lib/domain/story';
import { invalidateStoryCaches } from '~~/server/utils/storyCache';
import { armAcquisitionOffer } from '~~/server/utils/acquisitionOffer';
import { recordRetentionActivityAfterCommit } from '~~/server/db/repositories/retentionActivity';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const body = await readBody(event);
  const payload = storyEventCreateSchema.parse(body ?? {});
  const created = await createEvent(userId, payload);
  await invalidateStoryCaches(userId);

  const eventsCount = await countStoryEventsForUser(userId);
  await Promise.allSettled([
    syncAnalyticsUserProperties(userId),
    armAcquisitionOffer(event, userId),
    recordRetentionActivityAfterCommit(userId, { actionKind: 'story' }),
    ...(eventsCount === 1
      ? [captureServerAnalyticsEvent(userId, 'first_memory_saved', { source: 'story' })]
      : [])
  ]);

  event.node.res.statusCode = 201;
  return created;
});
