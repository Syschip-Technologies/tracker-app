import { DEMO_MODE_COOKIE } from '~~/lib/constants/demo'

export default defineNuxtRouteMiddleware(async () => {
  const user = useSupabaseUser()
  const session = useSupabaseSession()
  const { ready: authBootstrapReady, waitUntilReady } = useAuthBootstrap()
  const nuxtApp = useNuxtApp()
  const demoFlag = useCookie<string | null>(DEMO_MODE_COOKIE)
  const expiresAt = Number(demoFlag.value ?? '')
  const isDemo = Number.isFinite(expiresAt) && expiresAt > Date.now()

  if (import.meta.client && !authBootstrapReady.value) {
    // The server already authorized this initial HTML. Revalidate in the
    // background without holding its hydration; native/client navigation waits.
    if (!isCapacitorNativeRuntime() && nuxtApp.isHydrating && user.value) {
      void waitUntilReady().then(() => {
        if (!user.value && !session.value && nuxtApp.$router.currentRoute.value.path.startsWith('/app')) {
          void nuxtApp.$router.replace('/login')
        }
      })
      return
    }
    if (!isDemo) await waitUntilReady()
  }

  if (!user.value && !session.value && !isDemo) {
    return navigateTo(isCapacitorNativeRuntime() ? '/native-launch' : '/login')
  }
})
