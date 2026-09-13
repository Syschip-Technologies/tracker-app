import { App } from '@capacitor/app'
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
  const receivedToasts = useState<Set<string>>('native.received-reminder-toasts', () => new Set())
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
      const parsed = reminderNotificationDataSchema.safeParse(event.notification?.data)
      if (!parsed.success) return
      if (!observedOccurrences.value.has(parsed.data.occurrenceId)) {
        observedOccurrences.value.add(parsed.data.occurrenceId)
        void appApi.fetchApi(`/api/notifications/occurrences/${parsed.data.occurrenceId}/observe`, {
          method: 'POST', body: { event: 'received' }
        }).catch(() => { observedOccurrences.value.delete(parsed.data.occurrenceId) })
      }
      if (receivedToasts.value.has(parsed.data.occurrenceId)) return
      receivedToasts.value.add(parsed.data.occurrenceId)
      const expected = reminderRoute(parsed.data)
      const queryMatches = Object.entries(expected.query ?? {}).every(([key, value]) => (
        String(router.currentRoute.value.query[key] ?? '') === String(value)
      ))
      if (router.currentRoute.value.path === expected.path && queryMatches) return
      toast.add({
        title: event.notification?.title || 'Notification received',
        description: event.notification?.body || undefined,
        color: 'primary',
        icon: 'i-lucide-bell',
        actions: [{ label: 'Open', onClick: () => void openReminderDestination(parsed.data) }]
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
    if (data.kind === 'checkin') return { path: '/app' }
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
        query: data.recordId ? { habitId: data.recordId, date: data.date } : { date: data.date }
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
    if (data.destination === 'review' && data.weekStart) {
      return { path: '/app/review', query: { weekStart: data.weekStart } }
    }
    return { path: '/app' }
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
      }>(`/api/notifications/occurrences/${data.occurrenceId}`)
      if (!isCurrent()) return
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
      if (userId !== previousUserId) ownerGeneration += 1
      if (!userId) {
        pendingReminder.value = null
        observedOccurrences.value.clear()
        receivedToasts.value.clear()
        reportedOpenedOccurrences.value.clear()
        openedOccurrences.value.clear()
        return
      }
      if (previousUserId && userId !== previousUserId) {
        pendingReminder.value = null
        observedOccurrences.value.clear()
        receivedToasts.value.clear()
        reportedOpenedOccurrences.value.clear()
        openedOccurrences.value.clear()
      }
      if (userId !== previousUserId) void native.registerPushIfAlreadyPermitted()
      if (pendingReminder.value) void openReminderDestination(pendingReminder.value)
    },
    { flush: 'sync' }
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
