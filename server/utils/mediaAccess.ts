import { createError, getQuery, type H3Event } from 'h3';
import { z } from 'zod';
import { requireActiveAccountLifecycle } from '~~/server/db/repositories/accountLifecycle';
import { requireUserId } from './auth';

// Native builds run cross-origin (capacitor://localhost, https://localhost) and authenticate API calls with a
// bearer token, which <img>/<video> cannot send. They fetch a signed media access token (GET /api/media/access)
// and load media as /api/media/<id>[/thumb|/display]?access=<token>; the web keeps its session cookie.
const DOMAIN = 'all-my-days:media-access:v1:';
// Tokens are issued per fixed window, so a device's media URLs (and its HTTP cache) stay stable within a window;
// each token has between one and two windows of life left when issued.
export const MEDIA_ACCESS_WINDOW_MS = 12 * 60 * 60_000;
// v2 names the Supabase session that fetched it, so signing out revokes it (K28). v1 tokens issued before that
// stay valid until they expire (at most two windows) and cannot be revoked.
const claimsSchema = z.discriminatedUnion('v', [
  z.object({ v: z.literal(1), sub: z.string().min(1).max(128), expires: z.number().int().positive() }).strict(),
  z.object({
    v: z.literal(2), sub: z.string().min(1).max(128), sid: z.string().min(1).max(128), expires: z.number().int().positive()
  }).strict()
]);
const REVOKED_PREFIX = 'media-access-revoked';
// Nitro's auto-imported storage: the `kv` mount is the KV binding when deployed (see accountDeletionLedger.ts).
const revocations = () => useStorage('kv');

type DevelopmentSecretState = typeof globalThis & { __allMyDaysMediaAccessSecret?: string };

function mediaAccessSecret() {
  // Cloudflare bindings arrive after module initialisation, so read them per call.
  const env = (globalThis as typeof globalThis & { __env__?: Record<string, unknown> }).__env__;
  const configured = String(env?.MEDIA_ACCESS_SIGNING_SECRET ?? process.env.MEDIA_ACCESS_SIGNING_SECRET ?? '');
  if (configured || process.env.NODE_ENV !== 'development') return configured.length >= 32 ? configured : '';
  // Local native dev builds still need working media; deployed builds must supply the real secret.
  const state = globalThis as DevelopmentSecretState;
  state.__allMyDaysMediaAccessSecret ??= Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  return state.__allMyDaysMediaAccessSecret;
}

async function signingKey(secret: string, usage: 'sign' | 'verify') {
  // Nitro's Cloudflare bundle can stub Node HMAC APIs even with nodejs_compat.
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}

export async function createMediaAccessToken(userId: string, sessionId: string, now = Date.now()) {
  const secret = mediaAccessSecret();
  if (!secret) return null;
  const expires = (Math.floor(now / MEDIA_ACCESS_WINDOW_MS) + 2) * MEDIA_ACCESS_WINDOW_MS;
  const body = Buffer.from(JSON.stringify(claimsSchema.parse({ v: 2, sub: userId, sid: sessionId, expires }))).toString('base64url');
  const signature = await crypto.subtle.sign('HMAC', await signingKey(secret, 'sign'), new TextEncoder().encode(DOMAIN + body));
  return { token: `${body}.${Buffer.from(signature).toString('base64url')}`, expiresAt: expires };
}

export async function verifyMediaAccessToken(token: string, now = Date.now()) {
  const secret = mediaAccessSecret();
  if (!secret || token.length > 1024 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(token)) return null;
  try {
    const [body, signature] = token.split('.') as [string, string];
    if (!await crypto.subtle.verify('HMAC', await signingKey(secret, 'verify'),
      new Uint8Array(Buffer.from(signature, 'base64url')), new TextEncoder().encode(DOMAIN + body))) return null;
    const parsed = claimsSchema.safeParse(JSON.parse(Buffer.from(body, 'base64url').toString('utf8')));
    if (!parsed.success || parsed.data.expires <= now || parsed.data.expires > now + 2 * MEDIA_ACCESS_WINDOW_MS) return null;
    return parsed.data;
  } catch { return null; }
}

/** The user allowed to read a media endpoint (a valid ?access= token, otherwise the normal session/bearer), for a
 * token when it expires, and `load(userId)`: once a token's signature has named the user, the read runs alongside
 * the lifecycle and revocation checks (one round trip instead of two) and is returned only if both pass. */
export async function requireMediaReaderAccess<T = undefined>(
  event: H3Event,
  load: (userId: string) => Promise<T> = async () => undefined as T
): Promise<{ userId: string; tokenExpires: number | null; value: T }> {
  const access = getQuery(event).access;
  if (access === undefined) {
    const userId = await requireUserId(event);
    return { userId, tokenExpires: null, value: await load(userId) };
  }
  const claims = typeof access === 'string' ? await verifyMediaAccessToken(access) : null;
  if (!claims) throw createError({ statusCode: 401, statusMessage: 'Media access expired' });
  // A token ends with its session (sign-out) and with the account (the lifecycle row must still be active).
  // (Bytes a device already cached stay readable there until their max-age ends; see mediaCacheSeconds.)
  const [, revoked, value] = await Promise.all([
    requireActiveAccountLifecycle(claims.sub, async () => false),
    claims.v === 2 ? isMediaAccessSessionRevoked(claims.sid) : false,
    load(claims.sub)
  ]);
  if (revoked) throw createError({ statusCode: 401, statusMessage: 'Media access expired' });
  return { userId: claims.sub, tokenExpires: claims.expires, value };
}

/** Called at sign-out. Kept as long as any token of the session can still verify. */
export async function revokeMediaAccessSession(sessionId: string) {
  await revocations().setItem(`${REVOKED_PREFIX}:${sessionId}`, 1, { ttl: (2 * MEDIA_ACCESS_WINDOW_MS) / 1000 });
}

// Revocation is hardening on top of short-lived tokens: a KV outage must not blank every photo, so it fails open.
async function isMediaAccessSessionRevoked(sessionId: string) {
  return await revocations().getItem(`${REVOKED_PREFIX}:${sessionId}`).then(value => value !== null, () => {
    console.warn('[media] revocation_check_failed');
    return false;
  });
}

/** Private-cache lifetime for media bytes: a day, never beyond the access token that authorised them. Cached bytes
 * are not revoked by sign-out or deletion, so only immutable bytes use this (thumbs and displays, video ranges
 * included); downloads and notification previews stay no-store. */
export function mediaCacheSeconds(tokenExpires: number | null, now = Date.now()) {
  const seconds = Math.min(86_400, tokenExpires === null ? 86_400 : Math.floor((tokenExpires - now) / 1000));
  return seconds > 0 ? seconds : 0;
}
