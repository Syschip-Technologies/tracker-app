import { readBody } from 'h3';
import { createPhase } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { storyPhaseCreateSchema } from '~~/lib/domain/story';
import { invalidateStoryCaches } from '~~/server/utils/storyCache';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const body = await readBody(event);
  const payload = storyPhaseCreateSchema.parse(body ?? {});
  const phase = await createPhase(userId, payload);
  await invalidateStoryCaches(userId);
  event.node.res.statusCode = 201;
  return phase;
});
