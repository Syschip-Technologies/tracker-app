import { createError } from 'h3';
import { updatePlan } from '~~/server/db/repositories/story';
import { disableCache, requireUserId } from '~~/server/utils/auth';
import { storyPlanUpdateSchema } from '~~/lib/domain/story';
import { readBoundedJsonBody, readBoundedRequestBytes } from '~~/server/utils/boundedRequestBody';

const BODY_LIMIT_BYTES = 64 * 1024;
const BODY_TOO_LARGE = 'Request is too large';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  const planId = event.context.params?.id;
  if (!planId) {
    throw createError({ statusCode: 400, statusMessage: 'Missing plan id' });
  }

  // An empty body stays undefined, as with readBody, so the schema defaults apply.
  const hasBody = (await readBoundedRequestBytes(event, BODY_LIMIT_BYTES, BODY_TOO_LARGE)).byteLength > 0;
  const body = hasBody ? await readBoundedJsonBody(event, BODY_LIMIT_BYTES, BODY_TOO_LARGE) : undefined;
  const payload = storyPlanUpdateSchema.parse(body ?? {});
  return await updatePlan(userId, planId, payload);
});

