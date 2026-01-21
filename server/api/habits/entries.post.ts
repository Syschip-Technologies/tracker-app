import { readBody, createError } from 'h3'
import { requireUserId, disableCache } from '~~/server/utils/auth'
import { listHabitEntriesBulk } from '~~/server/database/repositories/habits'
import { buildHabitsEntriesCacheKey, HABIT_ENTRIES_CACHE_TTL_SECONDS, getCacheStorage } from '~~/server/utils/cache'

type CachedEntries = {
  payload: Record<string, any[]>
  storedAt: number
}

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
  const storage = getCacheStorage()
  const cacheKey = buildHabitsEntriesCacheKey(userId, habitIds, { from, to })
  const cached = await storage.getItem<CachedEntries>(cacheKey)
  const now = Date.now()

  if (cached && now - cached.storedAt < HABIT_ENTRIES_CACHE_TTL_SECONDS * 1000) {
    return cached.payload
  }

  const entries = await listHabitEntriesBulk(userId, habitIds, { from, to })
  const grouped: Record<string, any[]> = {}
  entries.forEach((e) => {
    grouped[e.habitId] ||= []
    grouped[e.habitId].push(e)
  })

  await storage.setItem(
    cacheKey,
    { payload: grouped, storedAt: now },
    { ttl: HABIT_ENTRIES_CACHE_TTL_SECONDS }
  )

  return grouped
})
