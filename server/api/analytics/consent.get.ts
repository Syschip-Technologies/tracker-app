import { disableCache, requireUserId } from '~~/server/utils/auth'
import { getAnalyticsConsent } from '~~/server/db/repositories/analyticsConsent'

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false })
  disableCache(event)
  return { consent: await getAnalyticsConsent(userId) }
})
