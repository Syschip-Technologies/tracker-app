import { getRequestHeader } from 'h3';
import { serverSupabaseUser } from '#supabase/server';
import { createClient } from '@supabase/supabase-js';

export async function getUserIdFromRequest(event: any): Promise<string | null> {
  // 1) Try Authorization: Bearer <access_token>
  const authHeader = getRequestHeader(event, 'authorization') || '';
  const m = authHeader.match(/^Bearer\s+(.+)$/i);
  if (m) {
    const token = m[1];
    const url = process.env.SUPABASE_URL || process.env.NUXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY || process.env.NUXT_PUBLIC_SUPABASE_ANON_KEY;
    if (url && key) {
      try {
        const supa = createClient(url, key, {
          auth: {
            persistSession: false,
            autoRefreshToken: false
          }
        });
        const { data, error } = await supa.auth.getUser(token);
        if (!error && data?.user?.id) return data.user.id;
      } catch {}
    }

    // No insecure fallback in production builds
  }

  // 2) Use serverSupabaseUser (secure method that verifies with auth server)
  const user = await serverSupabaseUser(event);
  if ((user as any)?.id) return (user as any).id as string;

  return null;
}
