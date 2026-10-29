import type { Session } from '@supabase/supabase-js'
import {
  NATIVE_APPLE_SUB_KEY, NativeAppleSignIn, appleIdTokenSubject, createAppleNonce, sha256Hex, takeAppleOAuthMarker
} from '~/utils/appleSignIn'

const CAPTURED_TOKEN_KEY = 'tracker.auth.apple.captured'
const CAPTURE_TIMEOUT_MS = 10_000

/**
 * Sign in with Apple on the client.
 * Invariants:
 * - iOS uses the native sheet (`signInWithIdToken`); web and Android use Supabase OAuth like Google.
 * - After an Apple sign-in, the Apple credential is sent to the server once so account deletion can revoke it.
 *   Sign-in never waits for it (re-authentication before deletion does, bounded); a failed capture is retried by
 *   the next Apple sign-in.
 */
export function useAppleSignIn() {
  const supabase = useSupabaseClient()
  const api = useAppApi()
  const config = useRuntimeConfig()
  const enabled = computed(() => String((config.public.auth as { appleEnabled?: unknown } | undefined)?.appleEnabled) === 'true')

  const capture = async (body: { kind: 'authorization_code', code: string } | { kind: 'refresh_token', token: string }) => {
    try {
      await api.fetchApi('/api/auth/apple/credential', { method: 'POST', body, signal: AbortSignal.timeout(CAPTURE_TIMEOUT_MS) })
      return true
    } catch (error) {
      console.warn('[auth] Apple credential was not saved', (error as { statusCode?: number })?.statusCode ?? error)
      return false
    }
  }

  /** Call after a Supabase OAuth exchange; acts only when that exchange was an Apple sign-in. */
  const captureOAuthCredential = async (session: Session | null | undefined) => {
    if (!takeAppleOAuthMarker()) return
    const token = session?.provider_refresh_token
    if (!token) return
    // Apple asks that a refresh token be validated at most once a day.
    const fingerprint = await sha256Hex(token)
    try { if (localStorage.getItem(CAPTURED_TOKEN_KEY) === fingerprint) return } catch { /* storage unavailable */ }
    if (await capture({ kind: 'refresh_token', token })) {
      try { localStorage.setItem(CAPTURED_TOKEN_KEY, fingerprint) } catch { /* storage unavailable */ }
    }
  }

  /** iOS only. Throws the plugin's `canceled` error when the user closes the sheet. */
  const signInNative = async (options: { waitForCredential?: boolean } = {}) => {
    const nonce = await createAppleNonce()
    const result = await NativeAppleSignIn.authorize({ nonce: nonce.hashed })
    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: 'apple', token: result.identityToken, nonce: nonce.raw
    })
    if (error) throw error
    const sub = appleIdTokenSubject(result.identityToken)
    try {
      if (sub && data.user) localStorage.setItem(NATIVE_APPLE_SUB_KEY, JSON.stringify({ userId: data.user.id, sub }))
    } catch { /* storage unavailable */ }
    // Apple shares the name only on the first authorization; never overwrite an existing one.
    const fullName = [result.givenName, result.familyName].filter(Boolean).join(' ').trim()
    if (fullName && !data.user?.user_metadata?.full_name) {
      void supabase.auth.updateUser({ data: { full_name: fullName } }).catch(() => undefined)
    }
    if (result.authorizationCode) {
      const saved = capture({ kind: 'authorization_code', code: result.authorizationCode })
      if (options.waitForCredential) await saved
    }
    return data
  }

  /** iOS: sign out locally when the user stopped using Sign in with Apple for this app (Apple ID settings). */
  const checkNativeCredential = async (currentUserId: string) => {
    let stored: { userId?: string, sub?: string } | null = null
    try { stored = JSON.parse(localStorage.getItem(NATIVE_APPLE_SUB_KEY) || 'null') } catch { /* unreadable */ }
    if (!stored?.sub || stored.userId !== currentUserId) return
    const { state } = await NativeAppleSignIn.getCredentialState({ userId: stored.sub }).catch(() => ({ state: 'unknown' }))
    if (state !== 'revoked' && state !== 'notFound') return
    try { localStorage.removeItem(NATIVE_APPLE_SUB_KEY) } catch { /* storage unavailable */ }
    await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
    if (import.meta.client) window.location.replace('/login')
  }

  return { enabled, signInNative, captureOAuthCredential, checkNativeCredential }
}
