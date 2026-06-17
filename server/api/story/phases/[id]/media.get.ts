import { createError } from 'h3';
import { listMediaForPhase } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const phaseId = event.context.params?.id;
  if (!phaseId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing phase id' });
  }

  const items = await listMediaForPhase(userId, phaseId);
  return { items };
});
