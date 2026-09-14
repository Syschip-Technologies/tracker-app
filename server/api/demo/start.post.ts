import { startDemoSession } from '~~/server/utils/demo';
import { enforceBurstRateLimit } from '~~/server/utils/burstRateLimit';

export default defineEventHandler(async (event) => {
  await enforceBurstRateLimit(event, 'public');
  const session = await startDemoSession(event);
  return {
    ok: true,
    redirectTo: '/app/journal?demo=1',
    userId: session.uid,
    expiresAt: session.expiresAt
  };
});
