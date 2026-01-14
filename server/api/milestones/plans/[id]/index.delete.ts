import { createError } from 'h3';
import { deletePlan } from '~~/server/database/repositories/milestones';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const planId = event.context.params?.id;
  if (!planId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing plan id' });
  }

  await deletePlan(userId, planId);
  event.node.res.statusCode = 204;
  return null;
});

