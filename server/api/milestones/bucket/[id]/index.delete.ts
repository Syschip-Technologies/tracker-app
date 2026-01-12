import { createError } from 'h3';
import { deleteBucketItem } from '~~/server/database/repositories/milestones';
import { disableCache, requireUserId } from '~~/server/utils/auth';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const itemId = event.context.params?.id;
  if (!itemId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing bucket item id' });
  }

  await deleteBucketItem(userId, itemId);
  event.node.res.statusCode = 204;
  return null;
});

