/**
 * Sign in with Apple server calls: token exchange (to keep a revocable refresh token) and revocation.
 *
 * Invariants:
 * - Supabase owns sign-in; this module only keeps what Apple requires us to revoke on account deletion.
 * - A stored refresh token always belongs to the signed-in user's Apple identity (`sub` from Apple's
 *   own token response must equal the Supabase Apple identity) and to the client ID that issued it.
 * - Stored refresh tokens are AES-GCM sealed with a dedicated key (`v1.` prefix versions the format).
 * - Only an HTTP 200 from Apple's revoke endpoint counts as revoked; `invalid_grant` can also mean a
 *   wrong client, so the credential is kept and the deletion job retries or escalates.
 */
import { useRuntimeConfig } from '#imports';
import { createAppleClientSecret, type AppleSigningKey } from '~~/lib/auth/appleClientSecret';

const APPLE_TOKEN_URL = 'https://appleid.apple.com/auth/token';
const APPLE_REVOKE_URL = 'https://appleid.apple.com/auth/revoke';
const PROVIDER_TIMEOUT_MS = 15_000;
type FetchLike = typeof fetch;
let fetchImpl: FetchLike = (input, init) => fetch(input, init);

export type AppleSignInConfig = AppleSigningKey & { bundleId: string; servicesId: string; encryptionKey: string };

// Worker secrets arrive at runtime through process.env (as for FCM); build-time config is the fallback.
const ENV_NAMES: Record<keyof AppleSignInConfig, string> = {
  teamId: 'APPLE_TEAM_ID', keyId: 'APPLE_SIGN_IN_KEY_ID', privateKey: 'APPLE_SIGN_IN_PRIVATE_KEY',
  bundleId: 'APPLE_BUNDLE_ID', servicesId: 'APPLE_SERVICES_ID', encryptionKey: 'APPLE_CREDENTIAL_ENCRYPTION_KEY'
};

export function appleSignInConfig(): AppleSignInConfig | null {
  const runtime = useRuntimeConfig().appleSignIn as Partial<AppleSignInConfig> | undefined;
  const value = (key: keyof AppleSignInConfig) => String(process.env[ENV_NAMES[key]] || runtime?.[key] || '').trim();
  const config = {
    teamId: value('teamId'), keyId: value('keyId'), privateKey: value('privateKey'),
    bundleId: value('bundleId'), servicesId: value('servicesId'), encryptionKey: value('encryptionKey')
  };
  return Object.values(config).every(Boolean) && keyBytes(config.encryptionKey).length === 32 ? config : null;
}

function keyBytes(base64: string) {
  try { return Uint8Array.from(atob(base64), char => char.charCodeAt(0)); } catch { return new Uint8Array(); }
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

async function tokenKey(config: AppleSignInConfig) {
  return await crypto.subtle.importKey('raw', keyBytes(config.encryptionKey), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function sealAppleToken(config: AppleSignInConfig, token: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await tokenKey(config), new TextEncoder().encode(token));
  return `v1.${toBase64(iv)}.${toBase64(new Uint8Array(sealed))}`;
}

export async function openAppleToken(config: AppleSignInConfig, sealed: string) {
  const [version, iv, data] = sealed.split('.');
  if (version !== 'v1' || !iv || !data) throw new AppleRequestError('credential_unreadable', false);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: keyBytes(iv) }, await tokenKey(config), keyBytes(data));
  return new TextDecoder().decode(plain);
}

/** Native (iOS) authorization codes belong to the bundle ID; web/Android OAuth tokens to the Services ID. */
export function appleClientId(config: AppleSignInConfig, source: 'native' | 'web') {
  return source === 'native' ? config.bundleId : config.servicesId;
}

async function postForm(url: string, body: Record<string, string>) {
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams(body).toString(),
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS)
  });
  const text = await response.text();
  let payload: Record<string, unknown> = {};
  try { payload = text ? JSON.parse(text) : {}; } catch { /* Apple errors are JSON; anything else is opaque. */ }
  return { status: response.status, payload };
}

function idTokenClaims(token: unknown) {
  try {
    const part = String(token).split('.')[1] || '';
    return JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as { sub?: string; aud?: string | string[]; iss?: string };
  } catch {
    return null;
  }
}

export class AppleRequestError extends Error {
  constructor(readonly code: string, readonly retryable: boolean) {
    super(`apple_${code}`);
  }
}

/**
 * Validates a credential with Apple and returns the refresh token to keep. The id_token is taken from
 * Apple's own TLS response to our authenticated request, so its claims need no separate signature check.
 */
export async function exchangeAppleCredential(
  config: AppleSignInConfig,
  input: { clientId: string; grant: 'authorization_code' | 'refresh_token'; value: string }
) {
  const { secret } = await createAppleClientSecret(config, input.clientId);
  const { status, payload } = await postForm(APPLE_TOKEN_URL, {
    client_id: input.clientId,
    client_secret: secret,
    grant_type: input.grant,
    [input.grant === 'authorization_code' ? 'code' : 'refresh_token']: input.value
  });
  if (status >= 500) throw new AppleRequestError('unavailable', true);
  if (status !== 200) throw new AppleRequestError(String(payload.error || 'rejected'), false);
  const claims = idTokenClaims(payload.id_token);
  const audience = Array.isArray(claims?.aud) ? claims.aud : [claims?.aud];
  if (!claims?.sub || claims.iss !== 'https://appleid.apple.com' || !audience.includes(input.clientId)) {
    throw new AppleRequestError('invalid_id_token', false);
  }
  // The refresh-token grant does not rotate the token; keep the one that was validated.
  const refreshToken = input.grant === 'authorization_code' ? String(payload.refresh_token || '') : input.value;
  if (!refreshToken) throw new AppleRequestError('missing_refresh_token', false);
  return { sub: claims.sub, refreshToken };
}

/** Returns once Apple no longer honours the token; throws when a retry may succeed or config is wrong. */
export async function revokeAppleRefreshToken(config: AppleSignInConfig, clientId: string, refreshToken: string) {
  const { secret } = await createAppleClientSecret(config, clientId);
  const { status, payload } = await postForm(APPLE_REVOKE_URL, {
    client_id: clientId, client_secret: secret, token: refreshToken, token_type_hint: 'refresh_token'
  });
  // Apple answers 200 for tokens that are already expired or revoked.
  if (status === 200) return;
  throw new AppleRequestError(status >= 500 ? 'unavailable' : String(payload.error || 'revoke_rejected'), status >= 500);
}

export function setAppleFetchForTesting(next: FetchLike | null) {
  if (process.env.NODE_ENV !== 'test') throw new Error('Apple fetch injection is disabled outside tests');
  fetchImpl = next ?? ((input, init) => fetch(input, init));
}
