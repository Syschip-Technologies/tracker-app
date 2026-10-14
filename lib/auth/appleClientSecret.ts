// Apple client-secret JWT (ES256) for Sign in with Apple REST calls and Supabase's Apple provider.
// Plain WebCrypto so the Worker and Node scripts share it; Apple caps the lifetime at 6 months.
export const APPLE_AUDIENCE = 'https://appleid.apple.com';
export const APPLE_CLIENT_SECRET_MAX_SECONDS = 15_777_000;

export type AppleSigningKey = { teamId: string; keyId: string; privateKey: string };

function base64Url(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pkcs8Bytes(pem: string) {
  const body = pem.replace(/\\n/g, '\n').replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  return Uint8Array.from(atob(body), char => char.charCodeAt(0));
}

export async function createAppleClientSecret(
  key: AppleSigningKey,
  clientId: string,
  options: { ttlSeconds?: number; now?: number } = {}
) {
  const ttl = Math.min(options.ttlSeconds ?? 300, APPLE_CLIENT_SECRET_MAX_SECONDS);
  const iat = Math.floor((options.now ?? Date.now()) / 1000);
  const encode = (value: unknown) => base64Url(new TextEncoder().encode(JSON.stringify(value)));
  const unsigned = `${encode({ alg: 'ES256', kid: key.keyId })}.${encode({
    iss: key.teamId, iat, exp: iat + ttl, aud: APPLE_AUDIENCE, sub: clientId
  })}`;
  const signingKey = await crypto.subtle.importKey(
    'pkcs8', pkcs8Bytes(key.privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']
  );
  // WebCrypto ECDSA signatures are already the raw r||s form JWS requires.
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signingKey, new TextEncoder().encode(unsigned));
  return { secret: `${unsigned}.${base64Url(new Uint8Array(signature))}`, expiresAt: new Date((iat + ttl) * 1000) };
}
