import { bearerSessionId, requireUserId } from '~~/server/utils/auth';
import { revokeMediaAccessSession } from '~~/server/utils/mediaAccess';

// Native sign-out: media URLs signed for this session stop working (K28). A deleting account may still sign out.
export default defineEventHandler(async (event) => {
  await requireUserId(event, { allowDeleting: true });
  const sessionId = bearerSessionId(event);
  if (sessionId) await revokeMediaAccessSession(sessionId);
  return { ok: true };
});
