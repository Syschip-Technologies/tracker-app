import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createError, getHeader, parseCookies, type H3Event } from 'h3';
import { serverSupabaseClient } from '#supabase/server';
import { useRuntimeConfig } from '#imports';
import { assertAccountArchiveDeletionCapabilities } from './accountArchiveStorage';
import { assertRevenueCatDeletionConfigured } from './revenueCat';
import { appleSignInConfig } from './appleSignIn';
import { listAppleCredentials } from '../db/repositories/appleSignIn';

type VerifiedIdentity = { id: string; email: string };
let testClientFactory: ((kind: 'anonymous' | 'admin') => SupabaseClient) | null = null;
const PROVIDER_TIMEOUT_MS = 15_000;

function config() {
  const runtime = useRuntimeConfig();
  const account = runtime.accountData as {
    operationsSecret?: string;
    deletionHmacSecret?: string;
    supabaseServiceRoleKey?: string;
  } | undefined;
  // The publishable key is build-supplied (never a Wrangler var), so on Workers it exists only in public config.
  const publicSupabase = runtime.public?.supabase as { url?: string; key?: string } | undefined;
  const url = String(process.env.SUPABASE_URL || publicSupabase?.url || '').trim();
  const anonKey = String(process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_KEY || publicSupabase?.key || '').trim();
  const serviceKey = String(account?.supabaseServiceRoleKey || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const operationsSecret = String(account?.operationsSecret || process.env.ACCOUNT_DATA_OPERATIONS_SECRET || '').trim();
  const deletionHmacSecret = String(account?.deletionHmacSecret || process.env.ACCOUNT_DELETION_HMAC_SECRET || '').trim();
  return { url, anonKey, serviceKey, operationsSecret, deletionHmacSecret };
}

function isolatedClient(kind: 'anonymous' | 'admin') {
  if (testClientFactory) return testClientFactory(kind);
  const values = config();
  const key = kind === 'admin' ? values.serviceKey : values.anonKey;
  if (!values.url || !key) throw createError({ statusCode: 503, statusMessage: 'Account deletion verification is not configured' });
  return createClient(values.url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: (input, init) => fetch(input, {
        ...init,
        signal: init?.signal
          ? AbortSignal.any([init.signal, AbortSignal.timeout(PROVIDER_TIMEOUT_MS)])
          : AbortSignal.timeout(PROVIDER_TIMEOUT_MS)
      })
    }
  });
}

function hmac(purpose: string, value: string) {
  const secret = config().deletionHmacSecret;
  if (!secret) throw createError({ statusCode: 503, statusMessage: 'Account deletion is not configured' });
  return crypto.createHmac('sha256', secret).update(purpose).update('\0').update(value).digest('hex');
}

function jwtSessionId(token: string) {
  try {
    const payload = token.split('.')[1];
    if (!payload) return null;
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { session_id?: unknown };
    return typeof decoded.session_id === 'string' && decoded.session_id.length >= 16
      ? decoded.session_id
      : null;
  } catch {
    return null;
  }
}

export async function accountDeletionSessionDigest(event: H3Event) {
  const authorization = String(getHeader(event, 'authorization') || '').trim();
  const cookies = parseCookies(event);
  const credential = authorization || Object.keys(cookies).sort()
    .filter(name => name.startsWith('sb-'))
    .map(name => `${name}=${cookies[name]}`).join(';');
  if (!credential) throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
  const bearer = /^Bearer\s+(.+)$/i.exec(authorization)?.[1]?.trim() || null;
  let sessionId = bearer ? jwtSessionId(bearer) : null;
  if (!sessionId) {
    const client = await serverSupabaseClient(event);
    const { data } = await client.auth.getSession().catch(() => ({ data: { session: null } } as any));
    sessionId = jwtSessionId(data.session?.access_token || '');
  }
  // `session_id` is stable across access-token refreshes but differs between
  // devices/login sessions. The credential fallback supports older tokens that
  // predate that claim without weakening the current-session binding.
  return hmac('account-deletion-session', sessionId || credential);
}

export const accountDeletionEmailDigest = (email: string) => hmac('account-deletion-email', email.trim().toLowerCase());
export const accountDeletionProofDigest = (proof: string) => hmac('account-deletion-proof', proof);

