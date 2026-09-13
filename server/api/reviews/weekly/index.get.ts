import { defineEventHandler, getQuery } from 'h3'
import { getWeeklyReview } from '~~/server/db/repositories/weeklyReviews'
import { disableCache, isDemoRequest, requireUserId } from '~~/server/utils/auth'
import { enqueueBillingAnalytics } from '~~/server/db/repositories/billingAnalytics'
import { captureNotificationAttributedAction } from '~~/server/db/repositories/retentionActivity'

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event)
  const demo = await isDemoRequest(event)
  const query = getQuery(event)
  const peek = query.peek === '1' || demo
  const review = await getWeeklyReview(userId, {
    weekStart: typeof query.weekStart === 'string' ? query.weekStart : null,
    markViewed: !peek,
    materialize: !peek
  })
  if (!peek) await Promise.allSettled([
    enqueueBillingAnalytics(userId, 'weekly_review_viewed', `weekly-review-viewed:${userId}:${review.weekStart}`, {
      review_activity_band: review.facts.activeDays == null ? 'unknown'
        : review.facts.activeDays < 2 ? '0-1' : review.facts.activeDays < 4 ? '2-3' : '4-7',
      review_count_band: review.chronology.length === 0 ? '0' : review.chronology.length <= 3 ? '1-3' : '4-10'
    }),
    captureNotificationAttributedAction(userId, 'review_view')
  ])
  disableCache(event)
  return { review }
})
