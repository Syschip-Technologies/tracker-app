import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import type {
  NotificationActionPerformedEvent,
  NotificationReceivedEvent,
  TokenReceivedEvent
} from '@capacitor-firebase/messaging'
import { todayKey as resolveTodayKey } from '~/utils/dates'
import { AccountClientOperationInvalidatedError, currentAccountClientEpoch } from '~/utils/accountDeletionClient'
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
  const appApi = useAppApi()
  const homeData = useHomeData()
  const preferences = useUserPreferences()
  const todayKey = useTodayKeyState()
  const supabaseUser = useSupabaseUser()
  const pendingReminder = useState<ReminderNotificationData | null>('native.pending-reminder-navigation', () => null)
  const observedOccurrences = useState<Set<string>>('native.observed-reminder-occurrences', () => new Set())
  const presentedOccurrences = useState<Set<string>>('native.presented-reminder-occurrences', () => new Set())
  const reportedOpenedOccurrences = useState<Set<string>>('native.reported-opened-reminder-occurrences', () => new Set())
  const openedOccurrences = useState<Set<string>>('native.opened-reminder-occurrences', () => new Set())
  const listenerHandles: Array<{ remove: () => Promise<void> }> = []
  let resumeRefreshTimer: number | null = null
  let disposed = false
  let optionalSetupTimer: ReturnType<typeof setTimeout> | null = null
  let lastPushRefreshAt = 0
  const openingOccurrences = new Map<string, Promise<void>>()
  let ownerGeneration = 0
  const currentOwner = () => String((supabaseUser.value as { id?: string; sub?: string } | null)?.id
    || (supabaseUser.value as { id?: string; sub?: string } | null)?.sub || '')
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
    } catch {
      console.warn('[capacitor] today_refresh_failed')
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
    const androidNotifications = Capacitor.getPlatform() === 'android'
      ? (await import('@capacitor/local-notifications')).LocalNotifications
      : null
    if (androidNotifications) {
      await androidNotifications.createChannel({
        id: 'reminders', name: 'Reminders', importance: 4, visibility: 0
      })
      retainHandle(await androidNotifications.addListener('localNotificationActionPerformed', (event) => {
        const parsed = reminderNotificationDataSchema.safeParse(event.notification.extra)
        if (parsed.success) void openReminderDestination(parsed.data)
      }))
    }
    const tokenHandle = await FirebaseMessaging.addListener('tokenReceived', ({ token }: TokenReceivedEvent) => {
      void native.registerRefreshedPushToken(token)
    })
    const receivedHandle = await FirebaseMessaging.addListener('notificationReceived', (event: NotificationReceivedEvent) => {
      const parsed = reminderNotificationDataSchema.safeParse(event.notification?.data)
      if (!parsed.success) return
      if (!observedOccurrences.value.has(parsed.data.occurrenceId)) {
        observedOccurrences.value.add(parsed.data.occurrenceId)
        void appApi.fetchApi(`/api/notifications/occurrences/${parsed.data.occurrenceId}/observe`, {
          method: 'POST', body: { event: 'received' }
        }).catch(() => { observedOccurrences.value.delete(parsed.data.occurrenceId) })
      }
      // iOS presents the remote notification natively via presentationOptions.
      // Android notification payloads reach this listener only in the foreground;
      // FCM displays them itself in the background, so do not mirror those pushes.
      if (!androidNotifications || !event.notification?.title
        || presentedOccurrences.value.has(parsed.data.occurrenceId)) return
      presentedOccurrences.value.add(parsed.data.occurrenceId)
      const generation = ownerGeneration
      void androidNotifications.schedule({
        notifications: [{
          id: (Number.parseInt(parsed.data.occurrenceId.replace(/-/g, '').slice(0, 8), 16) & 0x7fffffff) || 1,
          title: event.notification.title,
          body: event.notification.body || '',
          channelId: 'reminders',
          extra: parsed.data
        }]
      }).catch(() => {
        if (generation === ownerGeneration) presentedOccurrences.value.delete(parsed.data.occurrenceId)
        console.warn('[capacitor] foreground_notification_failed')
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

  function openReminderDestination(data: ReminderNotificationData) {
    const key = `${ownerGeneration}:${currentAccountClientEpoch()}:${currentOwner()}:${data.occurrenceId}`
    const active = openingOccurrences.get(key)
    if (active) return active
    const operation = resolveReminderDestination(data).finally(() => openingOccurrences.delete(key))
    openingOccurrences.set(key, operation)
    return operation
  }

  async function resolveReminderDestination(data: ReminderNotificationData) {
    const initialOwner = currentOwner()
    const initialEpoch = currentAccountClientEpoch()
    const initialGeneration = ownerGeneration
    const isCurrent = () => !disposed && currentOwner() === initialOwner
      && currentAccountClientEpoch() === initialEpoch && ownerGeneration === initialGeneration
    const session = await supabase.auth.getSession().catch(() => {
      if (isCurrent()) toast.add({ title: 'Could not open notification', description: 'Check your connection and try again.', color: 'error' })
      return null
    })
    if (!isCurrent() || !session) return
    const sessionResult = session.data
    if (!sessionResult.session) {
      pendingReminder.value = data
      await router.push('/native-launch')
      return
    }
    const operationOwner = sessionResult.session.user.id
    if (currentOwner() !== operationOwner) return
    pendingReminder.value = data
    if (!reportedOpenedOccurrences.value.has(data.occurrenceId)) {
      try {
        await appApi.fetchApi(`/api/notifications/occurrences/${data.occurrenceId}/observe`, {
          method: 'POST', body: { event: 'opened' }
        })
        if (!isCurrent()) return
        reportedOpenedOccurrences.value.add(data.occurrenceId)
      } catch (error) {
        if (!isCurrent()) return
        reportedOpenedOccurrences.value.delete(data.occurrenceId)
        if (!(error instanceof AccountClientOperationInvalidatedError) && currentOwner() === operationOwner) {
          toast.add({ title: 'Could not open notification', description: 'Check your connection and try again.', color: 'error' })
        }
        return
      }
    }
    if (!isCurrent() || openedOccurrences.value.has(data.occurrenceId)) return
    try {
      const resolved = await appApi.fetchApi<{
        target: { path: string; query?: Record<string, string> }
        unavailable: boolean
      }>(`/api/notifications/occurrences/${data.occurrenceId}`, { query: { forDate: todayKey.value } })
      if (!isCurrent()) return
      if (resolved.target.path === '/app') {
        await homeData.refresh({ forDate: todayKey.value, force: true, silent: true })
        if (!isCurrent()) return
      }
      pendingReminder.value = null
      await router.push(resolved.target)
      if (!isCurrent()) return
      openedOccurrences.value.add(data.occurrenceId)
      if (resolved.unavailable) toast.add({ title: 'This item is no longer available', color: 'neutral' })
    } catch (error: any) {
      if (!isCurrent()) return
      if (error instanceof AccountClientOperationInvalidatedError || currentOwner() !== operationOwner) {
        openedOccurrences.value.delete(data.occurrenceId)
        return
      }
      const status = Number(error?.statusCode ?? error?.status ?? error?.response?.status ?? 0)
      if (data.routeVersion === 1 && !status) {
        pendingReminder.value = null
        await router.push('/app')
        return
      }
      if (!status || status >= 500) {
        openedOccurrences.value.delete(data.occurrenceId)
        toast.add({ title: 'Could not open notification', description: 'Check your connection and try again.', color: 'error' })
        return
      }
      pendingReminder.value = null
    }
  }

  native.attachSafeAreaClass()
  // The splash stays up until the text scale is applied, so the first revealed frame has final text metrics.
  const chromeReady = Promise.all([
    native.applyTextScale(),
    native.configureStatusBar().catch(() => {
      console.warn('[capacitor] status_bar_setup_failed')
    })
  ])
  const stopStatusBarThemeWatch = watch(
    () => colorMode.value,
    () => void native.syncStatusBarStyle(),
    { flush: 'post' }
  )
  void native.setupKeyboard().then(handles => handles.forEach(retainHandle)).catch(() => {
    console.warn('[capacitor] keyboard_setup_failed')
  })

  const stopAuthenticatedPushWatch = watch(
    () => (supabaseUser.value as { id?: string; sub?: string } | null)?.id
      || (supabaseUser.value as { id?: string; sub?: string } | null)?.sub
      || null,
    (userId, previousUserId) => {
      if (userId !== previousUserId) ownerGeneration += 1
      if (!userId) {
        pendingReminder.value = null
        observedOccurrences.value.clear()
        presentedOccurrences.value.clear()
        reportedOpenedOccurrences.value.clear()
        openedOccurrences.value.clear()
        return
      }
      if (previousUserId && userId !== previousUserId) {
        pendingReminder.value = null
        observedOccurrences.value.clear()
        presentedOccurrences.value.clear()
        reportedOpenedOccurrences.value.clear()
        openedOccurrences.value.clear()
      }
      if (userId !== previousUserId) void native.registerPushIfAlreadyPermitted()
      if (pendingReminder.value) void openReminderDestination(pendingReminder.value)
    },
    { flush: 'sync' }
  )

  // The static launch splash fades once a finished page has painted with no loading AuthSplash holding it (that
  // splash releases it itself when its loading ends); a failed start releases it too, so it never stays over the app.
  const launchHolds = useLaunchSplashHolds()
  nuxtApp.hook('page:finish', () => releaseLaunchSplash(() => launchHolds.value === 0))
  nuxtApp.hook('app:error', () => releaseLaunchSplash())

  nuxtApp.hook('app:mounted', async () => {
    await chromeReady
    if (disposed) return
    await native.hideSplashWhenReady()
    optionalSetupTimer = setTimeout(() => {
      optionalSetupTimer = null
      void native.setupNetwork().then(handle => { if (handle) retainHandle(handle) }).catch(() => {
        console.warn('[capacitor] network_setup_failed')
      })
      void (async () => {
        if (await native.isPushNotificationsConfigured()) {
          if (disposed) return
          const handles = await setupPushNotificationListeners()
          handles.forEach(retainHandle)
          lastPushRefreshAt = Date.now()
          if (!disposed) void native.registerPushIfAlreadyPermitted()
        }
      })().catch(() => console.warn('[capacitor] push_setup_failed'))
    }, 500)
  })

  const appleSignIn = useAppleSignIn()
  const checkAppleCredential = () => {
    const owner = currentOwner()
    if (owner && getCapacitorNativePlatform() === 'ios') void appleSignIn.checkNativeCredential(owner)
  }
  checkAppleCredential()

  void App.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) {
      clearResumeRefreshTimer()
      return
    }

    checkAppleCredential()

    todayKey.value = resolveTodayKey()
    // Dynamic Type may have changed while the app was in the background.
    void native.applyTextScale()
    void preferences.refresh()
    void native.syncStatusBarStyle()
    if (Date.now() - lastPushRefreshAt >= PUSH_RESUME_REFRESH_INTERVAL_MS) {
      lastPushRefreshAt = Date.now()
      void native.registerPushIfAlreadyPermitted()
    }
    if (router.currentRoute.value.path === '/app') {
      scheduleResumeRefresh()
    }
  }).then(retainHandle).catch(() => console.warn('[capacitor] app_state_listener_failed'))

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
