import { createError, readBody } from 'h3';
import { updatePlan } from '~~/server/database/repositories/milestones';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { milestonePlanUpdateSchema } from '~~/lib/domain/milestones';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const planId = event.context.params?.id;
  if (!planId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing plan id' });
  }

  const body = await readBody(event);
  const payload = milestonePlanUpdateSchema.parse(body ?? {});
  return await updatePlan(userId, planId, payload);
});

