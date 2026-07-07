import { serverSupabaseUser } from '#supabase/server';
import { getDemoSession } from '~~/server/utils/demo';
import { assertDevApiRoute } from '~~/server/utils/devApi';

export default defineEventHandler(async (event) => {
  assertDevApiRoute(event);

  const claims = await serverSupabaseUser(event);
  const id = (claims as any)?.sub || (claims as any)?.id || null;
  if (id) {
    const email = (claims as any)?.email || null;
    const provider = (claims as any)?.app_metadata?.provider || null;
    return { ok: true, user: { id, email, provider } };
  }

  const demo = getDemoSession(event);
  if (demo) {
    return { ok: true, user: { id: demo.uid, email: null, provider: 'demo' } };
  }

  return { ok: true, user: null };
});
