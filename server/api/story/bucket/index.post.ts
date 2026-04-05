import { readBody } from 'h3';
import { createBucketItem } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { storyBucketItemCreateSchema } from '~~/lib/domain/story';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const body = await readBody(event);
  const payload = storyBucketItemCreateSchema.parse(body ?? {});
  const item = await createBucketItem(userId, payload);
  event.node.res.statusCode = 201;
  return item;
});

