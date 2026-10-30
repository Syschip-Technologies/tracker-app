import { z } from 'zod'
import { requireUserId, disableCache } from '~~/server/utils/auth'
import { listHabitEntriesBulk } from '~~/server/db/repositories/habits'
import { dateKeySchema } from '~~/lib/domain/appData'
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody'

// A request-size bound, not a plan limit (Pro habits are unlimited); far beyond any real set of active habits.
const MAX_HABITS_PER_REQUEST = 1_000

const requestSchema = z.object({
  habitIds: z.array(z.string().trim().min(1)).min(1).max(MAX_HABITS_PER_REQUEST),
  from: dateKeySchema.optional(),
  to: dateKeySchema.optional()
}).superRefine((value, context) => {
  if (value.from && value.to && value.from > value.to) {
    context.addIssue({
      code: 'custom',
      path: ['from'],
      message: 'from must be on or before to'
    })
  }
})

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event)
  disableCache(event)
  const body = requestSchema.parse(await readBoundedJsonBody(event, 16 * 1024, 'Request is too large'))
  const habitIds = [...new Set(body.habitIds)]
  const { from, to } = body
  const entries = await listHabitEntriesBulk(userId, habitIds, { from, to })
  const grouped: Record<string, any[]> = {}
  entries.forEach((e) => {
    const key = e.habitId
    const bucket = grouped[key] ?? (grouped[key] = [])
    bucket.push(e)
  })
  return grouped
})
