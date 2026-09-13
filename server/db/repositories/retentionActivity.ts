import { and, desc, eq, gte, lt, lte, sql } from 'drizzle-orm'
import { executeD1Batch, getDb } from '../client'
import {
  reminderAccountSettings,
  reminderDeliveryOutbox,
  reminderSchedules,
  retentionActivityDays,
  retentionActivityState,
  retentionSourceExposures
} from '../schema'
import { localDateKey } from '~~/lib/domain/reminders'
import { reactivationDueUtc, type RetentionActionKind } from '~~/lib/domain/retention'
import { ensureReminderAccountSettings } from './reminders'
import { enqueueBillingAnalytics } from './billingAnalytics'

export type NotificationAttributedAction = RetentionActionKind | 'review_view' | 'reflection_save'

export async function captureNotificationAttributedAction(userId: string, actionKind: NotificationAttributedAction, now = new Date()) {
  const cutoff = new Date(now.getTime() - 24 * 60 * 60_000).toISOString()
  const occurrence = await getDb().select({
    id: reminderDeliveryOutbox.id,
    kind: reminderDeliveryOutbox.kind,
    openedAt: reminderDeliveryOutbox.openedAt
  }).from(reminderDeliveryOutbox).where(and(
    eq(reminderDeliveryOutbox.userId, userId),
    gte(reminderDeliveryOutbox.openedAt, cutoff),
    lte(reminderDeliveryOutbox.openedAt, now.toISOString())
  )).orderBy(desc(reminderDeliveryOutbox.openedAt)).limit(1).get()
  if (!occurrence?.openedAt) return false
  await enqueueBillingAnalytics(userId, 'notification_attributed_action', `notification-action:${occurrence.id}`, {
    category: occurrence.kind,
    action_kind: actionKind,
    occurrence_id: occurrence.id,
    delay_ms: Math.max(0, now.getTime() - Date.parse(occurrence.openedAt))
  }).catch(() => undefined)
  return true
}

function defaultCheckinTime(value: string | null | undefined) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value ?? '') ? value! : '20:30'
}

async function retentionClock(userId: string) {
  const [settings, checkin] = await Promise.all([
    getDb().select({ timezone: reminderAccountSettings.timezone }).from(reminderAccountSettings)
      .where(eq(reminderAccountSettings.userId, userId)).get(),
    getDb().select({ time: reminderSchedules.time }).from(reminderSchedules)
      .where(and(eq(reminderSchedules.userId, userId), eq(reminderSchedules.kind, 'checkin'))).limit(1).get()
  ])
  return { timezone: settings?.timezone ?? 'UTC', time: defaultCheckinTime(checkin?.time) }
}

export async function recordRetentionActivity(
  userId: string,
  input: { actionKind?: RetentionActionKind; foreground?: boolean; todaySurface?: boolean; now?: Date }
) {
  if (!input.actionKind && !input.foreground) return { recorded: false }
  const now = input.now ?? new Date()
  const nowText = now.toISOString()
  await ensureReminderAccountSettings(userId)
  const { timezone, time } = await retentionClock(userId)
  const day = localDateKey(now, timezone)
  const nextDueUtc = reactivationDueUtc(now, timezone, time, 3)
  const state = await getDb().select().from(retentionActivityState)
    .where(eq(retentionActivityState.userId, userId)).get()

  if (input.foreground && !input.actionKind && state?.lastForegroundAt
    && now.getTime() - Date.parse(state.lastForegroundAt) < 5 * 60_000) {
    return { recorded: false, coalesced: true }
  }

  const nextGeneration = (state?.cycleGeneration ?? 0) + 1
  const statements = []
  if (input.actionKind) {
    statements.push(getDb().insert(retentionActivityDays).values({
      userId, localDate: day, actionKind: input.actionKind, occurredAt: nowText
    }).onConflictDoUpdate({
      target: [retentionActivityDays.userId, retentionActivityDays.localDate, retentionActivityDays.actionKind],
      set: { occurredAt: nowText }
    }).toSQL())
  }
  statements.push(getDb().insert(retentionActivityState).values({
    userId,
    lastForegroundAt: input.foreground ? nowText : null,
    lastTodayForegroundAt: input.foreground && input.todaySurface ? nowText : null,
    lastActionAt: input.actionKind ? nowText : null,
    baselineAt: nowText,
    cycleGeneration: nextGeneration,
    completedStage: 0,
    nextDueUtc,
    createdAt: nowText,
    updatedAt: nowText
  }).onConflictDoUpdate({
    target: retentionActivityState.userId,
    set: {
      ...(input.foreground ? { lastForegroundAt: nowText } : {}),
      ...(input.foreground && input.todaySurface ? { lastTodayForegroundAt: nowText } : {}),
      ...(input.actionKind ? { lastActionAt: nowText } : {}),
      baselineAt: nowText,
      cycleGeneration: sql`${retentionActivityState.cycleGeneration} + 1`,
      completedStage: 0,
      nextDueUtc,
      updatedAt: nowText
    }
  }).toSQL())
  statements.push(getDb().update(reminderDeliveryOutbox).set({
    status: 'suppressed', diagnosticCode: 'activity_cycle_reset', updatedAt: nowText
  }).where(and(
    eq(reminderDeliveryOutbox.userId, userId),
    eq(reminderDeliveryOutbox.kind, 'reactivation'),
    sql`${reminderDeliveryOutbox.status} IN ('pending','processing')`,
    sql`${reminderDeliveryOutbox.submittedAt} IS NULL`
  )).toSQL())
  if (input.actionKind && input.actionKind !== 'media') {
    statements.push({
      sql: `UPDATE reminder_account_settings SET contextual_offer_state='available',updated_at=?
        WHERE user_id=? AND contextual_offer_state='unseen'`,
      params: [nowText, userId]
    })
  }
  await executeD1Batch(statements)
  if (input.actionKind) await captureNotificationAttributedAction(userId, input.actionKind, now)
  return { recorded: true, localDate: day }
}

