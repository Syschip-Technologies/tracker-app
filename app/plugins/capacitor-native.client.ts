import { App } from '@capacitor/app'
import { todayKey as resolveTodayKey } from '~/utils/dates'

export default defineNuxtPlugin(async () => {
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
    const actionHandle = await PushNotifications.addListener('pushNotificationActionPerformed', () => {
      if (router.currentRoute.value.path !== '/app') {
        void router.push('/app')
      }
    })
    return [receivedHandle, actionHandle]
  }

  native.attachSafeAreaClass()
  await native.configureStatusBar()
  const stopStatusBarThemeWatch = watch(
    () => colorMode.value,
    () => void native.syncStatusBarStyle(),
    { flush: 'post' }
  )
  listenerHandles.push(...await native.setupKeyboard())
  const networkHandle = await native.setupNetwork()
  if (networkHandle) {
    listenerHandles.push(networkHandle)
  }
  await native.hideSplashWhenReady()
  if (await native.isPushNotificationsConfigured()) {
    listenerHandles.push(...await setupPushNotificationListeners())
    void native.registerPushIfAlreadyPermitted()
  }

  const appStateHandle = await App.addListener('appStateChange', ({ isActive }) => {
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
  })
  listenerHandles.push(appStateHandle)

  const nuxtApp = useNuxtApp()
  nuxtApp.hook('app:beforeMount', () => {
    window.addEventListener('beforeunload', () => {
      stopStatusBarThemeWatch()
      for (const handle of listenerHandles) {
        void handle.remove()
      }
    }, { once: true })
  })
})
