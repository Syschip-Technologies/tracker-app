import { createError, readBody } from 'h3';
import { updatePhase } from '~~/server/database/repositories/milestones';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { milestonePhaseUpdateSchema } from '~~/lib/domain/milestones';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const phaseId = event.context.params?.id;
  if (!phaseId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing phase id' });
  }

  const body = await readBody(event);
  const payload = milestonePhaseUpdateSchema.parse(body ?? {});
  return await updatePhase(userId, phaseId, payload);
});

