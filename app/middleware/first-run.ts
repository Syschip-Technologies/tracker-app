import { storyFirstRunSchema } from '~~/lib/domain/storyIngestion'
import { firstRunLifeSetupSettled, settleFirstRunLifeSetup, useFirstRunLifeSetupAttempted } from '~/utils/firstRunLifeSetup'

const ELIGIBILITY_TIMEOUT_MS = 2500

// T0049: entering the default /app (no query, no explicit target) after signup opens the one-time
// Life Setup step on Story. Server-rendered entries are left alone so Today never flashes.
export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return
  const nuxtApp = useNuxtApp()
  if (nuxtApp.isHydrating && nuxtApp.payload.serverRendered) return
  if (to.path !== '/app' || Object.keys(to.query).length) return
  const supabaseUser = useSupabaseUser()
  const accountId = () => {
    const user = supabaseUser.value as { id?: string; sub?: string } | null
    return user?.id || user?.sub || null
  }
  const userId = accountId()
  const attempted = useFirstRunLifeSetupAttempted()
  if (!userId || attempted.value === userId || firstRunLifeSetupSettled(userId)) return
  try {
    const result = storyFirstRunSchema.parse(await useAppApi().fetchApi('/api/story/first-run', {
      signal: AbortSignal.timeout(ELIGIBILITY_TIMEOUT_MS), retry: 0
    }))
    // An account switch during the request must not apply this answer to the new account.
    if (accountId() !== userId) return
    if (!result.eligible) {
      if (result.settled) settleFirstRunLifeSetup(userId)
      return
    }
  } catch {
    return
  }
  attempted.value = userId
  return navigateTo({ path: '/app/story', query: { setup: 'first-run' } }, { replace: true })
})
