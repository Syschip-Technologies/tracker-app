import { startDemoSession } from '~~/server/utils/demo';

export default defineEventHandler(async (event) => {
  const session = await startDemoSession(event);
  return {
    ok: true,
    redirectTo: '/app/journal?demo=1',
    userId: session.uid,
    expiresAt: session.expiresAt
  };
});
