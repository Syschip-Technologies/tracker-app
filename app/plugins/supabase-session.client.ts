export default defineNuxtPlugin(async () => {
  if (import.meta.client && (window as any).__supabaseBootOnce) return
  if (import.meta.client) (window as any).__supabaseBootOnce = true
  const supabase = useSupabaseClient()
  const currentSession = useSupabaseSession()
  const currentUser = useSupabaseUser()
  const { ready: authBootstrapReady, serviceUnavailable } = useAuthBootstrap()
  authBootstrapReady.value = false

  const isNetworkSessionError = (value: unknown) => {
    const msg = String((value as any)?.message || value || '')
    return /fetch failed|network|timed out|etimedout|econn/i.test(msg)
  }

  const syncAuthState = async (sessionOverride?: Awaited<ReturnType<typeof supabase.auth.getSession>>['data']['session']) => {
    const session = sessionOverride ?? (await supabase.auth.getSession()).data.session
    currentSession.value = session as any

    if (!session?.user) {
      currentUser.value = null
      return
    }

    try {
      const { data } = await supabase.auth.getClaims()
      currentUser.value = (data?.claims ?? session.user) as any
    } catch {
      currentUser.value = session.user as any
    }
  }

  // Keep boot non-destructive: auth-js can often recover sessions that look transiently bad
  // once refresh is allowed to run normally.
  try {
    const { data, error } = await supabase.auth.getSession()
    if (error && isNetworkSessionError(error)) {
      serviceUnavailable.value = true
    } else {
      serviceUnavailable.value = false
    }
    await syncAuthState(data.session)
  } catch (e: any) {
    if (isNetworkSessionError(e)) {
      serviceUnavailable.value = true
    } else {
      serviceUnavailable.value = false
    }
    currentSession.value = null
    currentUser.value = null
  } finally {
    authBootstrapReady.value = true
  }

  // React to auth state changes after bootstrap.
  supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
      await syncAuthState(session)
      authBootstrapReady.value = true
      serviceUnavailable.value = false
    } else if (event === 'SIGNED_OUT') {
      currentSession.value = null
      currentUser.value = null
      authBootstrapReady.value = true
      serviceUnavailable.value = false
    }
  })
})
