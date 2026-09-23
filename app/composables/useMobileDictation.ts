import { Capacitor } from '@capacitor/core'
import { effectScope, onMounted, watch, type Ref } from 'vue'
import type { DictationProvider } from '~/utils/mobileDictation'
import { createMobileDictationController, preferredSpeechLocales } from '~/utils/mobileDictation'
import { getCapacitorNativePlatform, isCapacitorNativeRuntime } from '~/utils/capacitorRuntime'

async function nativeSpeechProvider(): Promise<DictationProvider> {
  if (!isCapacitorNativeRuntime() || !Capacitor.isPluginAvailable('SpeechRecognition')) throw { code: 'UNAVAILABLE' }
  const { SpeechRecognition: plugin } = await import('@capgo/capacitor-speech-recognition')
  // Do not return the proxy: Capacitor synthesizes `then` on property access.
  return {
    available: () => plugin.available(),
    checkPermissions: () => plugin.checkPermissions(),
    requestPermissions: () => plugin.requestPermissions(),
    getSupportedLanguages: () => plugin.getSupportedLanguages(),
    start: options => plugin.start(options),
    stop: () => plugin.stop(),
    forceStop: options => plugin.forceStop(options),
    addListener: plugin.addListener.bind(plugin) as DictationProvider['addListener']
  }
}

export function useMobileDictation() {
  if (!isCapacitorNativeRuntime()) return null
  const app = useNuxtApp() as ReturnType<typeof useNuxtApp> & {
    _mobileDictation?: ReturnType<typeof createMobileDictationController>
    _dictationLanguage?: Ref<string>
  }
  if (app._mobileDictation) return app._mobileDictation
  const user = useSupabaseUser()
  const ownerId = () => {
    const value = user.value as { id?: string; sub?: string } | null
    return value?.sub || value?.id || null
  }
  const analytics = useAnalytics()
  let nativeActive = true
  let disposed = false
  let appStateHandle: { remove: () => Promise<void> } | null = null
  const controller = createMobileDictationController({
    provider: nativeSpeechProvider,
    lease: useMobileMicrophoneLease(),
    ownerId,
    foreground: () => nativeActive && document.visibilityState !== 'hidden',
    now: Date.now,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    platform: getCapacitorNativePlatform(),
    capture: (event, properties) => { app.runWithContext(() => analytics.capture(event, properties)) }
  })
  app._mobileDictation = controller
  const scope = effectScope(true)
  scope.run(() => watch(user, (current, previous) => {
    const prior = previous as { id?: string; sub?: string } | null
    const next = current as { id?: string; sub?: string } | null
    if ((prior?.sub || prior?.id) && (prior?.sub || prior?.id) !== (next?.sub || next?.id)) {
      controller.invalidateOwner()
      if (app._dictationLanguage) app._dictationLanguage.value = 'device'
    }
  }, { flush: 'sync' }))
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      if (controller.state.phase === 'listening' || controller.state.phase === 'starting') void controller.interrupt()
    } else controller.foregroundSession()
  }
  onMounted(() => {
    document.addEventListener('visibilitychange', onVisibility)
    void import('@capacitor/app').then(({ App }) => App.addListener('appStateChange', ({ isActive }) => {
      nativeActive = isActive
      if (!isActive && (controller.state.phase === 'listening' || controller.state.phase === 'starting')) void controller.interrupt()
      if (isActive) controller.foregroundSession()
    })).then(handle => {
      if (disposed) void handle.remove().catch(() => undefined)
      else appStateHandle = handle
    }).catch(() => undefined)
  })
  app.vueApp.onUnmount(() => {
    disposed = true
    scope.stop()
    controller.invalidateOwner()
    document.removeEventListener('visibilitychange', onVisibility)
    void appStateHandle?.remove().catch(() => undefined)
  })
  return controller
}

export function deviceSpeechLocales() {
  if (!import.meta.client) return []
  return preferredSpeechLocales([...(navigator.languages ?? []), navigator.language])
}
