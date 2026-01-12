import { createError, readBody } from 'h3';
import { updateBucketItem } from '~~/server/database/repositories/milestones';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { milestoneBucketItemUpdateSchema } from '~~/lib/domain/milestones';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const itemId = event.context.params?.id;
  if (!itemId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing bucket item id' });
  }

  const body = await readBody(event);
  const payload = milestoneBucketItemUpdateSchema.parse(body ?? {});
  return await updateBucketItem(userId, itemId, payload);
});