export async function verifiedAccountIdentity(event: H3Event, expectedUserId: string): Promise<VerifiedIdentity> {
  const client = await serverSupabaseClient(event);
  const bearer = /^Bearer\s+(.+)$/i.exec(String(getHeader(event, 'authorization') || '').trim())?.[1];
  const { data, error } = await client.auth.getUser(bearer);
  const user = data.user;
  if (error || !user || user.id !== expectedUserId || !user.email || !user.email_confirmed_at) {
    throw createError({ statusCode: 403, statusMessage: 'A verified email is required' });
  }
  return { id: user.id, email: user.email };
}

const REAUTH_WINDOW_SECONDS = 10 * 60;

/**
 * True when the verified access token of this request came from an OAuth or Apple ID-token sign-in
 * within the last ten minutes. This is recent authentication, not a deletion-specific intent; the
 * final DELETE confirmation remains required.
 */
export async function hasRecentOAuthSignIn(event: H3Event, expectedUserId: string, now = Date.now()) {
  const client = await serverSupabaseClient(event);
  const bearer = /^Bearer\s+(.+)$/i.exec(String(getHeader(event, 'authorization') || '').trim())?.[1]?.trim();
  const token = bearer || (await client.auth.getSession().catch(() => ({ data: { session: null } } as any))).data.session?.access_token;
  if (!token) return false;
  const { data, error } = await client.auth.getUser(token);
  if (error || data.user?.id !== expectedUserId) return false;
  let amr: Array<{ method?: unknown; timestamp?: unknown }> = [];
  try {
    amr = JSON.parse(Buffer.from(token.split('.')[1] || '', 'base64url').toString('utf8')).amr ?? [];
  } catch {
    return false;
  }
  const nowSeconds = Math.floor(now / 1000);
  return Array.isArray(amr) && amr.some(entry => entry?.method === 'oauth' && typeof entry.timestamp === 'number'
    && entry.timestamp >= nowSeconds - REAUTH_WINDOW_SECONDS && entry.timestamp <= nowSeconds + 60);
}

export async function sendAccountDeletionOtp(email: string) {
  const { error } = await isolatedClient('anonymous').auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false }
  });
  if (error) throw createError({ statusCode: 503, statusMessage: 'Verification email could not be sent' });
}

export async function verifyAccountDeletionOtp(email: string, token: string, expectedUserId: string) {
  const client = isolatedClient('anonymous');
  const { data, error } = await client.auth.verifyOtp({ email, token, type: 'email' });
  if (error || data.user?.id !== expectedUserId
    || data.user.email?.trim().toLowerCase() !== email.trim().toLowerCase()
    || !data.session?.access_token) return false;
  const admin = isolatedClient('admin');
  await admin.auth.admin.signOut(data.session.access_token, 'local').catch(() => undefined);
  return true;
}

export function createAccountDeletionProof() {
  return crypto.randomBytes(32).toString('base64url');
}

export function getAccountDeletionAdminClient() {
  return isolatedClient('admin');
}

export function assertAccountDeletionCapabilities() {
  const values = config();
  if (!values.url || !values.anonKey || !values.serviceKey || values.deletionHmacSecret.length < 32) {
    throw createError({ statusCode: 503, statusMessage: 'Account deletion is not configured' });
  }
  assertAccountArchiveDeletionCapabilities();
  // A provider outage is recoverable after acceptance, but missing credentials
  // are a deployment error and must not create deletion work that can never run.
  assertRevenueCatDeletionConfigured();
}

/** Stored Apple tokens can only be revoked with the Apple key, whatever the button's visibility flag. */
export async function assertAppleRevocationReady(userId: string) {
  if (appleSignInConfig() || !(await listAppleCredentials(userId)).length) return;
  throw createError({ statusCode: 503, statusMessage: 'Account deletion is not configured' });
}

export function requireAccountDataOperator(event: H3Event) {
  const expected = config().operationsSecret;
  if (expected.length < 32) {
    throw createError({ statusCode: 503, statusMessage: 'Account-data operations are not configured' });
  }
  const presented = String(getHeader(event, 'authorization') || '').replace(/^Bearer\s+/i, '');
  const expectedBytes = Buffer.from(expected);
  const presentedBytes = Buffer.from(presented);
  if (expectedBytes.length !== presentedBytes.length || !crypto.timingSafeEqual(expectedBytes, presentedBytes)) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized' });
  }
}

export function setAccountDeletionClientFactoryForTesting(factory: typeof testClientFactory) {
  if (process.env.NODE_ENV !== 'test') throw new Error('Test deletion client injection is disabled outside tests');
  testClientFactory = factory;
}
