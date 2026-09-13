import * as Sentry from '@sentry/nuxt'

export default defineNuxtPlugin(() => {
  const user = useSupabaseUser()
  const consent = useAnalyticsConsent()
  const { ready: authReady } = useAuthBootstrap()
  let generation = 0

  const synchronize = async (userId: string | null) => {
    const expected = ++generation
    if (!userId) {
      Sentry.setUser(null)
      await consent.clearIdentity()
      return
    }
    Sentry.setUser({ id: userId })
    await consent.refreshAccount(userId)
    if (expected !== generation) return
  }

  watch([authReady, user], ([ready, value]) => {
    if (!ready) {
      generation += 1
      Sentry.setUser(null)
      consent.pauseForSessionResolution()
      return
    }
    const userId = typeof value?.id === 'string' ? value.id : null
    void synchronize(userId)
  }, { immediate: true })

  const refreshOnForeground = () => {
    if (document.visibilityState !== 'visible' || !authReady.value) return
    const userId = typeof user.value?.id === 'string' ? user.value.id : null
    if (userId) void synchronize(userId)
  }
  document.addEventListener('visibilitychange', refreshOnForeground)
  window.addEventListener('focus', refreshOnForeground)
  onScopeDispose(() => {
    document.removeEventListener('visibilitychange', refreshOnForeground)
    window.removeEventListener('focus', refreshOnForeground)
  })
})
