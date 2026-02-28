import type { H3Event } from 'h3';
import { createError, deleteCookie, parseCookies, setResponseHeader } from 'h3';
import { serverSupabaseUser } from '#supabase/server';

type AuthMeta = {
  userId: string;
  source: 'supabase' | 'demo';
  isDemo: boolean;
};

const AUTH_CONTEXT_KEY = Symbol.for('tracker-app-auth');

type DemoModule = typeof import('./demo');
let demoModulePromise: Promise<DemoModule> | null = null;

async function getDemoModule(): Promise<DemoModule> {
  if (!demoModulePromise) {
    demoModulePromise = import('./demo');
  }
  return demoModulePromise;
}

export function getRequestAuth(event: H3Event): AuthMeta | null {
  return (Reflect.get(event.context, AUTH_CONTEXT_KEY) as AuthMeta | null) ?? null;
}

function setRequestAuth(event: H3Event, meta: AuthMeta) {
  Reflect.set(event.context, AUTH_CONTEXT_KEY, meta);
}

function isSupabaseSessionParseError(error: unknown): boolean {
  const message = String((error as any)?.message ?? '');
  const stack = String((error as any)?.stack ?? '');
  const haystack = `${message}\n${stack}`;
  return (
    /Unexpected token\s*</i.test(haystack) ||
    /not valid JSON/i.test(haystack)
  ) && (
    /supabase/i.test(haystack) ||
    /GoTrueClient/i.test(haystack) ||
    /auth-js/i.test(haystack)
  );
}

function clearSupabaseAuthCookies(event: H3Event) {
  const cookies = parseCookies(event);
  for (const name of Object.keys(cookies)) {
    if (name === 'sb-access-token' || name === 'sb-refresh-token' || name.startsWith('sb-')) {
      deleteCookie(event, name, { path: '/' });
    }
  }
}

export async function requireUserId(event: H3Event, options: { allowDemo?: boolean } = {}) {
  const allowDemo = options.allowDemo !== false;
  let claims: unknown = null;
  try {
    claims = await serverSupabaseUser(event);
  } catch (error) {
    if (isSupabaseSessionParseError(error)) {
      clearSupabaseAuthCookies(event);
      claims = null;
    } else {
      throw error;
    }
  }
  const supabaseUser = claims as { sub?: string; id?: string } | null;
  const userId = supabaseUser?.sub ?? supabaseUser?.id ?? null;
  if (userId) {
    setRequestAuth(event, { userId, source: 'supabase', isDemo: false });
    return userId as string;
  }

  if (allowDemo) {
    const { getDemoSession } = await getDemoModule();
    const demo = getDemoSession(event);
    if (demo) {
      if (event.node.req.method && event.node.req.method !== 'GET') {
        throw createError({ statusCode: 403, statusMessage: 'Demo mode is read-only' });
      }
      setRequestAuth(event, { userId: demo.uid, source: 'demo', isDemo: true });
      return demo.uid;
    }
  }

  throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
}

export async function isDemoRequest(event: H3Event): Promise<boolean> {
  const meta = getRequestAuth(event);
  if (meta) return meta.isDemo;
  const { getDemoSession } = await getDemoModule();
  const demo = getDemoSession(event);
  return !!demo;
}

export function disableCache(event: H3Event) {
  setResponseHeader(event, 'Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  setResponseHeader(event, 'Pragma', 'no-cache');
  setResponseHeader(event, 'Expires', '0');
}
