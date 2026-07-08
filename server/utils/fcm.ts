import type { H3Event } from 'h3';

type FcmCredentials = {
  projectId: string;
  clientEmail: string;
  privateKey: string;
};

export type FcmMessage = {
  token: string;
  notification?: {
    title?: string;
    body?: string;
  };
  data?: Record<string, string>;
};

export type FcmSendResult =
  | { ok: true; name: string }
  | { ok: false; disabled: true; reason: 'missing-credentials' | 'unsupported-runtime' }
  | { ok: false; disabled?: false; status?: number; error: string };

let cachedAccessToken: { token: string; expiresAt: number } | null = null;

function normalizePrivateKey(value: string) {
  return value.replace(/\\n/g, '\n').trim();
}

function getFcmCredentials(event: H3Event): FcmCredentials | null {
  const config = useRuntimeConfig(event);
  const projectId = String(config.fcm?.projectId || process.env.FCM_PROJECT_ID || '').trim();
  const clientEmail = String(config.fcm?.clientEmail || process.env.FCM_CLIENT_EMAIL || '').trim();
  const privateKey = normalizePrivateKey(String(config.fcm?.privateKey || process.env.FCM_PRIVATE_KEY || ''));

  if (!projectId || !clientEmail || !privateKey) {
    return null;
  }

  return { projectId, clientEmail, privateKey };
}

function base64UrlEncode(input: string | ArrayBuffer) {
  let base64: string;
  if (typeof input === 'string') {
    base64 = typeof btoa === 'function'
      ? btoa(input)
      : Buffer.from(input, 'utf8').toString('base64');
  } else {
    const bytes = new Uint8Array(input);
    let binary = '';
    for (const byte of bytes) {
      binary += String.fromCharCode(byte);
    }
    base64 = typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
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
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function signJwt(credentials: FcmCredentials) {
  if (!globalThis.crypto?.subtle) {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const payload = {
    iss: credentials.clientEmail,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  };

  const unsigned = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(payload))}`;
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

async function getAccessToken(credentials: FcmCredentials): Promise<string | null> {
  if (cachedAccessToken && cachedAccessToken.expiresAt > Date.now() + 60_000) {
    return cachedAccessToken.token;
  }

  const assertion = await signJwt(credentials);
  if (!assertion) {
    return null;
  }

  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    })
  });

  const payload = await response.json().catch(() => ({})) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!response.ok || !payload.access_token) {
    throw new Error(payload.error_description || payload.error || `FCM OAuth failed with HTTP ${response.status}`);
  }

  cachedAccessToken = {
    token: payload.access_token,
    expiresAt: Date.now() + Math.max(60, payload.expires_in ?? 3600) * 1000
  };

  return cachedAccessToken.token;
}

export function getFcmStatus(event: H3Event) {
  return {
    enabled: !!getFcmCredentials(event)
  };
}

export async function sendFcmMessage(event: H3Event, message: FcmMessage): Promise<FcmSendResult> {
  const credentials = getFcmCredentials(event);
  if (!credentials) {
    return { ok: false, disabled: true, reason: 'missing-credentials' };
  }

  try {
    const accessToken = await getAccessToken(credentials);
    if (!accessToken) {
      return { ok: false, disabled: true, reason: 'unsupported-runtime' };
    }

    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${credentials.projectId}/messages:send`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ message })
    });

    const payload = await response.json().catch(() => ({})) as { name?: string; error?: { message?: string } };
    if (!response.ok || !payload.name) {
      return {
        ok: false,
        status: response.status,
        error: payload.error?.message || `FCM send failed with HTTP ${response.status}`
      };
    }

    return { ok: true, name: payload.name };
  } catch (error) {
    return {
      ok: false,
      error: String((error as any)?.message || error)
    };
  }
}
