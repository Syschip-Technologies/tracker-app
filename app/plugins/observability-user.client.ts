import * as Sentry from '@sentry/nuxt'

export default defineNuxtPlugin(() => {
  if (isOAuthPopupWindow()) return
  const user = useSupabaseUser()
  const consent = useAnalyticsConsent()
  const { ready: authReady } = useAuthBootstrap()
  let generation = 0
  let disposed = false
  let nativeBackground = false
  let nativeListener: { remove: () => Promise<void> } | undefined
  const currentUserId = () => user.value?.id || (user.value as { sub?: string } | null)?.sub || null

  const synchronize = async (userId: string | null) => {
    if (disposed || nativeBackground) return
    const expected = ++generation
    if (!userId) {
      Sentry.setUser(null)
      await consent.clearIdentity()
      return
    }
    Sentry.setUser({ id: userId })
    await consent.refreshAccount(userId)
    if (expected !== generation) return
    await consent.adoptAnonymousChoiceForSignup()
  }

  watch([authReady, user], ([ready, value]) => {
    if (!ready) {
      generation += 1
      Sentry.setUser(null)
      consent.pauseForSessionResolution()
      return
    }
    const userId = value?.id || (value as { sub?: string } | null)?.sub || null
    void synchronize(userId)
  }, { immediate: true })

  const refreshOnForeground = () => {
    if (document.visibilityState !== 'visible' || !authReady.value) return
    const userId = currentUserId()
    if (userId) void synchronize(userId)
  }
  if (isCapacitorNativeRuntime()) {
    void import('@capacitor/app').then(async ({ App }) => {
      if (disposed) return
      const handle = await App.addListener('appStateChange', ({ isActive }) => {
        if (disposed) return
        nativeBackground = !isActive
        if (!isActive) {
          generation += 1
          Sentry.setUser(null)
          consent.pauseForSessionResolution()
        } else if (authReady.value) {
          void synchronize(currentUserId())
        }
      })
      if (disposed) await handle.remove()
      else nativeListener = handle
    }).catch(() => { if (!disposed) consent.pauseForSessionResolution() })
  }
  document.addEventListener('visibilitychange', refreshOnForeground)
  window.addEventListener('focus', refreshOnForeground)
  window.addEventListener('online', refreshOnForeground)
  onScopeDispose(() => {
    disposed = true
    generation += 1
    void nativeListener?.remove().catch(() => undefined)
    document.removeEventListener('visibilitychange', refreshOnForeground)
    window.removeEventListener('focus', refreshOnForeground)
    window.removeEventListener('online', refreshOnForeground)
  })
})
