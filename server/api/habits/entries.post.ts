import { readBody, createError } from 'h3'
import { requireUserId, disableCache } from '~~/server/utils/auth'
import { listHabitEntriesBulk } from '~~/server/db/repositories/habits'

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event)
  disableCache(event)
  const body = await readBody(event)
  const habitIds = Array.isArray(body?.habitIds) ? body.habitIds.filter((v: any) => typeof v === 'string' && v.length > 0) : []
  if (!habitIds.length) {
    throw createError({ statusCode: 400, statusMessage: 'habitIds required' })
  }
  const from = typeof body?.from === 'string' ? body.from : undefined
  const to = typeof body?.to === 'string' ? body.to : undefined
  const entries = await listHabitEntriesBulk(userId, habitIds, { from, to })
  const grouped: Record<string, any[]> = {}
  entries.forEach((e) => {
    const key = e.habitId
    const bucket = grouped[key] ?? (grouped[key] = [])
    bucket.push(e)
  })
  return grouped
})
