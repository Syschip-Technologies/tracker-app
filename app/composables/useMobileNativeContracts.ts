import type { PluginListenerHandle } from '@capacitor/core'
import type { NativeHapticImpactStyle, PushRegistrationResult } from './useNativeCapabilities'
import { currentAccountClientEpoch } from '~/utils/accountDeletionClient'

type OfflineCaptureKind = 'today-journal' | 'today-status' | 'habit-tick'

export type OfflineCaptureItem = {
  id: string
  kind: OfflineCaptureKind
  payload: Record<string, unknown>
  createdAt: string
  attempts: number
}

type CaptureInput = {
  kind: OfflineCaptureKind
  payload: Record<string, unknown>
}

const OFFLINE_CAPTURE_QUEUE_KEY = 'tracker.mobile.offline.capture.queue.v1'

type StoredOfflineCaptureQueue = {
  ownerUserId: string
  items: OfflineCaptureItem[]
}

const createQueueItemId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `capture-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export const parseOwnedOfflineCaptureQueue = (raw: string | null, ownerUserId: string | null): OfflineCaptureItem[] => {
  if (!raw || !ownerUserId) return []
  try {
    const parsed = JSON.parse(raw) as Partial<StoredOfflineCaptureQueue>
    if (parsed?.ownerUserId !== ownerUserId || !Array.isArray(parsed.items)) return []
    return parsed.items as OfflineCaptureItem[]
  } catch {
    return []
  }
}

const readStoredQueue = (ownerUserId: string | null): OfflineCaptureItem[] => {
  if (!import.meta.client) return []
  try {
    return parseOwnedOfflineCaptureQueue(localStorage.getItem(OFFLINE_CAPTURE_QUEUE_KEY), ownerUserId)
  } catch {
    return []
  }
}

const writeStoredQueue = (ownerUserId: string, items: OfflineCaptureItem[]) => {
  if (!import.meta.client || !ownerUserId) return
  try {
    localStorage.setItem(OFFLINE_CAPTURE_QUEUE_KEY, JSON.stringify({ ownerUserId, items } satisfies StoredOfflineCaptureQueue))
  } catch {
    // Storage exhaustion should not block the visible capture flow.
  }
}

export function useNativeNetworkState() {
  const native = useNativeCapabilities()
  const reconnectTick = useState('native.network.reconnectTick', () => 0)
  const wasOffline = useState('native.network.wasOffline', () => false)

  if (import.meta.client) {
    watch(
      () => native.network.value.connected,
      (connected) => {
        if (!connected) {
          wasOffline.value = true
          return
        }
        if (wasOffline.value) {
          reconnectTick.value += 1
          wasOffline.value = false
        }
      },
      { immediate: true }
    )
  }

  return {
    state: native.network,
    connected: computed(() => native.network.value.connected),
    connectionType: computed(() => native.network.value.connectionType),
    reconnectTick: readonly(reconnectTick)
  }
}

export function useNativeKeyboardState() {
  const native = useNativeCapabilities()

  return {
    state: native.keyboard,
    visible: computed(() => native.keyboard.value.visible),
    height: computed(() => native.keyboard.value.height),
    bottomInsetStyle: computed(() => ({
      paddingBottom: native.keyboard.value.visible
        ? `max(var(--native-safe-area-bottom), ${native.keyboard.value.height}px)`
        : 'var(--native-safe-area-bottom)'
    }))
  }
}

export function useNativeHaptics() {
  const native = useNativeCapabilities()

  return {
    selection: native.selection,
    impact: (style?: NativeHapticImpactStyle) => native.impact(style),
    success: native.success,
    warning: native.warning,
    error: native.error
  }
}

export function useNotificationPreferences() {
  const {
    notificationsEnabled,
    setNotificationsEnabled
  } = useUserPreferences()
  const native = useNativeCapabilities()

  const permission = useState<'prompt' | 'granted' | 'denied' | 'unknown'>('native.notifications.permission', () => 'unknown')

  const refreshPermission = async () => {
    const result = await native.checkPushPermissions()
    permission.value = result.receive === 'granted' || result.receive === 'denied' || result.receive === 'prompt'
      ? result.receive
      : 'unknown'
    return permission.value
  }

  return {
    enabled: notificationsEnabled,
    setEnabled: setNotificationsEnabled,
    permission: readonly(permission),
    disabledBySystem: computed(() => permission.value === 'denied'),
    refreshPermission
  }
}

export function usePushRegistration() {
  const native = useNativeCapabilities()
  const registering = useState('native.push.registering', () => false)
  const lastResult = useState<PushRegistrationResult | null>('native.push.lastResult', () => null)

  const refreshPermission = async () => await native.checkPushPermissions()

  const register = async () => {
    if (registering.value) return lastResult.value
    registering.value = true
    try {
      const result = await native.requestAndRegisterPushDevice()
      lastResult.value = result
      return result
    } finally {
      registering.value = false
    }
  }

  const registerIfPermitted = async () => {
    await native.registerPushIfAlreadyPermitted()
  }

  return {
    registering: readonly(registering),
    lastResult: readonly(lastResult),
    refreshPermission,
    register,
    registerIfPermitted,
    revoke: native.revokeDeviceToken
  }
}

export function useNativeLifecycle() {
  const active = useState('native.lifecycle.active', () => true)

  const onResume = async (callback: () => void | Promise<void>) => {
    if (!isCapacitorNativeRuntime()) {
      return () => undefined
    }

    const { App } = await import('@capacitor/app')
    const handle: PluginListenerHandle = await App.addListener('appStateChange', ({ isActive }) => {
      active.value = isActive
      if (isActive) {
        void callback()
      }
    })

    return () => {
      void handle.remove()
    }
  }

  return {
    active: readonly(active),
    onResume
  }
}

export function useOfflineCaptureQueue() {
  const user = useSupabaseUser()
  const currentUserId = () => {
    const current = user.value as { id?: string; sub?: string } | null
    return current?.id || current?.sub || null
  }
  const ownerUserId = currentUserId()
  const ownerEpoch = currentAccountClientEpoch()
  const queue = useState<OfflineCaptureItem[]>('mobile.offlineCapture.queue', () => [])
  const queueOwner = useState<string | null>('mobile.offlineCapture.queue.owner', () => null)
  if (queueOwner.value !== ownerUserId) {
    queue.value = readStoredQueue(ownerUserId)
    queueOwner.value = ownerUserId
  }

  const ownsCurrentAccount = () => Boolean(ownerUserId)
    && currentUserId() === ownerUserId
    && currentAccountClientEpoch() === ownerEpoch
    && queueOwner.value === ownerUserId
  const persist = () => {
    if (ownerUserId && ownsCurrentAccount()) writeStoredQueue(ownerUserId, queue.value)
  }

  const enqueue = (input: CaptureInput) => {
    if (!ownsCurrentAccount()) return null
    const item: OfflineCaptureItem = {
      id: createQueueItemId(),
      kind: input.kind,
      payload: input.payload,
      createdAt: new Date().toISOString(),
      attempts: 0
    }
    queue.value = [...queue.value, item]
    persist()
    return item
  }

  const remove = (id: string) => {
    if (!ownsCurrentAccount()) return
    queue.value = queue.value.filter((item) => item.id !== id)
    persist()
  }

  const markAttempted = (id: string) => {
    if (!ownsCurrentAccount()) return
    queue.value = queue.value.map((item) => item.id === id
      ? { ...item, attempts: item.attempts + 1 }
      : item)
    persist()
  }

  const clear = () => {
    if (!ownsCurrentAccount()) return
    queue.value = []
    persist()
  }

  return {
    queue: readonly(queue),
    pendingCount: computed(() => queue.value.length),
    enqueue,
    remove,
    markAttempted,
    clear
  }
}
