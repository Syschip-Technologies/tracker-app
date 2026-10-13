import { createError } from 'h3';
import { updateBucketItem } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { storyBucketItemUpdateSchema } from '~~/lib/domain/story';
import { readBoundedJsonBody, readBoundedRequestBytes } from '~~/server/utils/boundedRequestBody';

const BODY_LIMIT_BYTES = 64 * 1024;
const BODY_TOO_LARGE = 'Request is too large';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const itemId = event.context.params?.id;
  if (!itemId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing bucket item id' });
  }

  // An empty body stays undefined, as with readBody, so the schema defaults apply.
  const hasBody = (await readBoundedRequestBytes(event, BODY_LIMIT_BYTES, BODY_TOO_LARGE)).byteLength > 0;
  const body = hasBody ? await readBoundedJsonBody(event, BODY_LIMIT_BYTES, BODY_TOO_LARGE) : undefined;
  const payload = storyBucketItemUpdateSchema.parse(body ?? {});
  return await updateBucketItem(userId, itemId, payload);
});

