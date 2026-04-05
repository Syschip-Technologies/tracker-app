import { listEvents, listPhases, listPlans } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { storyPayloadSchema } from '~~/lib/domain/story';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const [phases, events, plans] = await Promise.all([
    listPhases(userId),
    listEvents(userId),
    listPlans(userId)
  ]);

  return storyPayloadSchema.parse({ phases, events, plans });
});
