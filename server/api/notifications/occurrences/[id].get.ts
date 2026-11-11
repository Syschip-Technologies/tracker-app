import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getQuery, getRouterParam } from 'h3'
import { dateKeySchema } from '~~/lib/domain/appData'
import { fetchResurfacingCard } from '~~/server/db/repositories/home'
import { reminderDestinationForSource, reminderOutboxPayloadSchema } from '~~/lib/domain/reminders'
import { getDb } from '~~/server/db/client'
import { days, habits, reminderDeliveryOutbox, storyEvents, storyPhases } from '~~/server/db/schema'
import { disableCache, requireUserId } from '~~/server/utils/auth'
import { accountTodayKey } from '~~/server/utils/accountToday'

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event)
  const id = getRouterParam(event, 'id')
  const row = id ? await getDb().select().from(reminderDeliveryOutbox).where(and(
    eq(reminderDeliveryOutbox.id, id), eq(reminderDeliveryOutbox.userId, userId)
  )).get() : null
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Notification is unavailable.' })
  let rawPayload: unknown = null
  try { rawPayload = JSON.parse(row.payload || '{}') } catch { rawPayload = null }
  const parsed = reminderOutboxPayloadSchema.safeParse(rawPayload)
  if (!parsed.success) throw createError({ statusCode: 410, statusMessage: 'Notification is unavailable.' })
  const payload = parsed.data
  const destination = reminderDestinationForSource(payload.sourceKind, payload.destination)
  disableCache(event)
  if (payload.kind === 'resurfacing' && payload.resurfacingKey) {
    const requestedDate = dateKeySchema.safeParse(getQuery(event).forDate)
    const forDate = requestedDate.success ? requestedDate.data : await accountTodayKey(userId)
    const card = await fetchResurfacingCard(userId, forDate)
    if (card?.resurfacingKey === payload.resurfacingKey) {
      return { occurrenceId: row.id, target: { path: '/app' }, unavailable: false }
    }
  }
  let unavailable = false
  let target: { path: string; query?: Record<string, string> }
  if (destination === 'journal') {
    const date = payload.targetDate ?? payload.localDate
    const exists = await getDb().select({ date: days.date }).from(days).where(and(eq(days.userId, userId), eq(days.date, date))).get()
    unavailable = !exists
    target = exists
      ? { path: '/app/journal', query: { entry: 'page', tab: payload.sourceKind === 'media-day' ? 'media' : 'journal', date } }
      : { path: '/app/journal' }
  } else if (destination === 'habits') {
    const recordId = payload.opaqueRecordId
    const owned = recordId ? await getDb().select({ id: habits.id, archivedAt: habits.archivedAt }).from(habits)
      .where(and(eq(habits.userId, userId), eq(habits.id, recordId))).get() : null
    const actionable = owned && !owned.archivedAt ? owned : null
    unavailable = Boolean(recordId && (!owned || (payload.sourceKind === 'habit-reminder' && !actionable)))
    target = actionable
      ? { path: '/app/habits', query: { habitId: actionable.id, date: payload.targetDate ?? payload.localDate } }
      : recordId
        ? { path: '/app/habits' }
        : { path: '/app/habits', query: { date: payload.targetDate ?? payload.localDate } }
  } else if (destination === 'story') {
    const recordId = payload.opaqueRecordId
    const kind = payload.sourceKind === 'story-event' ? 'event' : payload.sourceKind === 'phase-start' ? 'phase' : null
    const exists = recordId && kind === 'event'
      ? await getDb().select({ id: storyEvents.id }).from(storyEvents).where(and(eq(storyEvents.userId, userId), eq(storyEvents.id, recordId))).get()
      : recordId && kind === 'phase'
        ? await getDb().select({ id: storyPhases.id }).from(storyPhases).where(and(eq(storyPhases.userId, userId), eq(storyPhases.id, recordId))).get()
        : null
    unavailable = Boolean(recordId && !exists)
    target = exists && kind ? { path: '/app/story', query: { source: kind, sourceId: exists.id } } : { path: '/app/story' }
  } else {
    target = { path: '/app' }
  }
  // A deleted target opens Today without a message (owner, 2026-11-08): a section root would only look empty.
  if (unavailable) target = { path: '/app' }
  return { occurrenceId: row.id, target, unavailable }
})
