import { createError } from 'h3';
import { updateEvent } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { storyEventUpdateSchema } from '~~/lib/domain/story';
import { invalidateStoryCaches } from '~~/server/utils/storyCache';
import { recordRetentionActivityAfterCommit } from '~~/server/db/repositories/retentionActivity';
import { readBoundedJsonBody, readBoundedRequestBytes } from '~~/server/utils/boundedRequestBody';

const BODY_LIMIT_BYTES = 64 * 1024;
const BODY_TOO_LARGE = 'Request is too large';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const eventId = event.context.params?.id;
  if (!eventId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing event id' });
  }

  // An empty body stays undefined, as with readBody, so the schema defaults apply.
  const hasBody = (await readBoundedRequestBytes(event, BODY_LIMIT_BYTES, BODY_TOO_LARGE)).byteLength > 0;
  const body = hasBody ? await readBoundedJsonBody(event, BODY_LIMIT_BYTES, BODY_TOO_LARGE) : undefined;
  const payload = storyEventUpdateSchema.parse(body ?? {});
  const updated = await updateEvent(userId, eventId, payload);
  await invalidateStoryCaches(userId);
  if (updated.meaningfulChanged) {
    await Promise.allSettled([recordRetentionActivityAfterCommit(userId, { actionKind: 'story' })]);
  }
  return updated.value;
});
