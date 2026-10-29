const REPORT_INTERVAL_MS = 5 * 60_000

export default defineNuxtPlugin((nuxtApp) => {
  if (isOAuthPopupWindow()) return
  const api = useAppApi()
  const user = useSupabaseUser()
  const router = useRouter()
  let lastReportAt = 0
  let lastTodayReportAt = 0
  let disposed = false
  let nativeActive = true
  let nativeHandle: { remove: () => Promise<void> } | null = null

  const activeUserId = () => String((user.value as { id?: string; sub?: string } | null)?.id
    || (user.value as { id?: string; sub?: string } | null)?.sub || '')
  const report = (realForeground = false) => {
    if (disposed || !nativeActive || document.visibilityState !== 'visible' || !activeUserId()) return
    const now = Date.now()
    const todaySurface = router.currentRoute.value.path === '/app'
    if (!realForeground && now - lastReportAt < REPORT_INTERVAL_MS
      && (!todaySurface || now - lastTodayReportAt < REPORT_INTERVAL_MS)) return
    lastReportAt = now
    if (todaySurface) lastTodayReportAt = now
    const owner = activeUserId()
    void api.fetchApi('/api/retention/activity', {
      method: 'POST',
      body: { surface: todaySurface ? 'today' : 'other', nativeForeground: isCapacitorNativeRuntime(), timezone: detectBrowserTimeZone() ?? undefined }
    }).catch(() => {
      if (activeUserId() !== owner || lastReportAt !== now) return
      lastReportAt = 0
      if (todaySurface) lastTodayReportAt = 0
    })
  }
  const onVisibility = () => { if (document.visibilityState === 'visible') report(true) }
  document.addEventListener('visibilitychange', onVisibility)
  const stopRoute = router.afterEach(() => report())
  const stopUser = watch(activeUserId, () => { lastReportAt = 0; lastTodayReportAt = 0; report() })
  nuxtApp.hook('app:mounted', async () => {
    report()
    if (!isCapacitorNativeRuntime()) return
    try {
      const { App } = await import('@capacitor/app')
      const handle = await App.addListener('appStateChange', ({ isActive }) => {
        nativeActive = isActive
        if (isActive) report(true)
      })
      if (disposed) await handle.remove()
      else nativeHandle = handle
    } catch {
      console.warn('[retention] native_activity_listener_unavailable')
    }
  })

  const cleanup = () => {
    disposed = true
    document.removeEventListener('visibilitychange', onVisibility)
    stopRoute()
    stopUser()
    void nativeHandle?.remove()
  }
  window.addEventListener('beforeunload', cleanup, { once: true })
  if (import.meta.hot) import.meta.hot.dispose(cleanup)
})
