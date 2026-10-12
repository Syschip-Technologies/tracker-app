import { z } from 'zod';
import { reorderHabits } from '~~/server/db/repositories/habits';
import { readBoundedJsonBody, readBoundedRequestBytes } from '~~/server/utils/boundedRequestBody';

const BODY_LIMIT_BYTES = 64 * 1024;
const BODY_TOO_LARGE = 'Request is too large';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  disableCache(event);

  // An empty body stays undefined, as with readBody, so the schema defaults apply.
  const hasBody = (await readBoundedRequestBytes(event, BODY_LIMIT_BYTES, BODY_TOO_LARGE)).byteLength > 0;
  const body = hasBody ? await readBoundedJsonBody(event, BODY_LIMIT_BYTES, BODY_TOO_LARGE) : undefined;
  const payload = z.object({
    order: z.array(z.string().min(1)).default([])
  }).parse(body ?? {});

  const finalOrder = await reorderHabits(userId, payload.order);
  return { ok: true, order: finalOrder };
});

