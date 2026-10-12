import { createBucketItem } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { storyBucketItemCreateSchema } from '~~/lib/domain/story';
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const body = await readBoundedJsonBody(event, 64 * 1024, 'Request is too large');
  const payload = storyBucketItemCreateSchema.parse(body ?? {});
  const item = await createBucketItem(userId, payload);
  event.node.res.statusCode = 201;
  return item;
});

