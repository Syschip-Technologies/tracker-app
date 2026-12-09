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
  setPageScrollIndicator: (options: { visible: boolean }) => Promise<void>
  /** Android: opens a play.google.com link in the Play Store app (falls back to any handler without Play). */
  openPlayStore: (options: { url: string }) => Promise<void>
}

const nativeConfigPlugin = registerPlugin<NativeConfigPlugin>('AllMyDaysNativeConfig')

/** Opens a Play Store link in the Play Store app. Builds without the native method (before build 4) reject, so the
 * caller falls back to plain navigation. */
export function openPlayStoreLink(url: string) {
  return nativeConfigPlugin.openPlayStore({ url })
}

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
  // iOS applies it here as -webkit-text-size-adjust, an absolute percentage read natively (a value derived from adjusted
  // DOM text would compound on every resume). WebKit scales the root font size with it, so rem-based spacing and icons
  // follow too (measured 2026-10-16: 112% gives a 17.92px root); px geometry, such as the splash, stays fixed.
  const applyTextScale = async () => {
    if (!isNative() || getCapacitorNativePlatform() !== 'ios') return
    const scale = await nativeConfigPlugin.getTextScale().catch(() => null)
    // Smaller Dynamic Type sizes are honoured down to 85%; the accessibility sizes are capped where layouts hold.
    const dynamicType = Math.min(1.6, Math.max(0.85, scale?.dynamicType || 1))
    document.documentElement.style.setProperty('-webkit-text-size-adjust', `${Math.round(dynamicType * 100)}%`)
  }

  // iOS draws the page scroll indicator natively, beyond CSS scrollbar rules; Android needs no call.
  const setPageScrollIndicator = async (visible: boolean) => {
    if (!isNative() || getCapacitorNativePlatform() !== 'ios') return
    await nativeConfigPlugin.setPageScrollIndicator({ visible }).catch(() => undefined)
  }

  const attachSafeAreaClass = () => {
    if (!isNative()) return
    const platform = getCapacitorNativePlatform()
    document.documentElement.classList.add('is-capacitor-native')
    if (platform !== 'unknown') {
      document.documentElement.classList.add(`is-capacitor-${platform}`)
    }
  }

  // iOS resize None leaves WebKit unaware of the keyboard, so a focused field it covers is scrolled up: through its
  // scroll containers first (a lifted surface's field is usually clear already), then the page, which keeps
  // --native-keyboard-inset of room at the bottom while the keyboard is open (main.css). A field in a sheet or modal
  // never scrolls the page behind it. Android needs none of this: its visual viewport shrinks and keeps focus in view.
  const revealFocusedField = () => {
    const field = document.activeElement
    const keyboardHeight = keyboard.value.height
    if (!keyboardHeight || !(field instanceof HTMLElement) || !field.matches('input, textarea, select, [contenteditable="true"]')) return
    let remaining = field.getBoundingClientRect().bottom + 16 - (window.innerHeight - keyboardHeight)
    let inOverlay = false
    for (let node = field.parentElement; node && remaining > 0; node = node.parentElement) {
      const { overflowY, position } = getComputedStyle(node)
      if (position === 'fixed') inOverlay = true
      if (overflowY !== 'auto' && overflowY !== 'scroll') continue
      const step = Math.min(remaining, node.scrollHeight - node.clientHeight - node.scrollTop)
      if (step <= 0) continue
      node.scrollBy({ top: step, behavior: 'smooth' })
      remaining -= step
    }
    if (remaining > 0 && !inOverlay) window.scrollBy({ top: remaining, behavior: 'smooth' })
  }

  // iOS only: the keyboard plugin overrides WebKit's CSS-driven appearance, so dark-only surfaces (auth) set it
  // explicitly and restore 'default' (the app policy from setupKeyboard) when they unmount.
  const setKeyboardStyle = async (style: 'dark' | 'default') => {
    if (!isNative() || getCapacitorNativePlatform() !== 'ios') return
    const { Keyboard, KeyboardStyle } = await import('@capacitor/keyboard')
    await Keyboard.setStyle({ style: style === 'dark' ? KeyboardStyle.Dark : KeyboardStyle.Default }).catch(() => undefined)
  }

  const setupKeyboard = async () => {
    if (!isNative()) return []

    const { Keyboard, KeyboardResize, KeyboardStyle } = await import('@capacitor/keyboard')
    const ios = getCapacitorNativePlatform() === 'ios'
    if (ios) {
      // None: the keyboard floats over the full-height web view (its rounded corners show the app, not the window).
      // Surfaces that own a keyboard state (sheets, drawers, fullscreen editors) lift by --native-keyboard-inset;
      // pages get that much room at the bottom so a covered field can be scrolled above it. Android's web view
      // shrinks its visual viewport itself, so its inset stays 0.
      await Keyboard.setResizeMode({ mode: KeyboardResize.None }).catch(() => undefined)
      await Keyboard.setStyle({ style: KeyboardStyle.Default }).catch(() => undefined)
    }

    const root = document.documentElement
    const handles = await Promise.all([
      Keyboard.addListener('keyboardWillShow', (info) => {
        keyboard.value = { visible: true, height: Math.max(0, info.keyboardHeight || 0) }
        root.style.setProperty('--native-keyboard-height', `${keyboard.value.height}px`)
        root.classList.add('native-keyboard-open')
      }),
      Keyboard.addListener('keyboardDidShow', () => {
        if (ios) revealFocusedField()
      }),
      Keyboard.addListener('keyboardWillHide', () => {
        keyboard.value = defaultKeyboardState()
        root.style.setProperty('--native-keyboard-height', '0px')
        root.classList.remove('native-keyboard-open')
      })
    ])
    if (!ios) return handles

    // Moving to another field (email -> password) keeps the keyboard open, so no keyboard event fires for it.
    const onFocusIn = () => {
      if (keyboard.value.visible) requestAnimationFrame(revealFocusedField)
    }
    document.addEventListener('focusin', onFocusIn)
    return [...handles, { remove: async () => document.removeEventListener('focusin', onFocusIn) }]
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

  // Below Android 13 the Firebase plugin reports "granted" even when the app's notifications are off in system
  // settings; Android's own switch (areNotificationsEnabled, read by LocalNotifications there) decides.
  const androidNotificationsBlocked = async () => {
    if (getCapacitorNativePlatform() !== 'android') return false
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    const permission = await LocalNotifications.checkPermissions().catch(() => null)
    return permission?.display === 'denied'
  }

  const checkPushPermissions = async () => {
    if (!isNative() || !(await isPushNotificationsConfigured())) {
      return { receive: 'denied' } as const
    }

    const { FirebaseMessaging } = await import('~~/app/utils/nativeFirebaseMessaging')
    const permission = await FirebaseMessaging.checkPermissions()
    if (permission.receive === 'granted' && await androidNotificationsBlocked()) return { receive: 'denied' } as const
    return permission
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

  /** Sign-out: photo and video URLs signed for this session stop working on the server (K28). */
  const revokeMediaAccess = async (authorizationToken?: string | null) => {
    if (!isNative()) return
    await api.fetchApi('/api/media/access/revoke', {
      method: 'POST',
      headers: authorizationToken ? { Authorization: `Bearer ${authorizationToken}` } : undefined
    }).catch(() => console.warn('[native] media_access_revoke_failed'))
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
    const requested = await FirebaseMessaging.requestPermissions()
    const receive = requested.receive === 'granted' && await androidNotificationsBlocked() ? 'denied' : requested.receive
    useAnalytics().capture('notification_permission_result', {
      platform: getCapacitorNativePlatform(),
      result: receive === 'granted' ? 'granted' : receive === 'denied' ? 'denied' : 'unknown'
    })
    if (receive !== 'granted') {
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
    setPageScrollIndicator,
    configureStatusBar,
    setStatusBarStyleForSurface,
    setKeyboardStyle,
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
    revokeDeviceToken,
    revokeMediaAccess
  }
}
