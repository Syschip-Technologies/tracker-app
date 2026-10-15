import { createError } from 'h3';
import { requireUserId } from '~~/server/utils/auth';
import { createMediaAccessToken } from '~~/server/utils/mediaAccess';

// Signed media access for native builds (see server/utils/mediaAccess.ts).
export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event);
  const access = await createMediaAccessToken(userId);
  if (!access) throw createError({ statusCode: 503, statusMessage: 'Media access is not configured' });
  return access;
});
