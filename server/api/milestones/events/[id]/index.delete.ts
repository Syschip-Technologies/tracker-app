import { createError } from 'h3';
import { deleteEvent } from '~~/server/database/repositories/milestones';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const eventId = event.context.params?.id;
  if (!eventId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing event id' });
  }

  await deleteEvent(userId, eventId);
  event.node.res.statusCode = 204;
  return null;
});

