import { upsertUserPreferences } from '~~/server/db/repositories/userPreferences';
import { requireUserId } from '~~/server/utils/auth';
import { readBoundedJsonBody, readBoundedRequestBytes } from '~~/server/utils/boundedRequestBody';

const BODY_LIMIT_BYTES = 32 * 1024;
const BODY_TOO_LARGE = 'Request is too large';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  // An empty body stays undefined, as with readBody, so the schema defaults apply.
  const hasBody = (await readBoundedRequestBytes(event, BODY_LIMIT_BYTES, BODY_TOO_LARGE)).byteLength > 0;
  const body = hasBody ? await readBoundedJsonBody(event, BODY_LIMIT_BYTES, BODY_TOO_LARGE) : undefined;
  const result = await upsertUserPreferences(userId, body);
  return result;
});
