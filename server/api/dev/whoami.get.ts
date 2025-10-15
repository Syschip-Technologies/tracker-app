import { serverSupabaseUser } from '#supabase/server';

export default defineEventHandler(async (event) => {
  const claims = await serverSupabaseUser(event);
  const id = (claims as any)?.sub || (claims as any)?.id || null;
  const email = (claims as any)?.email || null;
  const provider = (claims as any)?.app_metadata?.provider || null;
  return { ok: true, user: id ? { id, email, provider } : null };
});
