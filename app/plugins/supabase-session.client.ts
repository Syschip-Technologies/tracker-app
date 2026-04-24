export default defineNuxtPlugin(async () => {
  if (import.meta.client && (window as any).__supabaseBootOnce) return
  if (import.meta.client) (window as any).__supabaseBootOnce = true
  const supabase = useSupabaseClient()
  const { ready: authBootstrapReady, serviceUnavailable } = useAuthBootstrap()
  authBootstrapReady.value = false

  const isNetworkSessionError = (value: unknown) => {
    const msg = String((value as any)?.message || value || '')
    return /fetch failed|network|timed out|etimedout|econn/i.test(msg)
  }

  // Keep boot non-destructive: auth-js can often recover sessions that look transiently bad
  // once refresh is allowed to run normally.
  try {
    const { error } = await supabase.auth.getSession()
    if (error && isNetworkSessionError(error)) {
      serviceUnavailable.value = true
    } else {
      serviceUnavailable.value = false
    }
  } catch (e: any) {
    if (isNetworkSessionError(e)) {
      serviceUnavailable.value = true
    } else {
      serviceUnavailable.value = false
    }
  } finally {
    authBootstrapReady.value = true
  }

  // React to auth state changes after bootstrap.
  supabase.auth.onAuthStateChange(async (event) => {
    if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
      authBootstrapReady.value = true
      serviceUnavailable.value = false
    } else if (event === 'SIGNED_OUT') {
      authBootstrapReady.value = true
      serviceUnavailable.value = false
    }
  })
})
