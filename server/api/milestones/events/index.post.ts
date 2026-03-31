import { readBody } from 'h3';
import { createEvent } from '~~/server/db/repositories/milestones';
import {
  captureServerAnalyticsEvent,
  countMilestoneEventsForUser,
  syncAnalyticsUserProperties
} from '~~/server/utils/analytics';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { milestoneEventCreateSchema } from '~~/lib/domain/milestones';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const body = await readBody(event);
  const payload = milestoneEventCreateSchema.parse(body ?? {});
  const created = await createEvent(userId, payload);

  const eventsCount = await countMilestoneEventsForUser(userId);
  await Promise.allSettled([
    syncAnalyticsUserProperties(userId),
    ...(eventsCount === 1
      ? [captureServerAnalyticsEvent(userId, 'first_memory_saved', { source: 'milestones' })]
      : [])
  ]);

  event.node.res.statusCode = 201;
  return created;
});
