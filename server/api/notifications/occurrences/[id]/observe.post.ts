import { and, eq, sql } from 'drizzle-orm'
import { defineEventHandler, getRouterParam } from 'h3'
import { z } from 'zod'
import { getDb } from '~~/server/db/client'
import { reminderAccountSettings, reminderDeliveryOutbox } from '~~/server/db/schema'
import { disableCache, requireUserId } from '~~/server/utils/auth'
import { enqueueBillingAnalytics } from '~~/server/db/repositories/billingAnalytics'
import { recordRetentionSourceExposure } from '~~/server/db/repositories/retentionActivity'
import { localDateKey, reminderOutboxPayloadSchema } from '~~/lib/domain/reminders'
import { readBoundedJsonBody } from '~~/server/utils/boundedRequestBody'

const bodySchema = z.object({ event: z.enum(['received', 'opened']) })

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event)
  const id = getRouterParam(event, 'id')
  const body = bodySchema.parse(await readBoundedJsonBody(event, 8 * 1024, 'Request is too large'))
  const now = new Date().toISOString()
  const changed = id ? await getDb().update(reminderDeliveryOutbox).set(body.event === 'received'
    ? { receivedAt: sql`coalesce(${reminderDeliveryOutbox.receivedAt},${now})`, updatedAt: now }
    : { openedAt: sql`coalesce(${reminderDeliveryOutbox.openedAt},${now})`, updatedAt: now }
  ).where(and(
    eq(reminderDeliveryOutbox.id, id),
    eq(reminderDeliveryOutbox.userId, userId),
    body.event === 'received'
      ? sql`${reminderDeliveryOutbox.receivedAt} IS NULL`
      : sql`${reminderDeliveryOutbox.openedAt} IS NULL`
  )).returning({
    kind: reminderDeliveryOutbox.kind,
    payload: reminderDeliveryOutbox.payload,
    localDay: reminderDeliveryOutbox.localDay
  }).get() : null
  if (id && changed) await enqueueBillingAnalytics(
    userId,
    body.event === 'received' ? 'notification_received' : 'notification_opened',
    `notification-${body.event}:${id}`,
    { category: changed.kind, occurrence_id: id }
  ).catch(() => undefined)
  if (body.event === 'opened' && changed) {
    let payload: unknown = null
    try { payload = JSON.parse(changed.payload) } catch { payload = null }
    const parsed = reminderOutboxPayloadSchema.safeParse(payload)
    if (parsed.success && parsed.data.sourceIdentity) {
      const settings = await getDb().select({ timezone: reminderAccountSettings.timezone })
        .from(reminderAccountSettings).where(eq(reminderAccountSettings.userId, userId)).get()
      await recordRetentionSourceExposure(userId, {
        sourceIdentity: parsed.data.sourceIdentity,
        surface: 'notification',
        exposedOn: localDateKey(new Date(now), settings?.timezone ?? 'UTC')
      }).catch(() => undefined)
    }
  }
  disableCache(event)
  return { ok: true }
})
