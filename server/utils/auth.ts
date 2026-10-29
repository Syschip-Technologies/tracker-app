import type { H3Event } from 'h3';
import { createError, deleteCookie, getHeader, parseCookies, setResponseHeader } from 'h3';
import { serverSupabaseClient, serverSupabaseUser } from '#supabase/server';
import { requireActiveAccountLifecycle } from '~~/server/db/repositories/accountLifecycle';
import { assertTrustedMutationOrigin, configuredWebOrigin } from './mutationOrigin';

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

/** Verifies the bearer locally against Supabase's cached JWKS (asymmetric keys);
 * symmetric-key projects fall back to a provider round trip inside getClaims.
 * Local verification accepts a revoked-but-unexpired token until expiry; account
 * deletion is still enforced by the lifecycle check, and `strictSession` callers
 * always confirm the session with the provider. */
async function getValidatedBearerUserId(event: H3Event, strictSession = false): Promise<string | null> {
  const token = getBearerToken(event);
  if (!token) return null;

  const supabase = await serverSupabaseClient(event);
  if (!strictSession && typeof supabase.auth.getClaims === 'function') {
    const { data, error } = await supabase.auth.getClaims(token);
    const sub = data?.claims?.sub;
    if (error || typeof sub !== 'string' || !sub || data?.claims?.role !== 'authenticated') {
      throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
    }
    return sub;
  }
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user?.id) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
  }

  return data.user.id;
}

export async function requireUserId(event: H3Event, options: { allowDeleting?: boolean; strictSession?: boolean } = {}) {
  disableCache(event);

  // Explicit bearer authority must not be blocked by a stale ambient SSR cookie.
  // This also avoids refresh-token rotation races for client-triggered API calls.
  const bearerUserId = await getValidatedBearerUserId(event, options.strictSession);
  if (bearerUserId) {
    disableCache(event);
    if (!options.allowDeleting) {
      // A missing lifecycle row (first request, or a retired deletion tombstone)
      // must be confirmed with the provider, not inferred from a local signature.
      const lifecycle = await requireActiveAccountLifecycle(bearerUserId, async () => {
        const supabase = await serverSupabaseClient(event);
        const { data, error } = await supabase.auth.getUser(getBearerToken(event) ?? undefined);
        return !error && data.user?.id === bearerUserId;
      });
      event.context.accountContentRevision = lifecycle.contentRevision;
    }
    return bearerUserId;
  }

  const origin = getHeader(event, 'origin');
  if (origin && ['capacitor://localhost', 'https://localhost'].includes(origin)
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
    if (!options.allowDeleting) {
      const lifecycle = await requireActiveAccountLifecycle(userId, async () => {
        const supabase = await serverSupabaseClient(event);
        const { data, error } = await supabase.auth.getUser();
        return !error && data.user?.id === userId;
      });
      event.context.accountContentRevision = lifecycle.contentRevision;
    }
    return userId as string;
  }

  throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
}

/** The Supabase session behind this request's bearer token. Only call after requireUserId has verified it. */
export function bearerSessionId(event: H3Event): string | null {
  const payload = getBearerToken(event)?.split('.')[1];
  if (!payload) return null;
  try {
    const sessionId = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))?.session_id;
    return typeof sessionId === 'string' && sessionId ? sessionId : null;
  } catch {
    return null;
  }
}

/** Provider-verified, confirmed email for flows that hand the address to a payment provider. */
export async function getVerifiedAccountEmail(event: H3Event, expectedUserId: string) {
  try {
    const supabase = await serverSupabaseClient(event);
    const { data, error } = await supabase.auth.getUser(getBearerToken(event) ?? undefined);
    if (error || data.user?.id !== expectedUserId || !data.user.email || !data.user.email_confirmed_at) return null;
    return data.user.email;
  } catch {
    return null;
  }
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

export function disableCache(event: H3Event) {
  setResponseHeader(event, 'Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  setResponseHeader(event, 'Pragma', 'no-cache');
  setResponseHeader(event, 'Expires', '0');
}

/** The account content revision read by `requireUserId` in this request. Cache keys can
 * reuse it instead of re-reading the lifecycle row; it is as fresh as that read. */
export function requestContentRevision(event: H3Event): number | undefined {
  const value = event.context.accountContentRevision;
  return typeof value === 'number' ? value : undefined;
}
