import { createError, readBody } from 'h3';
import { updateEvent } from '~~/server/database/repositories/milestones';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { milestoneEventUpdateSchema } from '~~/lib/domain/milestones';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const eventId = event.context.params?.id;
  if (!eventId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing event id' });
  }

  const body = await readBody(event);
  const payload = milestoneEventUpdateSchema.parse(body ?? {});
  return await updateEvent(userId, eventId, payload);
});

