import { readBody } from 'h3';
import { createPhase } from '~~/server/database/repositories/milestones';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { milestonePhaseCreateSchema } from '~~/lib/domain/milestones';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const body = await readBody(event);
  const payload = milestonePhaseCreateSchema.parse(body ?? {});
  const phase = await createPhase(userId, payload);
  event.node.res.statusCode = 201;
  return phase;
});

