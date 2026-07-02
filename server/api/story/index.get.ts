import { listEvents, listPhases } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { storyPayloadSchema } from '~~/lib/domain/story';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const [phases, events] = await Promise.all([
    listPhases(userId),
    listEvents(userId)
  ]);

  return storyPayloadSchema.parse({ phases, events });
});
