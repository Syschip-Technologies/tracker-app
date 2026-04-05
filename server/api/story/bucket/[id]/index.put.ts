import { createError, readBody } from 'h3';
import { updateBucketItem } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { storyBucketItemUpdateSchema } from '~~/lib/domain/story';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const itemId = event.context.params?.id;
  if (!itemId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing bucket item id' });
  }

  const body = await readBody(event);
  const payload = storyBucketItemUpdateSchema.parse(body ?? {});
  return await updateBucketItem(userId, itemId, payload);
});

