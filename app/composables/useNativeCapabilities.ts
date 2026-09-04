import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'

export type NativeNetworkState = {
  connected: boolean
  connectionType: 'wifi' | 'cellular' | 'none' | 'unknown'
}

export type NativeKeyboardState = {
  visible: boolean
  height: number
}

export type PushRegistrationResult =
  | { ok: true; token: string }
  | { ok: false; reason: 'not-native' | 'not-configured' | 'permission-denied' | 'registration-failed'; message?: string }

export type NativeHapticImpactStyle = 'light' | 'medium' | 'heavy'
export type NativeStatusBarSurfaceTone = 'light' | 'dark'

const DEVICE_ID_KEY = 'tracker.native.device.id.v1'
const PUSH_TOKEN_KEY = 'tracker.native.push.token.v1'
const DEVICE_ID_FALLBACK_KEY = 'tracker.native.device.id.fallback.v1'
// Launch/non-overlay fallbacks for the CSS header surfaces in main.css.
const ANDROID_STATUS_BAR_SURFACE = {
  light: '#ABC4FA',
  dark: '#214884'
} as const

type NativeConfigCapabilities = {
  pushNotificationsConfigured: boolean
}

type NativeConfigPlugin = {
  getCapabilities: () => Promise<NativeConfigCapabilities>
}

const nativeConfigPlugin = registerPlugin<NativeConfigPlugin>('AllMyDaysNativeConfig')

const defaultNetworkState = (): NativeNetworkState => ({
  connected: true,
  connectionType: 'unknown'
})

const defaultKeyboardState = (): NativeKeyboardState => ({
  visible: false,
  height: 0
})

