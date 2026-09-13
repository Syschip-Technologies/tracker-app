import { defineEventHandler } from 'h3'
import { getWeeklyReviewNotificationEligibility } from '~~/server/db/repositories/weeklyReviews'
import { disableCache, requireUserId } from '~~/server/utils/auth'

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event)
  const summary = await getWeeklyReviewNotificationEligibility(userId, new Date(), { materialize: false })
  disableCache(event)
  return { summary }
})
