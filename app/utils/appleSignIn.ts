import { registerPlugin } from '@capacitor/core'

type NativeAppleAuthorization = {
  identityToken: string
  authorizationCode?: string
  givenName?: string
  familyName?: string
}

type AppleSignInPlugin = {
  authorize: (options: { nonce: string }) => Promise<NativeAppleAuthorization>
  getCredentialState: (options: { userId: string }) => Promise<{ state: string }>
}

export const NativeAppleSignIn = registerPlugin<AppleSignInPlugin>('AllMyDaysAppleSignIn')

const OAUTH_MARKER_KEY = 'tracker.auth.apple.oauth'
const OAUTH_MARKER_TTL_MS = 15 * 60 * 1000
export const NATIVE_APPLE_SUB_KEY = 'tracker.auth.apple.sub'

const toBase64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

/** Raw nonce for Supabase; Apple receives its SHA-256 hex. */
export async function createAppleNonce() {
  const raw = toBase64Url(crypto.getRandomValues(new Uint8Array(32)))
  return { raw, hashed: await sha256Hex(raw) }
}

export function appleIdTokenSubject(token: string) {
  try {
    const payload = token.split('.')[1] || ''
    return String(JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))).sub || '') || null
  } catch {
    return null
  }
}

export function isAppleSignInCancel(error: unknown) {
  return (error as { code?: unknown } | null)?.code === 'canceled'
}

// Supabase returns a provider refresh token for whichever provider completed OAuth. The marker
// (shared by the login window and its popup) ensures only Apple's is sent to the server.
export function markAppleOAuthStarted() {
  try { localStorage.setItem(OAUTH_MARKER_KEY, String(Date.now())) } catch { /* storage unavailable */ }
}

export function takeAppleOAuthMarker() {
  try {
    const startedAt = Number(localStorage.getItem(OAUTH_MARKER_KEY) || 0)
    localStorage.removeItem(OAUTH_MARKER_KEY)
    return startedAt > 0 && Date.now() - startedAt < OAUTH_MARKER_TTL_MS
  } catch {
    return false
  }
}
