import { resetStoryForDevelopment } from '~~/server/db/repositories/storyDevelopment';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { assertDevApiRoute } from '~~/server/utils/devApi';

export default defineEventHandler(async (event) => {
  assertDevApiRoute(event);
  const userId = await requireUserId(event, { allowDemo: false });
  disableCache(event);

  await resetStoryForDevelopment(userId);
  return { ok: true };
});
