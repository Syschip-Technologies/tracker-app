import type { H3Event } from 'h3';
import { createError, deleteCookie, getHeader, parseCookies, setResponseHeader } from 'h3';
import { serverSupabaseClient, serverSupabaseUser } from '#supabase/server';
import { requireActiveAccountLifecycle } from '~~/server/db/repositories/accountLifecycle';
import { assertTrustedMutationOrigin, configuredWebOrigin } from './mutationOrigin';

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

function isInvalidSupabaseSessionError(error: unknown): boolean {
  const code = String((error as any)?.code ?? '');
  const message = String((error as any)?.statusMessage ?? (error as any)?.message ?? '');
  return (
    /refresh_token_(?:already_used|not_found)/i.test(code) ||
    /invalid refresh token|refresh token.*(?:already used|not found)|auth session missing/i.test(message)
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

function getBearerToken(event: H3Event): string | null {
  const authorization = getHeader(event, 'authorization');
  if (authorization === undefined) return null;

  const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
  const token = match?.[1]?.trim() ?? '';
  if (!token || /\s/.test(token) || token.length > 8192) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
  }
  return token;
}

async function getValidatedBearerUserId(event: H3Event): Promise<string | null> {
  const token = getBearerToken(event);
  if (!token) return null;

  const supabase = await serverSupabaseClient(event);
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
  }

  return data.user.id;
}

export async function requireUserId(event: H3Event, options: { allowDemo?: boolean; allowDeleting?: boolean } = {}) {
  const allowDemo = options.allowDemo !== false;
  disableCache(event);

  // Explicit bearer authority must not be blocked by a stale ambient SSR cookie.
  // This also avoids refresh-token rotation races for client-triggered API calls.
  const bearerUserId = await getValidatedBearerUserId(event);
  if (bearerUserId) {
    disableCache(event);
    setRequestAuth(event, { userId: bearerUserId, source: 'supabase', isDemo: false });
    if (!options.allowDeleting) {
      await requireActiveAccountLifecycle(bearerUserId, async () => true);
    }
    return bearerUserId;
  }

  const origin = getHeader(event, 'origin');
  if (origin && ['capacitor://localhost', 'http://localhost', 'https://localhost'].includes(origin)
    && origin !== configuredWebOrigin(event)) {
    throw createError({ statusCode: 401, statusMessage: 'Bearer authorization required' });
  }
  assertTrustedMutationOrigin(event);
  disableCache(event);

  let claims: unknown = null;
  try {
    claims = await serverSupabaseUser(event);
  } catch (error) {
    if (isSupabaseSessionParseError(error) || isInvalidSupabaseSessionError(error)) {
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
    if (!options.allowDeleting) {
      await requireActiveAccountLifecycle(userId, async () => {
        const supabase = await serverSupabaseClient(event);
        const { data, error } = await supabase.auth.getUser();
        return !error && data.user?.id === userId;
      });
    }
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

/** Provider-verified account creation time for acquisition eligibility. Failure is
 * intentionally represented as null so unknown-age accounts never receive it. */
export async function getVerifiedAccountCreatedAt(event: H3Event, expectedUserId: string) {
  try {
    const supabase = await serverSupabaseClient(event);
    const token = getBearerToken(event) ?? undefined;
    const { data, error } = await supabase.auth.getUser(token);
    if (error || data.user?.id !== expectedUserId || !data.user.created_at) return null;
    const timestamp = Date.parse(data.user.created_at);
    return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
  } catch {
    return null;
  }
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
