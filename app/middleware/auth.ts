import { DEMO_MODE_COOKIE } from '~~/lib/constants/demo'

export default defineNuxtRouteMiddleware(async () => {
  const user = useSupabaseUser()
  const { ready: authBootstrapReady } = useAuthBootstrap()
  const demoFlag = useCookie<string | null>(DEMO_MODE_COOKIE)
  const expiresAt = Number(demoFlag.value ?? '')
  const isDemo = Number.isFinite(expiresAt) && expiresAt > Date.now()

  if (import.meta.client && !authBootstrapReady.value) {
    return
  }

  if (import.meta.client && !user.value && !isDemo) {
    try {
      const supabase = useSupabaseClient()
      const { data } = await supabase.auth.getSession()
      if (data?.session?.user) {
        return
      }
    } catch {
      // Fall through to the normal login redirect only after direct session resolution fails.
    }
  }

  if (!user.value && !isDemo) {
    return navigateTo('/login')
  }
})
