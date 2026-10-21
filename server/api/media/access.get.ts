import { createError } from 'h3';
import { bearerSessionId, requireUserId } from '~~/server/utils/auth';
import { createMediaAccessToken } from '~~/server/utils/mediaAccess';

// Signed media access for native builds (see server/utils/mediaAccess.ts). Native calls carry a bearer token,
// whose session the media token is bound to so sign-out can revoke it.
export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const sessionId = bearerSessionId(event);
  if (!sessionId) throw createError({ statusCode: 401, statusMessage: 'Bearer authorization required' });
  const access = await createMediaAccessToken(userId, sessionId);
  if (!access) throw createError({ statusCode: 503, statusMessage: 'Media access is not configured' });
  return access;
});
