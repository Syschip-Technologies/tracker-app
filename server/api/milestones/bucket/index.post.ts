import { readBody } from 'h3';
import { createBucketItem } from '~~/server/database/repositories/milestones';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { milestoneBucketItemCreateSchema } from '~~/lib/domain/milestones';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const body = await readBody(event);
  const payload = milestoneBucketItemCreateSchema.parse(body ?? {});
  const item = await createBucketItem(userId, payload);
  event.node.res.statusCode = 201;
  return item;
});

