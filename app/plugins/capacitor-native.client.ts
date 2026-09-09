import { App } from '@capacitor/app'
import { todayKey as resolveTodayKey } from '~/utils/dates'
import {
  reminderNotificationDataSchema,
  type ReminderNotificationData
} from '~~/lib/domain/reminders'

const PUSH_RESUME_REFRESH_INTERVAL_MS = 15 * 60_000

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
  const supabaseUser = useSupabaseUser()
  const pendingReminder = useState<ReminderNotificationData | null>('native.pending-reminder-navigation', () => null)
  const listenerHandles: Array<{ remove: () => Promise<void> }> = []
  let resumeRefreshTimer: number | null = null
  let lastPushRefreshAt = 0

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
    const { FirebaseMessaging } = await import('~~/app/utils/nativeFirebaseMessaging')
    const tokenHandle = await FirebaseMessaging.addListener('tokenReceived', ({ token }) => {
      void native.registerRefreshedPushToken(token)
    })
    const receivedHandle = await FirebaseMessaging.addListener('notificationReceived', (event) => {
      toast.add({
        title: event.notification?.title || 'Notification received',
        description: event.notification?.body || undefined,
        color: 'primary',
        icon: 'i-lucide-bell'
      })
    })
    const actionHandle = await FirebaseMessaging.addListener('notificationActionPerformed', (event) => {
      const parsed = reminderNotificationDataSchema.safeParse(event.notification?.data)
      if (!parsed.success) {
        console.warn('[capacitor] ignored invalid notification destination')
        return
      }
      void openReminderDestination(parsed.data)
    })
    return [tokenHandle, receivedHandle, actionHandle]
  }

  const reminderRoute = (data: ReminderNotificationData) => {
    if (data.destination === 'journal') {
      return {
        path: '/app/journal',
        query: {
          entry: 'page',
          tab: data.sourceKind === 'media-day' ? 'media' : 'journal',
          date: data.date
        }
      }
    }
    if (data.destination === 'habits') {
      return {
        path: '/app/habits',
        query: data.recordId ? { habitId: data.recordId, date: data.date } : {}
      }
    }
    if (data.destination === 'story') {
      const source = data.sourceKind === 'story-event'
        ? 'event'
        : data.sourceKind === 'phase-start'
          ? 'phase'
          : null
      return {
        path: '/app/story',
        query: source && data.recordId ? { source, sourceId: data.recordId } : {}
      }
    }
    return { path: '/app' }
  }

  async function openReminderDestination(data: ReminderNotificationData) {
    const { data: sessionResult } = await supabase.auth.getSession()
    if (!sessionResult.session) {
      pendingReminder.value = data
      await router.push('/native-launch')
      return
    }
    pendingReminder.value = null
    await router.push(reminderRoute(data))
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
    lastPushRefreshAt = Date.now()
    void native.registerPushIfAlreadyPermitted()
  }

  const stopAuthenticatedPushWatch = watch(
    () => (supabaseUser.value as { id?: string; sub?: string } | null)?.id
      || (supabaseUser.value as { id?: string; sub?: string } | null)?.sub
      || null,
    (userId, previousUserId) => {
      if (!userId) return
      if (userId !== previousUserId) void native.registerPushIfAlreadyPermitted()
      if (pendingReminder.value) void openReminderDestination(pendingReminder.value)
    }
  )

  const appStateHandle = await App.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) {
      clearResumeRefreshTimer()
      return
    }

    todayKey.value = resolveTodayKey()
    void preferences.refresh()
    void native.syncStatusBarStyle()
    if (Date.now() - lastPushRefreshAt >= PUSH_RESUME_REFRESH_INTERVAL_MS) {
      lastPushRefreshAt = Date.now()
      void native.registerPushIfAlreadyPermitted()
    }
    if (router.currentRoute.value.path === '/app') {
      scheduleResumeRefresh()
    }
  })
  listenerHandles.push(appStateHandle)

  const nuxtApp = useNuxtApp()
  nuxtApp.hook('app:beforeMount', () => {
    window.addEventListener('beforeunload', () => {
      stopStatusBarThemeWatch()
      stopAuthenticatedPushWatch()
      for (const handle of listenerHandles) {
        void handle.remove()
      }
    }, { once: true })
  })
})
