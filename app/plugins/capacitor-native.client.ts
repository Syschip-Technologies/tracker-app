import { App } from '@capacitor/app'
import { todayKey as resolveTodayKey } from '~/utils/dates'

export default defineNuxtPlugin(async (nuxtApp) => {
  if (!isCapacitorNativeRuntime()) {
    return
  }

  const native = useNativeCapabilities()
  const colorMode = useColorMode()
  const router = useRouter()
  const supabase = useSupabaseClient()
  const toast = useToast()
  const homeData = useHomeData()
  const preferences = useUserPreferences()
  const todayKey = useTodayKeyState()
  const listenerHandles: Array<{ remove: () => Promise<void> }> = []
  let resumeRefreshTimer: number | null = null
  let disposed = false
  let optionalSetupTimer: ReturnType<typeof setTimeout> | null = null
  const retainHandle = (handle: { remove: () => Promise<void> }) => {
    if (disposed) void handle.remove()
    else listenerHandles.push(handle)
  }

  const clearResumeRefreshTimer = () => {
    if (!resumeRefreshTimer) {
      return
    }
    clearTimeout(resumeRefreshTimer)
    resumeRefreshTimer = null
  }

  const refreshTodayAfterResume = async () => {
    try {
      const { data } = await supabase.auth.getSession()
      if (!data.session || router.currentRoute.value.path !== '/app') {
        return
      }

      await homeData.refresh({
        force: true,
        silent: true,
        forDate: todayKey.value
      })
    } catch (error) {
      console.warn('[capacitor] failed to refresh Today after resume', error)
    }
  }

  const scheduleResumeRefresh = () => {
    clearResumeRefreshTimer()
    resumeRefreshTimer = window.setTimeout(() => {
      resumeRefreshTimer = null
      window.requestAnimationFrame(() => {
        void refreshTodayAfterResume()
      })
    }, 300)
  }

  const setupPushNotificationListeners = async () => {
    const { PushNotifications } = await import('@capacitor/push-notifications')
    const receivedHandle = await PushNotifications.addListener('pushNotificationReceived', (notification) => {
      toast.add({
        title: notification.title || 'Notification received',
        description: notification.body || undefined,
        color: 'primary',
        icon: 'i-lucide-bell'
      })
    })
    retainHandle(receivedHandle)
    const actionHandle = await PushNotifications.addListener('pushNotificationActionPerformed', () => {
      if (router.currentRoute.value.path !== '/app') {
        void router.push('/app')
      }
    })
    retainHandle(actionHandle)
  }

  native.attachSafeAreaClass()
  const chromeReady = native.configureStatusBar().catch(error => {
    console.warn('[capacitor] status bar setup failed', error)
  })
  const stopStatusBarThemeWatch = watch(
    () => colorMode.value,
    () => void native.syncStatusBarStyle(),
    { flush: 'post' }
  )
  void native.setupKeyboard().then(handles => handles.forEach(retainHandle)).catch(error => {
    console.warn('[capacitor] keyboard setup failed', error)
  })
  nuxtApp.hook('app:mounted', async () => {
    await chromeReady
    if (disposed) return
    await native.hideSplashWhenReady()
    optionalSetupTimer = setTimeout(() => {
      optionalSetupTimer = null
      void native.setupNetwork().then(handle => { if (handle) retainHandle(handle) }).catch(error => {
        console.warn('[capacitor] network setup failed', error)
      })
      void (async () => {
        if (await native.isPushNotificationsConfigured()) {
          if (disposed) return
          await setupPushNotificationListeners()
          if (!disposed) void native.registerPushIfAlreadyPermitted()
        }
      })().catch(error => console.warn('[capacitor] push setup failed', error))
    }, 500)
  })

  void App.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) {
      clearResumeRefreshTimer()
      return
    }

    todayKey.value = resolveTodayKey()
    void preferences.refresh()
    void native.syncStatusBarStyle()
    if (router.currentRoute.value.path === '/app') {
      scheduleResumeRefresh()
    }
  }).then(retainHandle).catch(error => console.warn('[capacitor] app state listener failed', error))

  const cleanup = () => {
    if (disposed) return
    disposed = true
    clearResumeRefreshTimer()
    if (optionalSetupTimer) clearTimeout(optionalSetupTimer)
    stopStatusBarThemeWatch()
    for (const handle of listenerHandles) {
      void handle.remove()
    }
  }
  window.addEventListener('beforeunload', cleanup, { once: true })
  if (import.meta.hot) import.meta.hot.dispose(() => {
    window.removeEventListener('beforeunload', cleanup)
    cleanup()
  })
  // Page-mounted overrides (e.g. the light auth shell) must run after native chrome.
  // Network, keyboard listeners and push setup do not block mounting.
  await chromeReady
})
