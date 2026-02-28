import { createError } from 'h3';
import { listMediaForMilestoneEvent } from '~~/server/db/repositories/milestoneEventMedia';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const eventId = getRouterParam(event, 'id');
  if (!eventId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing event id' });
  }

  const items = await listMediaForMilestoneEvent(userId, eventId);
  disableCache(event);
  return { items };
});
