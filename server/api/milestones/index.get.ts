import { listBucketItems, listEvents, listPhases } from '~~/server/database/repositories/milestones';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { milestonesPayloadSchema } from '~~/lib/domain/milestones';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const [phases, events, bucketItems] = await Promise.all([
    listPhases(userId),
    listEvents(userId),
    listBucketItems(userId)
  ]);

  return milestonesPayloadSchema.parse({ phases, events, bucketItems });
});
