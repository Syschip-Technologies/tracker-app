import { readBody } from 'h3'
import { z } from 'zod'
import { requireUserId, disableCache } from '~~/server/utils/auth'
import { listHabitEntriesBulk } from '~~/server/db/repositories/habits'
import { dateKeySchema } from '~~/lib/domain/appData'

const requestSchema = z.object({
  habitIds: z.array(z.string().trim().min(1)).min(1),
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
  const body = requestSchema.parse(await readBody(event))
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
