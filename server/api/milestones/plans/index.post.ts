import { readBody } from 'h3';
import { createPlan } from '~~/server/database/repositories/milestones';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { milestonePlanCreateSchema } from '~~/lib/domain/milestones';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const body = await readBody(event);
  const payload = milestonePlanCreateSchema.parse(body ?? {});
  const plan = await createPlan(userId, payload);
  event.node.res.statusCode = 201;
  return plan;
});

