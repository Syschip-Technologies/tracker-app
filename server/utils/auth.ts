import type { H3Event } from 'h3';
import { createError, setResponseHeader } from 'h3';
import { serverSupabaseUser } from '#supabase/server';
import { getDemoSession } from './demo';

type AuthMeta = {
  userId: string;
  source: 'supabase' | 'demo';
  isDemo: boolean;
};

const AUTH_CONTEXT_KEY = Symbol.for('tracker-app-auth');

export function getRequestAuth(event: H3Event): AuthMeta | null {
  return (event.context as Record<string, unknown>)[AUTH_CONTEXT_KEY as any] as AuthMeta | null ?? null;
}

function setRequestAuth(event: H3Event, meta: AuthMeta) {
  (event.context as Record<string, unknown>)[AUTH_CONTEXT_KEY as any] = meta;
}

export async function requireUserId(event: H3Event, options: { allowDemo?: boolean } = {}) {
  const allowDemo = options.allowDemo !== false;
  const claims = await serverSupabaseUser(event);
  const userId = (claims as any)?.sub ?? (claims as any)?.id ?? null;
  if (userId) {
    setRequestAuth(event, { userId, source: 'supabase', isDemo: false });
    return userId as string;
  }

  if (allowDemo) {
    const demo = getDemoSession(event);
    if (demo) {
      setRequestAuth(event, { userId: demo.uid, source: 'demo', isDemo: true });
      return demo.uid;
    }
  }

  throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
}

export function isDemoRequest(event: H3Event): boolean {
  const meta = getRequestAuth(event);
  if (meta) return meta.isDemo;
  const demo = getDemoSession(event);
  return !!demo;
}

export function disableCache(event: H3Event) {
  setResponseHeader(event, 'Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  setResponseHeader(event, 'Pragma', 'no-cache');
  setResponseHeader(event, 'Expires', '0');
}