export async function countRetentionActiveDays(userId: string, start: string, endExclusive: string) {
  const row = await getDb().select({ count: sql<number>`count(distinct ${retentionActivityDays.localDate})` })
    .from(retentionActivityDays).where(and(
      eq(retentionActivityDays.userId, userId),
      gte(retentionActivityDays.localDate, start),
      lt(retentionActivityDays.localDate, endExclusive)
    )).get()
  return Number(row?.count ?? 0)
}

export async function recordRetentionSourceExposure(userId: string, input: {
  sourceIdentity: string
  surface: 'home' | 'review' | 'notification'
  exposedOn: string
  now?: Date
}) {
  if (!input.sourceIdentity || input.sourceIdentity.startsWith('example-resurfacing')) return false
  const exposedAt = (input.now ?? new Date()).toISOString()
  await getDb().insert(retentionSourceExposures).values({
    userId,
    sourceIdentity: input.sourceIdentity,
    surface: input.surface,
    exposedOn: input.exposedOn,
    exposedAt
  }).onConflictDoUpdate({
    target: [retentionSourceExposures.userId, retentionSourceExposures.sourceIdentity, retentionSourceExposures.surface],
    set: { exposedOn: input.exposedOn, exposedAt }
  }).run()
  return true
}

export async function hasRecentRetentionSourceExposure(userId: string, sourceIdentity: string, since: string) {
  const row = await getDb().select({ sourceIdentity: retentionSourceExposures.sourceIdentity })
    .from(retentionSourceExposures).where(and(
      eq(retentionSourceExposures.userId, userId),
      eq(retentionSourceExposures.sourceIdentity, sourceIdentity),
      gte(retentionSourceExposures.exposedOn, since)
    )).limit(1).get()
  return Boolean(row)
}

export async function listRecentRetentionSourceIdentities(userId: string, since: string) {
  const rows = await getDb().select({ sourceIdentity: retentionSourceExposures.sourceIdentity })
    .from(retentionSourceExposures).where(and(
      eq(retentionSourceExposures.userId, userId),
      gte(retentionSourceExposures.exposedOn, since)
    )).all()
  return new Set(rows.map(row => row.sourceIdentity))
}

export async function cleanupRetentionOperationalState(now = new Date()) {
  const activityCutoff = new Date(now)
  activityCutoff.setUTCDate(activityCutoff.getUTCDate() - 90)
  const diagnosticsCutoff = activityCutoff.toISOString()
  await executeD1Batch([
    {
      sql: `DELETE FROM retention_activity_days WHERE rowid IN (
        SELECT rowid FROM retention_activity_days WHERE occurred_at<=? ORDER BY occurred_at LIMIT 500
      )`,
      params: [diagnosticsCutoff]
    },
    {
      sql: `DELETE FROM retention_source_exposures WHERE rowid IN (
        SELECT rowid FROM retention_source_exposures WHERE exposed_at<=? ORDER BY exposed_at LIMIT 500
      )`,
      params: [new Date(now.getTime() - 8 * 24 * 60 * 60_000).toISOString()]
    },
    {
      sql: `UPDATE reminder_delivery_outbox SET payload='{}',diagnostic_code='retained_tombstone',
          target_device_id=NULL,received_at=NULL,opened_at=NULL
        WHERE id IN (SELECT id FROM reminder_delivery_outbox
          WHERE updated_at<=? AND status NOT IN ('pending','processing') AND payload!='{}'
          ORDER BY updated_at LIMIT 500)`,
      params: [diagnosticsCutoff]
    }
  ])
}
