import { App } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { isAppleSignInCancel, markAppleOAuthStarted } from '~/utils/appleSignIn'

type ReauthProvider = 'apple' | 'google'
const NATIVE_CALLBACK_URL = 'allmydays://auth/callback'
const POPUP_SIGNAL_KEY = 'tracker.auth.oauth.result'

/**
 * Fresh sign-in with the account's own OAuth provider, used to confirm account deletion without email.
 * Invariants:
 * - Resolves true only after a new session exists in this client; false when the user cancels.
 * - iOS offers Apple only (native sheet), matching the login page; Google stays web/Android.
 * - The caller must check the signed-in account is still the one that started the action.
 */
export function useOAuthReauth() {
  const supabase = useSupabaseClient()
  const user = useSupabaseUser()
  const appleSignIn = useAppleSignIn()

  const provider = computed<ReauthProvider | null>(() => {
    if (!import.meta.client) return null
    const providers = (user.value as { app_metadata?: { providers?: unknown } } | null)?.app_metadata?.providers
    const linked = Array.isArray(providers) ? providers : []
    const platform = isCapacitorNativeRuntime() ? getCapacitorNativePlatform() : 'web'
    if (linked.includes('apple') && appleSignIn.enabled.value) return 'apple'
    if (linked.includes('google') && platform !== 'ios') return 'google'
    return null
  })

  const queryParams = (value: ReauthProvider) => value === 'google' ? { prompt: 'select_account' } : undefined

  const viaNativeBrowser = async (value: ReauthProvider) => {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: value, options: { redirectTo: NATIVE_CALLBACK_URL, skipBrowserRedirect: true, queryParams: queryParams(value) }
    })
    if (error || !data?.url) throw error ?? new Error('Sign-in could not start')
    const code = await new Promise<string | null>((resolve, reject) => {
      const handles: Array<Promise<{ remove: () => Promise<void> }>> = []
      const finish = (result: string | null, failure?: Error) => {
        handles.forEach(handle => void handle.then(item => item.remove()))
        if (failure) reject(failure)
        else resolve(result)
      }
      handles.push(App.addListener('appUrlOpen', ({ url }) => {
        if (!url.startsWith(NATIVE_CALLBACK_URL)) return
        const parsed = new URL(url)
        const params = new URLSearchParams(parsed.search || parsed.hash.slice(1))
        const failure = params.get('error_description') || params.get('error')
        void Browser.close().catch(() => undefined)
        finish(params.get('code'), failure ? new Error(failure) : undefined)
      }))
      handles.push(Browser.addListener('browserFinished', () => finish(null)))
      void Browser.open({ url: data.url }).catch(error => finish(null, error))
    })
    if (!code) return false
    const { data: exchanged, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
    if (exchangeError) throw exchangeError
    await appleSignIn.captureOAuthCredential(exchanged.session)
    return true
  }

  const viaPopup = async (value: ReauthProvider) => {
    const callback = new URL('/confirm', window.location.origin)
    callback.searchParams.set('flow', 'oauth')
    callback.searchParams.set('popup', '1')
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: value, options: { redirectTo: callback.toString(), skipBrowserRedirect: true, queryParams: queryParams(value) }
    })
    if (error || !data?.url) throw error ?? new Error('Sign-in could not start')
    const popup = window.open(data.url, 'tracker-auth-popup', 'width=480,height=620,resizable=yes,scrollbars=yes')
    if (!popup) throw new Error('Please allow pop-ups to continue.')
    const status = await new Promise<string | null>((resolve) => {
      const finish = (result: string | null) => {
        clearInterval(closedMonitor)
        window.removeEventListener('message', onMessage)
        window.removeEventListener('storage', onStorage)
        resolve(result)
      }
      const read = (payload: { type?: string, status?: string } | null) => {
        if (payload?.type === 'supabase:auth:oauth') finish(payload.status || null)
      }
      const onMessage = (event: MessageEvent) => { if (event.origin === window.location.origin) read(event.data) }
      const onStorage = (event: StorageEvent) => {
        if (event.key !== POPUP_SIGNAL_KEY || !event.newValue) return
        try { read(JSON.parse(event.newValue)) } catch { /* malformed */ }
      }
      const closedMonitor = window.setInterval(() => { if (popup.closed) finish(null) }, 600)
      window.addEventListener('message', onMessage)
      window.addEventListener('storage', onStorage)
    })
    if (status !== 'success') return false
    // The popup stored the new session; adopt it here so API calls carry the fresh token.
    const { data: current } = await supabase.auth.getSession()
    if (!current.session) return false
    const { error: adoptError } = await supabase.auth.setSession({
      access_token: current.session.access_token, refresh_token: current.session.refresh_token
    })
    if (adoptError) throw adoptError
    return true
  }

  const reauthenticate = async () => {
    const value = provider.value
    if (!value) return false
    if (value === 'apple' && isCapacitorNativeRuntime() && getCapacitorNativePlatform() === 'ios') {
      try {
        await appleSignIn.signInNative()
        return true
      } catch (error) {
        if (isAppleSignInCancel(error)) return false
        throw error
      }
    }
    // The Apple credential is captured by the OAuth callback (`/confirm` on web, here on Android).
    if (value === 'apple') markAppleOAuthStarted()
    return isCapacitorNativeRuntime() ? await viaNativeBrowser(value) : await viaPopup(value)
  }

  return { provider, reauthenticate }
}
