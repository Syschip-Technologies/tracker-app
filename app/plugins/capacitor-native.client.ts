import { App } from '@capacitor/app'
import type {
  NotificationActionPerformedEvent,
  NotificationReceivedEvent,
  TokenReceivedEvent
} from '@capacitor-firebase/messaging'
import { todayKey as resolveTodayKey } from '~/utils/dates'
import {
  reminderNotificationDataSchema,
  type ReminderNotificationData
} from '~~/lib/domain/reminders'

const PUSH_RESUME_REFRESH_INTERVAL_MS = 15 * 60_000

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
  const supabaseUser = useSupabaseUser()
  const pendingReminder = useState<ReminderNotificationData | null>('native.pending-reminder-navigation', () => null)
  const listenerHandles: Array<{ remove: () => Promise<void> }> = []
  let resumeRefreshTimer: number | null = null
  let disposed = false
  let optionalSetupTimer: ReturnType<typeof setTimeout> | null = null
  let lastPushRefreshAt = 0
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
    const { FirebaseMessaging } = await import('~~/app/utils/nativeFirebaseMessaging')
    const tokenHandle = await FirebaseMessaging.addListener('tokenReceived', ({ token }: TokenReceivedEvent) => {
      void native.registerRefreshedPushToken(token)
    })
    const receivedHandle = await FirebaseMessaging.addListener('notificationReceived', (event: NotificationReceivedEvent) => {
      toast.add({
        title: event.notification?.title || 'Notification received',
        description: event.notification?.body || undefined,
        color: 'primary',
        icon: 'i-lucide-bell'
      })
    })
    const actionHandle = await FirebaseMessaging.addListener('notificationActionPerformed', (event: NotificationActionPerformedEvent) => {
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
          const handles = await setupPushNotificationListeners()
          handles.forEach(retainHandle)
          lastPushRefreshAt = Date.now()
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
    if (Date.now() - lastPushRefreshAt >= PUSH_RESUME_REFRESH_INTERVAL_MS) {
      lastPushRefreshAt = Date.now()
      void native.registerPushIfAlreadyPermitted()
    }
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
    stopAuthenticatedPushWatch()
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
