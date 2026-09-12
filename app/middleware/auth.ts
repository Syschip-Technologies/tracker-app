import { DEMO_MODE_COOKIE } from '~~/lib/constants/demo'

export default defineNuxtRouteMiddleware(async (to) => {
  const user = useSupabaseUser()
  const session = useSupabaseSession()
  const {
    ready: authBootstrapReady,
    resolving: authResolving,
    ssrPending,
    waitUntilReady
  } = useAuthBootstrap()
  const nuxtApp = useNuxtApp()
  const demoFlag = useCookie<string | null>(DEMO_MODE_COOKIE)
  const expiresAt = Number(demoFlag.value ?? '')
  const isDemo = Number.isFinite(expiresAt) && expiresAt > Date.now()
  const isAuthenticated = () => !!user.value || !!session.value || isDemo

  if (isAuthenticated()) {
    authBootstrapReady.value = true
    authResolving.value = false
    if (import.meta.server || !nuxtApp.isHydrating) {
      ssrPending.value = false
    }
    return
  }

  if (import.meta.server && hasSupabaseAuthCookie()) {
    authResolving.value = true
    ssrPending.value = true
    return
  }

  if (import.meta.client && !authBootstrapReady.value) {
    authResolving.value = true
    await waitUntilReady()
    if (isAuthenticated()) {
      authResolving.value = false
      ssrPending.value = false
      return
    }
  }

  authBootstrapReady.value = true
  authResolving.value = false
  ssrPending.value = false
  return navigateTo({
    path: isCapacitorNativeRuntime() ? '/native-launch' : '/login',
    query: { redirect: sanitizeAuthRedirect(to.fullPath) }
  })
})