function createDeviceId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `native-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

async function getNativeAppDeviceId() {
  if (!isCapacitorNativeRuntime()) {
    return null
  }

  const stored = await nativeSecureGet<string>(DEVICE_ID_KEY)
  if (typeof stored === 'string' && stored.length > 0) {
    return stored
  }

  let fallback: string | null = null
  try {
    fallback = localStorage.getItem(DEVICE_ID_FALLBACK_KEY)
  } catch {
    fallback = null
  }

  const next = fallback || createDeviceId()
  await nativeSecureSet(DEVICE_ID_KEY, next)
  try {
    localStorage.removeItem(DEVICE_ID_FALLBACK_KEY)
  } catch {
    // ignore unavailable storage
  }
  return next
}

export function useNativeCapabilities() {
  const network = useState<NativeNetworkState>('native.network.state', defaultNetworkState)
  const keyboard = useState<NativeKeyboardState>('native.keyboard.state', defaultKeyboardState)
  const pushConfigured = useState<boolean | null>('native.push.configured', () => null)
  const api = useAppApi()
  const colorMode = useColorMode()

  const isNative = () => isCapacitorNativeRuntime()

  const isPushNotificationsConfigured = async () => {
    if (!isNative()) return false
    if (getCapacitorNativePlatform() !== 'android') return true
    if (pushConfigured.value !== null) return pushConfigured.value

    try {
      const capabilities = await nativeConfigPlugin.getCapabilities()
      pushConfigured.value = capabilities.pushNotificationsConfigured === true
    } catch (error) {
      console.warn('[native] could not read native capabilities', error)
      pushConfigured.value = false
    }
    return pushConfigured.value
  }

  const setStatusBarStyleForSurface = async (surface: NativeStatusBarSurfaceTone) => {
    if (!isNative()) return

    const { StatusBar, Style } = await import('@capacitor/status-bar')
    // Capacitor's enum names describe the surface appearance: Style.Dark is
    // light content for a dark surface; Style.Light is the inverse.
    await StatusBar.setStyle({ style: surface === 'dark' ? Style.Dark : Style.Light }).catch(() => undefined)
  }

  const syncStatusBarStyle = async () => {
    if (!isNative()) return

    const dark = colorMode.value === 'dark'
    await setStatusBarStyleForSurface(dark ? 'dark' : 'light')
    if (getCapacitorNativePlatform() === 'android') {
      const { StatusBar } = await import('@capacitor/status-bar')
      await StatusBar.setBackgroundColor({
        color: dark ? ANDROID_STATUS_BAR_SURFACE.dark : ANDROID_STATUS_BAR_SURFACE.light
      }).catch(() => undefined)
    }
  }

  const configureStatusBar = async () => {
    if (!isNative()) return

    const { StatusBar } = await import('@capacitor/status-bar')
    await StatusBar.setOverlaysWebView({ overlay: true }).catch(() => undefined)
    await StatusBar.show().catch(() => undefined)
    // Showing a system bar can restore the platform foreground appearance.
    // Apply app theme contrast last so resumed/restored bars cannot retain it.
    await syncStatusBarStyle()
  }

  const hideSplashWhenReady = async () => {
    if (!isNative()) return
    const { SplashScreen } = await import('@capacitor/splash-screen')
    await nextTick()
    window.requestAnimationFrame(() => {
      void SplashScreen.hide().catch(() => undefined)
    })
  }

  const attachSafeAreaClass = () => {
    if (!isNative()) return
    const platform = getCapacitorNativePlatform()
    document.documentElement.classList.add('is-capacitor-native')
    if (platform !== 'unknown') {
      document.documentElement.classList.add(`is-capacitor-${platform}`)
    }
  }

  const setupKeyboard = async () => {
    if (!isNative()) return []

    const { Keyboard, KeyboardResize, KeyboardStyle } = await import('@capacitor/keyboard')
    if (getCapacitorNativePlatform() === 'ios') {
      await Keyboard.setResizeMode({ mode: KeyboardResize.Body }).catch(() => undefined)
      await Keyboard.setStyle({ style: KeyboardStyle.Default }).catch(() => undefined)
    }

    const handles = await Promise.all([
      Keyboard.addListener('keyboardWillShow', (info) => {
        keyboard.value = { visible: true, height: Math.max(0, info.keyboardHeight || 0) }
        document.documentElement.style.setProperty('--native-keyboard-height', `${keyboard.value.height}px`)
      }),
      Keyboard.addListener('keyboardWillHide', () => {
        keyboard.value = defaultKeyboardState()
        document.documentElement.style.setProperty('--native-keyboard-height', '0px')
      })
    ])

    return handles
  }

  const setupNetwork = async () => {
    if (!isNative()) return null

    const { Network } = await import('@capacitor/network')
    network.value = await Network.getStatus()
    return await Network.addListener('networkStatusChange', (status) => {
      network.value = status
    })
  }

  const selection = async () => {
    if (!isNative()) return
    const { Haptics } = await import('@capacitor/haptics')
    await Haptics.selectionStart().catch(() => undefined)
    await Haptics.selectionChanged().catch(() => undefined)
    await Haptics.selectionEnd().catch(() => undefined)
  }

  const impact = async (style: NativeHapticImpactStyle = 'light') => {
    if (!isNative()) return
    const { Haptics, ImpactStyle } = await import('@capacitor/haptics')
    const resolvedStyle = style === 'heavy'
      ? ImpactStyle.Heavy
      : style === 'medium'
        ? ImpactStyle.Medium
        : ImpactStyle.Light
    await Haptics.impact({ style: resolvedStyle }).catch(() => undefined)
  }

  const notify = async (type: 'success' | 'warning' | 'error') => {
    if (!isNative()) return
    const { Haptics, NotificationType } = await import('@capacitor/haptics')
    const resolvedType = type === 'success'
      ? NotificationType.Success
      : type === 'warning'
        ? NotificationType.Warning
        : NotificationType.Error
    await Haptics.notification({ type: resolvedType }).catch(() => undefined)
  }

  const checkCameraPermissions = async () => {
    if (!isNative()) {
      return { camera: 'granted', photos: 'granted' } as const
    }

    const { Camera } = await import('@capacitor/camera')
    return await Camera.checkPermissions()
  }

  const checkLocalNotificationPermissions = async () => {
    if (!isNative()) {
      return { display: 'denied' } as const
    }

    const { LocalNotifications } = await import('@capacitor/local-notifications')
    return await LocalNotifications.checkPermissions()
  }

  const checkPushPermissions = async () => {
    if (!isNative() || !(await isPushNotificationsConfigured())) {
      return { receive: 'denied' } as const
    }

    const { PushNotifications } = await import('@capacitor/push-notifications')
    return await PushNotifications.checkPermissions()
  }

  const registerDeviceToken = async (token: string) => {
    const deviceId = await getNativeAppDeviceId()
    if (!deviceId) return

    await nativeSecureSet(PUSH_TOKEN_KEY, token)
    await api.fetchApi('/api/native/push-token', {
      method: 'POST',
      body: {
        deviceId,
        fcmToken: token,
        platform: getCapacitorNativePlatform(),
        provider: 'fcm'
      }
    })
  }

  const revokeDeviceToken = async (authorizationToken?: string | null) => {
    if (!isNative()) return

    const deviceId = await getNativeAppDeviceId()
    const token = await nativeSecureGet<string>(PUSH_TOKEN_KEY)
    try {
      if (deviceId || token) {
        await api.fetchApi('/api/native/push-token', {
          method: 'DELETE',
          headers: authorizationToken
            ? { Authorization: `Bearer ${authorizationToken}` }
            : undefined,
          body: {
            deviceId,
            fcmToken: token
          }
        })
      }
    } catch (error) {
      console.warn('[native] failed to revoke push token', error)
    } finally {
      await nativeSecureRemove(PUSH_TOKEN_KEY)
      if (await isPushNotificationsConfigured()) {
        const { PushNotifications } = await import('@capacitor/push-notifications')
        await PushNotifications.unregister().catch(() => undefined)
      }
    }
  }

  const registerCurrentPushDevice = async (): Promise<PushRegistrationResult> => {
    if (!isNative()) {
      return { ok: false, reason: 'not-native' }
    }
    if (!(await isPushNotificationsConfigured())) {
      return {
        ok: false,
        reason: 'not-configured',
        message: 'Push notifications are not configured for this app build'
      }
    }

    const { PushNotifications } = await import('@capacitor/push-notifications')
    return await new Promise<PushRegistrationResult>((resolve) => {
      let settled = false
      let registrationHandle: PluginListenerHandle | null = null
      let errorHandle: PluginListenerHandle | null = null
      let timeout: ReturnType<typeof setTimeout> | null = null
      const finish = (result: PushRegistrationResult) => {
        if (settled) return
        settled = true
        if (timeout) {
          clearTimeout(timeout)
        }
        void registrationHandle?.remove()
        void errorHandle?.remove()
        resolve(result)
      }

      const registrationListener = PushNotifications.addListener('registration', (token) => {
        void registerDeviceToken(token.value)
          .then(() => finish({ ok: true, token: token.value }))
          .catch((error) => finish({
            ok: false,
            reason: 'registration-failed',
            message: String((error as any)?.message || error)
          }))
      })

      const errorListener = PushNotifications.addListener('registrationError', (error) => {
        finish({
          ok: false,
          reason: 'registration-failed',
          message: String(error?.error || 'Push registration failed')
        })
      })

      void Promise.all([registrationListener, errorListener]).then(([registration, registrationError]) => {
        registrationHandle = registration
        errorHandle = registrationError
        timeout = setTimeout(() => {
          finish({
            ok: false,
            reason: 'registration-failed',
            message: 'Push registration timed out'
          })
        }, 15_000)
        void PushNotifications.register().catch((error) => {
          finish({
            ok: false,
            reason: 'registration-failed',
            message: String((error as any)?.message || error)
          })
        })
      }).catch((error) => {
        finish({
          ok: false,
          reason: 'registration-failed',
          message: String((error as any)?.message || error)
        })
      })
    })
  }

  const requestAndRegisterPushDevice = async (): Promise<PushRegistrationResult> => {
    if (!isNative()) {
      return { ok: false, reason: 'not-native' }
    }
    if (!(await isPushNotificationsConfigured())) {
      return {
        ok: false,
        reason: 'not-configured',
        message: 'Push notifications are not configured for this app build'
      }
    }

    const { PushNotifications } = await import('@capacitor/push-notifications')
    const permission = await PushNotifications.requestPermissions()
    if (permission.receive !== 'granted') {
      return { ok: false, reason: 'permission-denied' }
    }

    return await registerCurrentPushDevice()
  }

  const registerPushIfAlreadyPermitted = async () => {
    if (!isNative() || !(await isPushNotificationsConfigured())) return

    const { PushNotifications } = await import('@capacitor/push-notifications')
    const permission = await PushNotifications.checkPermissions()
    if (permission.receive !== 'granted') {
      return
    }

    void registerCurrentPushDevice()
  }

  return {
    isNative,
    network: readonly(network),
    keyboard: readonly(keyboard),
    attachSafeAreaClass,
    configureStatusBar,
    setStatusBarStyleForSurface,
    syncStatusBarStyle,
    hideSplashWhenReady,
    setupKeyboard,
    setupNetwork,
    selection,
    impact,
    success: () => notify('success'),
    warning: () => notify('warning'),
    error: () => notify('error'),
    checkCameraPermissions,
    checkLocalNotificationPermissions,
    checkPushPermissions,
    isPushNotificationsConfigured,
    requestAndRegisterPushDevice,
    registerPushIfAlreadyPermitted,
    revokeDeviceToken
  }
}
