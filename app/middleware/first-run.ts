import { storyFirstRunSchema } from '~~/lib/domain/storyIngestion'
import { LIFE_SETUP_WELCOME_PATH, firstRunLifeSetupSettled, settleFirstRunLifeSetup, useFirstRunLifeSetupAttempted } from '~/utils/firstRunLifeSetup'

// Bounded so an unreachable server never strands app entry; generous enough for a cold mobile connection.
const ELIGIBILITY_TIMEOUT_MS = 6000

// T0049: the first client entry of a session into a tab root (Today, Journal, Habits, Story) with no query
// asks once whether this account gets the one-time /app/welcome first run. Any tab root, not only /app:
// sign-up honours a leftover `redirect=` (e.g. /app/story from a signed-out visit), which must not skip it.
// Queries carry explicit intents (checkout return, upgrade, notifications) and are left alone, as are
// server-rendered entries so the page never flashes.
export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return
  const nuxtApp = useNuxtApp()
  if (nuxtApp.isHydrating && nuxtApp.payload.serverRendered) return
  if (Object.keys(to.query).length || to.hash) return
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
    // Answered: later tab changes this session do not ask again; a failed request is retried on the next entry.
    attempted.value = userId
    if (!result.eligible) {
      if (result.settled) settleFirstRunLifeSetup(userId)
      return
    }
  } catch {
    return
  }
  return navigateTo(LIFE_SETUP_WELCOME_PATH, { replace: true })
})
