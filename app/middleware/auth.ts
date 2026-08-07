import { DEMO_MODE_COOKIE } from '~~/lib/constants/demo'

export default defineNuxtRouteMiddleware(() => {
  const user = useSupabaseUser()
  const session = useSupabaseSession()
  const { ready: authBootstrapReady } = useAuthBootstrap()
  const demoFlag = useCookie<string | null>(DEMO_MODE_COOKIE)
  const expiresAt = Number(demoFlag.value ?? '')
  const isDemo = Number.isFinite(expiresAt) && expiresAt > Date.now()

  if (import.meta.client && !authBootstrapReady.value) {
    return
  }

  if (!user.value && !session.value && !isDemo) {
    return navigateTo(isCapacitorNativeRuntime() ? '/native-launch' : '/login')
  }
})
