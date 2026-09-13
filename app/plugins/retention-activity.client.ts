const REPORT_INTERVAL_MS = 5 * 60_000

export default defineNuxtPlugin((nuxtApp) => {
  const api = useAppApi()
  const user = useSupabaseUser()
  const router = useRouter()
  let lastReportAt = 0
  let disposed = false

  const activeUserId = () => String((user.value as { id?: string; sub?: string } | null)?.id
    || (user.value as { id?: string; sub?: string } | null)?.sub || '')
  const report = () => {
    if (disposed || document.visibilityState !== 'visible' || !activeUserId()) return
    const now = Date.now()
    if (now - lastReportAt < REPORT_INTERVAL_MS) return
    lastReportAt = now
    const owner = activeUserId()
    void api.fetchApi('/api/retention/activity', {
      method: 'POST',
      body: { surface: router.currentRoute.value.path === '/app' ? 'today' : 'other' }
    }).catch(() => undefined).then(() => {
      // Deliberately do not mutate client state: a late response may belong to a prior account.
      void owner
    })
  }
  const onVisibility = () => { if (document.visibilityState === 'visible') report() }
  document.addEventListener('visibilitychange', onVisibility)
  const stopRoute = router.afterEach(() => report())
  const stopUser = watch(user, () => { lastReportAt = 0; report() })
  nuxtApp.hook('app:mounted', report)

  const cleanup = () => {
    disposed = true
    document.removeEventListener('visibilitychange', onVisibility)
    stopRoute()
    stopUser()
  }
  window.addEventListener('beforeunload', cleanup, { once: true })
  if (import.meta.hot) import.meta.hot.dispose(cleanup)
})
