import { App } from '@capacitor/app'

export default defineNuxtPlugin(async () => {
  if (!isCapacitorNativeRuntime()) {
    return
  }

  const native = useNativeCapabilities()
  const router = useRouter()
  const supabase = useSupabaseClient()
  const homeData = useHomeData()
  const todayKey = useTodayKeyState()
  const listenerHandles: Array<{ remove: () => Promise<void> }> = []

  native.attachSafeAreaClass()
  await native.configureStatusBar()
  listenerHandles.push(...await native.setupKeyboard())
  const networkHandle = await native.setupNetwork()
  if (networkHandle) {
    listenerHandles.push(networkHandle)
  }
  await native.hideSplashWhenReady()
  void native.registerPushIfAlreadyPermitted()

  const appStateHandle = await App.addListener('appStateChange', async ({ isActive }) => {
    if (!isActive || router.currentRoute.value.path !== '/app') {
      return
    }

    try {
      const { data } = await supabase.auth.getSession()
      if (!data.session) {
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
  })
  listenerHandles.push(appStateHandle)

  const nuxtApp = useNuxtApp()
  nuxtApp.hook('app:beforeMount', () => {
    window.addEventListener('beforeunload', () => {
      for (const handle of listenerHandles) {
        void handle.remove()
      }
    }, { once: true })
  })
})
