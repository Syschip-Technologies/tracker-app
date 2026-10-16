import { registerPlugin } from '@capacitor/core'

export type NativeNetworkState = {
  connected: boolean
  connectionType: 'wifi' | 'cellular' | 'none' | 'unknown'
}

export type NativeKeyboardState = {
  visible: boolean
  height: number
}

export type PushRegistrationResult =
  | { ok: true }
  | { ok: false; reason: 'not-native' | 'not-configured' | 'permission-denied' | 'signed-out' | 'account-changed' | 'registration-failed'; message?: string }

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
  notificationMediaVersion?: number
}

type NativeConfigPlugin = {
  getCapabilities: () => Promise<NativeConfigCapabilities>
  getTextScale: () => Promise<{ dynamicType: number }>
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
  const supabaseUser = useSupabaseUser()

  const activeUserId = () => {
    const user = supabaseUser.value as { id?: string; sub?: string } | null
    return user?.id || user?.sub || null
  }

  const isNative = () => isCapacitorNativeRuntime()

  const isPushNotificationsConfigured = async () => {
    if (!isNative()) return false
    if (getCapacitorNativePlatform() !== 'android') return true
    if (pushConfigured.value !== null) return pushConfigured.value

    try {
      const capabilities = await nativeConfigPlugin.getCapabilities()
      pushConfigured.value = capabilities.pushNotificationsConfigured === true
    } catch {
      console.warn('[native] capabilities_unavailable')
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

  // Type is designed once, in CSS px (docs/DESIGN.md "Type scale"). Android's WebView already scales text by the
  // system font size (its default text zoom, left untouched); iOS's WKWebView ignores Dynamic Type for px text, so
  // iOS applies it here to text only, as an absolute percentage read natively (a value derived from adjusted DOM
  // text would compound on every resume). Icons, spacing and layout keep their designed sizes on both platforms.
  const applyTextScale = async () => {
    if (!isNative() || getCapacitorNativePlatform() !== 'ios') return
    const scale = await nativeConfigPlugin.getTextScale().catch(() => null)
    // Smaller Dynamic Type sizes are honoured down to 85%; the accessibility sizes are capped where layouts hold.
    const dynamicType = Math.min(1.6, Math.max(0.85, scale?.dynamicType || 1))
    document.documentElement.style.setProperty('-webkit-text-size-adjust', `${Math.round(dynamicType * 100)}%`)
  }

  const attachSafeAreaClass = () => {
    if (!isNative()) return
    const platform = getCapacitorNativePlatform()
    document.documentElement.classList.add('is-capacitor-native')
    if (platform !== 'unknown') {
      document.documentElement.classList.add(`is-capacitor-${platform}`)
    }
  }

  // iOS resize None leaves WebKit unaware of the keyboard, so a focused field it covers is scrolled up inside its
  // own scroll container (a lifted surface's field is usually clear already).
  const revealFocusedField = (keyboardHeight: number) => {
    const field = document.activeElement
    if (!(field instanceof HTMLElement) || !field.matches('input, textarea, select, [contenteditable="true"]')) return
    const overlap = field.getBoundingClientRect().bottom + 16 - (window.innerHeight - keyboardHeight)
    if (overlap <= 0) return
    for (let node = field.parentElement; node; node = node.parentElement) {
      const { overflowY } = getComputedStyle(node)
      if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) {
        node.scrollBy({ top: overlap, behavior: 'smooth' })
        return
      }
    }
  }

  const setupKeyboard = async () => {
    if (!isNative()) return []

    const { Keyboard, KeyboardResize, KeyboardStyle } = await import('@capacitor/keyboard')
    const ios = getCapacitorNativePlatform() === 'ios'
    const root = document.documentElement
    const applyKeyboard = (height: number) => {
      keyboard.value = height > 0 ? { visible: true, height } : defaultKeyboardState()
      root.style.setProperty('--native-keyboard-height', `${height}px`)
      root.classList.toggle('native-keyboard-open', height > 0)
    }

    if (ios) {
      // None: the keyboard floats over the full-height web view (its rounded corners show the app, not the window).
      // Page content stays put under it; only surfaces that own a keyboard state (sheets, drawers, fullscreen
      // editors) lift by --native-keyboard-inset.
      await Keyboard.setResizeMode({ mode: KeyboardResize.None }).catch(() => undefined)
      await Keyboard.setStyle({ style: KeyboardStyle.Default }).catch(() => undefined)
      return await Promise.all([
        Keyboard.addListener('keyboardWillShow', info => applyKeyboard(Math.max(0, info.keyboardHeight || 0))),
        Keyboard.addListener('keyboardDidShow', () => revealFocusedField(keyboard.value.height)),
        Keyboard.addListener('keyboardWillHide', () => applyKeyboard(0))
      ])
    }

    // Android (edge-to-edge) keeps the layout viewport full height and shrinks only the visual viewport, and its
    // plugin events arrive once the keyboard is fully up. The covered strip is measured from the visual viewport
    // while the keyboard moves, so lifted surfaces track it and Chrome has no hidden field to scroll the page to.
    const viewport = window.visualViewport
    if (!viewport) return []
    let frame = 0
    const measure = () => {
      frame = 0
      const covered = Math.round(window.innerHeight - viewport.height - viewport.offsetTop)
      applyKeyboard(covered > 80 ? covered : 0)
    }
    const schedule = () => { frame ||= requestAnimationFrame(measure) }
    viewport.addEventListener('resize', schedule)
    viewport.addEventListener('scroll', schedule)
    const handles = [{
      remove: async () => {
        viewport.removeEventListener('resize', schedule)
        viewport.removeEventListener('scroll', schedule)
        if (frame) cancelAnimationFrame(frame)
      }
    }]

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

    const { FirebaseMessaging } = await import('~~/app/utils/nativeFirebaseMessaging')
    return await FirebaseMessaging.checkPermissions()
  }

  const registerDeviceToken = async (token: string, expectedUserId: string) => {
    const deviceId = await getNativeAppDeviceId()
    if (!deviceId) return
    // Read the installed binary, never an OTA web-bundle/app-version assertion.
    const capabilities = await nativeConfigPlugin.getCapabilities().catch(() => null)

    await api.fetchApi('/api/native/push-token', {
      method: 'POST',
      body: {
        expectedUserId,
        deviceId,
        fcmToken: token,
        platform: getCapacitorNativePlatform(),
        provider: 'fcm',
        routingVersion: 2,
        notificationMediaVersion: capabilities?.notificationMediaVersion === 1 ? 1 : 0
      }
    })
    if (activeUserId() !== expectedUserId) {
      throw new Error('push_account_changed')
    }
    await nativeSecureSet(PUSH_TOKEN_KEY, token)
  }

  const revokeDeviceToken = async (authorizationToken?: string | null) => {
    if (!isNative()) return

    const ownerAtStart = activeUserId()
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
    } catch {
      console.warn('[native] push_token_revoke_failed')
    } finally {
      const currentOwner = activeUserId()
      const currentToken = await nativeSecureGet<string>(PUSH_TOKEN_KEY)
      // A delayed logout cleanup must not delete a token that a newly signed-in
      // account has already rebound on this device.
      if (currentToken === token && (!currentOwner || currentOwner === ownerAtStart)) {
        await nativeSecureRemove(PUSH_TOKEN_KEY)
        if (await isPushNotificationsConfigured()) {
          const { FirebaseMessaging } = await import('~~/app/utils/nativeFirebaseMessaging')
          await FirebaseMessaging.deleteToken().catch(() => undefined)
        }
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

    const expectedUserId = activeUserId()
    if (!expectedUserId) {
      return { ok: false, reason: 'signed-out', message: 'Sign in before enabling notifications' }
    }

    try {
      const { FirebaseMessaging } = await import('~~/app/utils/nativeFirebaseMessaging')
      const result = await FirebaseMessaging.getToken()
      if (!result?.token) {
        return { ok: false, reason: 'registration-failed', message: 'No FCM token received' }
      }
      await registerDeviceToken(result.token, expectedUserId)
      return { ok: true }
    } catch (error: any) {
      if (activeUserId() !== expectedUserId || String(error?.message || '').includes('push_account_changed')) {
        return { ok: false, reason: 'account-changed', message: 'The signed-in account changed. Try again.' }
      }
      return {
        ok: false,
        reason: 'registration-failed',
        message: String(error?.message || error)
      }
    }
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

    const { FirebaseMessaging } = await import('~~/app/utils/nativeFirebaseMessaging')
    const permission = await FirebaseMessaging.requestPermissions()
    useAnalytics().capture('notification_permission_result', {
      platform: getCapacitorNativePlatform(),
      result: permission.receive === 'granted' ? 'granted' : permission.receive === 'denied' ? 'denied' : 'unknown'
    })
    if (permission.receive !== 'granted') {
      return { ok: false, reason: 'permission-denied' }
    }

    return await registerCurrentPushDevice()
  }

  const registerPushIfAlreadyPermitted = async () => {
    if (!isNative() || !(await isPushNotificationsConfigured())) return

    const { FirebaseMessaging } = await import('~~/app/utils/nativeFirebaseMessaging')
    const permission = await FirebaseMessaging.checkPermissions()
    if (permission.receive !== 'granted') {
      return
    }

    return await registerCurrentPushDevice()
  }

  const registerRefreshedPushToken = async (token: string) => {
    const expectedUserId = activeUserId()
    if (!expectedUserId || !token) return false
    try {
      await registerDeviceToken(token, expectedUserId)
      return true
    } catch {
      console.warn('[native] stale_push_refresh_ignored')
      return false
    }
  }

  return {
    isNative,
    network: readonly(network),
    keyboard: readonly(keyboard),
    attachSafeAreaClass,
    applyTextScale,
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
    registerRefreshedPushToken,
    revokeDeviceToken
  }
}
