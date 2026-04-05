import { createError, readBody } from 'h3';
import { updatePlan } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { storyPlanUpdateSchema } from '~~/lib/domain/story';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const planId = event.context.params?.id;
  if (!planId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing plan id' });
  }

  const body = await readBody(event);
  const payload = storyPlanUpdateSchema.parse(body ?? {});
  return await updatePlan(userId, planId, payload);
});

