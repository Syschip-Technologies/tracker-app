import { defineEventHandler, readBody } from 'h3'
import { saveWeeklyReviewReflectionSchema } from '~~/lib/domain/weeklyReview'
import { saveWeeklyReviewReflection } from '~~/server/db/repositories/weeklyReviews'
import { captureNotificationAttributedAction, recordRetentionActivityAfterCommit } from '~~/server/db/repositories/retentionActivity'
import { disableCache, requireUserId } from '~~/server/utils/auth'
import { enqueueBillingAnalytics } from '~~/server/db/repositories/billingAnalytics'

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false })
  const review = await saveWeeklyReviewReflection(userId, saveWeeklyReviewReflectionSchema.parse(await readBody(event)))
  await Promise.allSettled([
    recordRetentionActivityAfterCommit(userId, { foreground: true }),
    enqueueBillingAnalytics(userId, 'weekly_reflection_saved', `weekly-reflection:${userId}:${review.weekStart}:${review.reflection?.revision ?? 0}`, {
      review_count_band: review.chronology.length === 0 ? '0' : review.chronology.length <= 3 ? '1-3' : '4-10'
    }),
    captureNotificationAttributedAction(userId, 'reflection_save')
  ])
  disableCache(event)
  return { review }
})
