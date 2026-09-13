import { createError, defineEventHandler, readBody } from 'h3'
import { z } from 'zod'
import { getWeeklyReview } from '~~/server/db/repositories/weeklyReviews'
import { recordRetentionSourceExposure } from '~~/server/db/repositories/retentionActivity'
import { localDateKey } from '~~/lib/domain/reminders'
import { disableCache, requireUserId } from '~~/server/utils/auth'

const bodySchema = z.object({
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sourceIdentity: z.string().min(1).max(300)
})

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false })
  const body = bodySchema.parse(await readBody(event))
  const review = await getWeeklyReview(userId, {
    weekStart: body.weekStart,
    markViewed: false,
    materialize: false
  })
  if (review.history?.sourceId !== body.sourceIdentity) {
    throw createError({ statusCode: 409, statusMessage: 'This history item is no longer active.' })
  }
  await recordRetentionSourceExposure(userId, {
    sourceIdentity: body.sourceIdentity,
    surface: 'review',
    exposedOn: localDateKey(new Date(), review.timezone)
  })
  disableCache(event)
  return { ok: true }
})
