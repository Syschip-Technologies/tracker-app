export default defineNuxtRouteMiddleware((to) => {
  const user = useSupabaseUser()
  const session = useSupabaseSession()
  const {
    ready: authBootstrapReady,
    resolving: authResolving,
    ssrPending
  } = useAuthBootstrap()
  const redirectTarget = sanitizeAuthRedirect(to.query.redirect)
  // useSignOut navigates here before clearing the session; let it through.
  const signingOut = useState<boolean>('auth.signing-out', () => false)

  if ((user.value || session.value) && !signingOut.value) {
    authBootstrapReady.value = true
    authResolving.value = false
    if (import.meta.server || !useNuxtApp().isHydrating) {
      ssrPending.value = false
    }
    return navigateTo(redirectTarget, { replace: true })
  }

  if (import.meta.server) {
    const hasAuthCookie = hasSupabaseAuthCookie()
    authBootstrapReady.value = !hasAuthCookie
    authResolving.value = hasAuthCookie
    ssrPending.value = hasAuthCookie
    return
  }

  if (!authBootstrapReady.value) {
    authResolving.value = true
    return
  }

  authResolving.value = false
  if (!useNuxtApp().isHydrating) {
    ssrPending.value = false
  }
})
