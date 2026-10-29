import type { H3Event } from 'h3';
import { useRuntimeConfig } from '#imports';

type FcmCredentials = {
  projectId: string;
  clientEmail: string;
  privateKey: string;
};

export type FcmMessage = {
  token: string;
  notification?: { title?: string; body?: string };
  data?: Record<string, string>;
  android?: {
    ttl?: string;
    collapseKey?: string;
    priority?: 'NORMAL' | 'HIGH';
    notification?: { image?: string; channelId?: string };
  };
  apns?: {
    headers?: Record<string, string>;
    payload?: { aps?: Record<string, unknown> };
    fcm_options?: { image?: string };
  };
};

// device_unreachable: this token's route is misconfigured (APNs key missing or rejected in Firebase, or a token from
// another sender), not the message. The token stays registered; the user's other devices still receive the reminder.
export type FcmFailureKind = 'invalid_token' | 'device_unreachable' | 'transient' | 'permanent' | 'unknown';

export type FcmSendResult =
  | { ok: true; name: string }
  | { ok: false; disabled: true; reason: 'missing_credentials' | 'unsupported_runtime' }
  | { ok: false; disabled?: false; kind: FcmFailureKind; status?: number; code: string };

type FetchLike = typeof globalThis.fetch;

const OAUTH_TIMEOUT_MS = 8_000;
const SEND_TIMEOUT_MS = 8_000;
let cachedAccessToken: { key: string; token: string; expiresAt: number } | null = null;

function normalizePrivateKey(value: string) {
  return value.replace(/\\n/g, '\n').trim();
}

function getFcmCredentials(event?: H3Event): FcmCredentials | null {
  const config = event ? useRuntimeConfig(event) : useRuntimeConfig();
  const projectId = String(config.fcm?.projectId || process.env.FCM_PROJECT_ID || '').trim();
  const clientEmail = String(config.fcm?.clientEmail || process.env.FCM_CLIENT_EMAIL || '').trim();
  const privateKey = normalizePrivateKey(String(config.fcm?.privateKey || process.env.FCM_PRIVATE_KEY || ''));
  return projectId && clientEmail && privateKey ? { projectId, clientEmail, privateKey } : null;
}

function base64UrlEncode(input: string | ArrayBuffer) {
  let base64: string;
  if (typeof input === 'string') {
    base64 = typeof btoa === 'function' ? btoa(input) : Buffer.from(input, 'utf8').toString('base64');
  } else {
    const bytes = new Uint8Array(input);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    base64 = typeof btoa === 'function' ? btoa(binary) : Buffer.from(bytes).toString('base64');
  }
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function pemToArrayBuffer(pem: string) {
  const base64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = typeof atob === 'function'
    ? atob(base64)
    : Buffer.from(base64, 'base64').toString('binary');
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

async function fetchWithDeadline(fetchImpl: FetchLike, input: string, init: RequestInit, timeoutMs: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(input, { ...init, signal: controller.signal });
    // Keep the deadline active through body consumption, not just response headers.
    const payload: unknown = await response.json();
    return { ok: response.ok, status: response.status, payload };
  } finally {
    clearTimeout(timer);
  }
}

async function signJwt(credentials: FcmCredentials) {
  if (!globalThis.crypto?.subtle) return null;
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${base64UrlEncode(JSON.stringify({
    iss: credentials.clientEmail,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }))}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(credentials.privateKey),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(unsigned)
  );
  return `${unsigned}.${base64UrlEncode(signature)}`;
}

function credentialCacheKey(credentials: FcmCredentials) {
  return `${credentials.projectId}:${credentials.clientEmail}:${credentials.privateKey}`;
}

async function getAccessToken(credentials: FcmCredentials, fetchImpl: FetchLike): Promise<string | null> {
  const key = credentialCacheKey(credentials);
  if (cachedAccessToken?.key === key && cachedAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedAccessToken.token;
  }
  const assertion = await signJwt(credentials);
  if (!assertion) return null;
  const response = await fetchWithDeadline(fetchImpl, 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    })
  }, OAUTH_TIMEOUT_MS);
  const payload = response.payload as {
    access_token?: string;
    expires_in?: number;
    error?: string;
  };
  if (!response.ok || !payload.access_token) {
    throw Object.assign(new Error('fcm_oauth_rejected'), { status: response.status, code: payload.error });
  }
  cachedAccessToken = {
    key,
    token: payload.access_token,
    expiresAt: Date.now() + Math.max(60, payload.expires_in ?? 3600) * 1000
  };
  return payload.access_token;
}

function safeCode(payload: unknown): string {
  const body = payload as {
    error?: {
      status?: string;
      details?: Array<{ errorCode?: string }>;
    };
  };
  return String(body?.error?.details?.find((item) => item?.errorCode)?.errorCode
    || body?.error?.status
    || 'fcm_rejected').slice(0, 80);
}

function classifyRejectedSend(status: number, code: string): FcmFailureKind {
  if (code === 'UNREGISTERED') return 'invalid_token';
  if (code === 'THIRD_PARTY_AUTH_ERROR' || code === 'SENDER_ID_MISMATCH') return 'device_unreachable';
  if (status === 408 || status === 429 || status >= 500) return 'transient';
  return 'permanent';
}

function isAbort(error: unknown) {
  return (error as { name?: string })?.name === 'AbortError';
}

export function getFcmStatus(event?: H3Event) {
  return { enabled: Boolean(getFcmCredentials(event)) };
}

export async function sendFcmMessage(
  event: H3Event | undefined,
  message: FcmMessage,
  options: { fetchImpl?: FetchLike } = {}
): Promise<FcmSendResult> {
  const credentials = getFcmCredentials(event);
  if (!credentials) return { ok: false, disabled: true, reason: 'missing_credentials' };
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  let accessToken: string | null;
  try {
    accessToken = await getAccessToken(credentials, fetchImpl);
  } catch (error) {
    const status = Number((error as { status?: number })?.status) || undefined;
    return {
      ok: false,
      kind: !status || status === 429 || status >= 500 ? 'transient' : 'permanent',
      status,
      code: isAbort(error) ? 'fcm_oauth_timeout' : 'fcm_oauth_failed'
    };
  }
  if (!accessToken) return { ok: false, disabled: true, reason: 'unsupported_runtime' };

  try {
    const response = await fetchWithDeadline(
      fetchImpl,
      `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(credentials.projectId)}/messages:send`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ message })
      },
      SEND_TIMEOUT_MS
    );
    const payload = response.payload as { name?: string };
    if (response.ok && payload.name) return { ok: true, name: payload.name };
    if (response.ok) return { ok: false, kind: 'unknown', code: 'fcm_response_unknown' };
    const code = safeCode(payload);
    return { ok: false, kind: classifyRejectedSend(response.status, code), status: response.status, code };
  } catch (error) {
    // A timeout or transport failure after submission has an ambiguous provider outcome.
    return { ok: false, kind: 'unknown', code: isAbort(error) ? 'fcm_send_timeout' : 'fcm_transport_unknown' };
  }
}

export function resetFcmTokenCacheForTesting() {
  cachedAccessToken = null;
}
