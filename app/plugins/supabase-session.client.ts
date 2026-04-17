export default defineNuxtPlugin(async () => {
  if (import.meta.client && (window as any).__supabaseBootOnce) return
  if (import.meta.client) (window as any).__supabaseBootOnce = true
  const supabase = useSupabaseClient()
  const { isDemoMode } = useDemoMode()
  const { ready: authBootstrapReady, serviceUnavailable } = useAuthBootstrap()
  // In local dev, disabling auto-refresh causes infrequent 401s once the access token expires
  // (often observed after tab switches / focus changes). Keep refresh enabled outside demo mode.
  const enableAutoRefresh = !isDemoMode.value
  authBootstrapReady.value = false

  const clearInvalidLocalSession = async () => {
    try { await supabase.auth.signOut({ scope: 'local' as any }) } catch { /* ignore */ }
  }

  // Ensure auto refresh is off initially (we enable only after a valid session is confirmed)
  try { (supabase.auth as any).stopAutoRefresh?.() } catch { /* ignore */ }

  const isInvalidSessionError = (value: unknown) => {
    const msg = String((value as any)?.message || value || '')
    const stack = String((value as any)?.stack || '')
    const haystack = `${msg}\n${stack}`
    return (
      /invalid refresh token|refresh token not found|refresh token/i.test(haystack) ||
      /not valid JSON|Unexpected token </i.test(haystack)
    )
  }

  const isNetworkSessionError = (value: unknown) => {
    const msg = String((value as any)?.message || value || '')
    return /fetch failed|network|timed out|etimedout|econn/i.test(msg)
  }

  const handleSessionParseRejection = async (event: PromiseRejectionEvent) => {
    if (!isInvalidSessionError(event.reason)) return
    event.preventDefault()
    await clearInvalidLocalSession()
  }
  window.addEventListener('unhandledrejection', handleSessionParseRejection)

  // Initial sync at app boot with graceful handling of invalid/expired refresh tokens
  try {
    const { data, error } = await supabase.auth.getSession()
    const session = data?.session ?? null

    // If Supabase reports refresh/session parse errors or we don't have a refresh token, clear local state quietly.
    if (error && isInvalidSessionError(error)) {
      await clearInvalidLocalSession()
      serviceUnavailable.value = false
    } else if (error && isNetworkSessionError(error)) {
      serviceUnavailable.value = true
    } else if (session && !session.refresh_token) {
      await clearInvalidLocalSession()
      serviceUnavailable.value = false
    } else {
      serviceUnavailable.value = false
      // Valid session present -> re-enable auto refresh
      if (enableAutoRefresh) {
        try { (supabase.auth as any).startAutoRefresh?.() } catch { /* ignore */ }
      }
    }
  } catch (e: any) {
    if (isInvalidSessionError(e)) {
      await clearInvalidLocalSession()
      serviceUnavailable.value = false
    } else if (isNetworkSessionError(e)) {
      serviceUnavailable.value = true
    }
    // Otherwise ignore silently on first boot
  } finally {
    authBootstrapReady.value = true
  }

  // React to auth state changes after bootstrap.
  supabase.auth.onAuthStateChange(async (event) => {
    // When user signs in or token refreshes, (re)enable auto refresh. When signed out, stop it.
    if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
      authBootstrapReady.value = true
      serviceUnavailable.value = false
      if (enableAutoRefresh) {
        try { (supabase.auth as any).startAutoRefresh?.() } catch { /* ignore */ }
      }
    } else if (event === 'SIGNED_OUT') {
      authBootstrapReady.value = true
      serviceUnavailable.value = false
      if (enableAutoRefresh) {
        try { (supabase.auth as any).stopAutoRefresh?.() } catch { /* ignore */ }
      }
    }
  })
})
