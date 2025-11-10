import type { H3Event } from 'h3';
import { createError, setResponseHeader } from 'h3';
import { serverSupabaseUser } from '#supabase/server';

export async function requireUserId(event: H3Event) {
  const claims = await serverSupabaseUser(event);
  if (!claims) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
  }
  return (claims as any)?.sub ?? (claims as any)?.id;
}

export function disableCache(event: H3Event) {
  setResponseHeader(event, 'Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  setResponseHeader(event, 'Pragma', 'no-cache');
  setResponseHeader(event, 'Expires', '0');
}
