import { readBody } from 'h3';
import { createEvent } from '~~/server/database/repositories/milestones';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { milestoneEventCreateSchema } from '~~/lib/domain/milestones';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const body = await readBody(event);
  const payload = milestoneEventCreateSchema.parse(body ?? {});
  const created = await createEvent(userId, payload);
  event.node.res.statusCode = 201;
  return created;
});

