import crypto from 'node:crypto';
import { fromDate } from '@internationalized/date';
import { and, asc, eq, gt, inArray, lte, sql } from 'drizzle-orm';
import type { H3Event } from 'h3';
import { executeD1Batch, getDb } from '~~/server/db/client';
import {
  dayMedia,
  days,
  homeResurfacingSeen,
  reminderAccountSettings,
  reminderDeliveryOutbox,
  reminderSchedules
} from '~~/server/db/schema';
import { getBillingRuntimeState, getProjectedPlan, syncBillingRuntimeProjection } from '~~/server/db/repositories/billing';
import { getHabit, listHabitEntries } from '~~/server/db/repositories/habits';
import { fetchHomePayload } from '~~/server/db/repositories/home';
import { listEnabledPushDeviceTokens, revokePushDeviceToken } from '~~/server/db/repositories/pushDeviceTokens';
import { getHabitPeriodBounds, getHabitPeriodStatus } from '~~/lib/domain/habitProgress';
import { isHabitScheduledOnDate } from '~~/lib/domain/homeHabits';
import {
  MAX_DAILY_DELIVERIES_BUDGET,
  MIN_DELIVERY_SPACING_MS,
  calculateNextDueUtc,
  isTimeInQuietHours,
  localDateKey,
  reminderOutboxPayloadSchema,
  type ReminderOutboxPayload
} from '~~/lib/domain/reminders';
import { sendFcmMessage, type FcmMessage } from '~~/server/utils/fcm';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { reserveReminderSubmission, recoverUnknownReminderSubmissions } from '~~/server/db/repositories/reminderDelivery';

const DUE_BATCH_LIMIT = 100;
const OUTBOX_BATCH_LIMIT = 50;
const MAX_STALE_MS = 15 * 60_000;
const CLAIM_LEASE_MS = 60_000;
const TRANSIENT_BACKOFF_MS = [60_000, 2 * 60_000, 5 * 60_000] as const;
const nowIso = () => new Date().toISOString();
let reminderSender: typeof sendFcmMessage = sendFcmMessage;

export function setReminderSenderForTesting(sender: typeof sendFcmMessage | null) {
  reminderSender = sender ?? sendFcmMessage;
}

type ScheduleRow = typeof reminderSchedules.$inferSelect;
type OutboxRow = typeof reminderDeliveryOutbox.$inferSelect;
type PushTokenRow = Awaited<ReturnType<typeof listEnabledPushDeviceTokens>>[number];

type Evaluation = {
  eligible: boolean;
  code?: string;
  opaqueRecordId?: string | null;
  resurfacingKey?: string | null;
  targetDate?: string | null;
  sourceKind?: ReminderOutboxPayload['sourceKind'];
};

function parseDays(value: string): number[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function hasPersistedStatus(value: string | null) {
  if (!value) return false;
  try {
    const parsed = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    return Object.values(parsed).some((selection) => {
      if (Array.isArray(selection)) return selection.length > 0;
      return selection !== null && selection !== undefined && selection !== '' && selection !== false;
    });
  } catch {
    return false;
  }
}

function isAdvancedKind(kind: string) {
  return kind === 'weekly_reflection' || kind === 'custom' || kind === 'habit';
}

async function accountDeliveryEnabled(userId: string) {
  const row = await getDb().select({ deliveryOptIn: reminderAccountSettings.deliveryOptIn })
    .from(reminderAccountSettings)
    .where(eq(reminderAccountSettings.userId, userId)).get();
  return Boolean(row?.deliveryOptIn);
}

async function checkinEligible(userId: string, date: string): Promise<Evaluation> {
  const db = getDb();
  const [day, media] = await Promise.all([
    db.select({
      text: days.text,
      journalEntry: days.journalEntry,
      statusSelectionsJson: days.statusSelectionsJson
    }).from(days).where(and(eq(days.userId, userId), eq(days.date, date))).get(),
    db.select({ count: sql<number>`count(*)` }).from(dayMedia)
      .where(and(eq(dayMedia.userId, userId), eq(dayMedia.dayDate, date))).get()
  ]);
  const hasContent = Boolean(
    day?.text?.trim()
    || day?.journalEntry?.trim()
    || hasPersistedStatus(day?.statusSelectionsJson ?? null)
    || (media?.count ?? 0) > 0
  );
  return hasContent ? { eligible: false, code: 'checkin_already_complete' } : { eligible: true };
}

async function habitEligible(schedule: ScheduleRow, date: string): Promise<Evaluation> {
  if (!schedule.habitId) return { eligible: false, code: 'habit_missing' };
  const habit = await getHabit(schedule.userId, schedule.habitId);
  if (!habit || habit.archivedAt || !isHabitScheduledOnDate(habit, date)) {
    return { eligible: false, code: 'habit_not_active_or_due' };
  }
  const bounds = getHabitPeriodBounds(habit, date);
  const entries = await listHabitEntries(schedule.userId, schedule.habitId, {
    from: bounds.start,
    to: bounds.end
  });
  const status = getHabitPeriodStatus(habit, entries, date);
  if (status.satisfied !== false) {
    return { eligible: false, code: status.satisfied ? 'habit_period_satisfied' : 'habit_has_no_goal' };
  }
  return { eligible: true, opaqueRecordId: schedule.habitId, targetDate: date, sourceKind: 'habit-milestone' };
}

async function resurfacingEligible(schedule: ScheduleRow, date: string, expectedKey?: string | null): Promise<Evaluation> {
  const db = getDb();
  const home = await fetchHomePayload(schedule.userId, date);
  const card = home.resurfacing;
  if (!card || card.sourceId === 'example-resurfacing' || card.resurfacingKey.startsWith('example-resurfacing:')) {
    return { eligible: false, code: 'resurfacing_empty' };
  }
  if (expectedKey && expectedKey !== card.resurfacingKey) {
    return { eligible: false, code: 'resurfacing_changed' };
  }
  const seen = await db.select({ key: homeResurfacingSeen.resurfacingKey })
    .from(homeResurfacingSeen)
    .where(and(
      eq(homeResurfacingSeen.userId, schedule.userId),
      eq(homeResurfacingSeen.resurfacingKey, card.resurfacingKey)
    )).get();
  if (seen) return { eligible: false, code: 'resurfacing_seen' };

  const localDate = new Date(`${date}T12:00:00.000Z`);
  localDate.setUTCDate(localDate.getUTCDate() - 6);
  const rollingStart = localDate.toISOString().slice(0, 10);
  const count = await db.select({ count: sql<number>`count(*)` }).from(reminderDeliveryOutbox)
    .where(and(
      eq(reminderDeliveryOutbox.userId, schedule.userId),
      eq(reminderDeliveryOutbox.kind, 'resurfacing'),
      eq(reminderDeliveryOutbox.status, 'delivered'),
      sql`${reminderDeliveryOutbox.localDay} >= ${rollingStart}`
    )).get();
  if ((count?.count ?? 0) >= 3) return { eligible: false, code: 'resurfacing_weekly_budget' };
  const opaqueRecordId = card.sourceKind === 'story-event' && card.sourceId.startsWith('event:')
    ? card.sourceId.slice('event:'.length)
    : card.sourceKind === 'phase-start' && card.sourceId.startsWith('phase:') && card.sourceId.endsWith(':start')
      ? card.sourceId.slice('phase:'.length, -':start'.length)
      : card.sourceKind === 'habit-milestone' && card.sourceId.startsWith('habit:')
        ? card.sourceId.split(':')[1] || null
        : null;
  return {
    eligible: true,
    opaqueRecordId,
    resurfacingKey: card.resurfacingKey,
    targetDate: card.sourceDate,
    sourceKind: card.sourceKind
  };
}

async function evaluateSchedule(schedule: ScheduleRow, now: Date, expectedResurfacingKey?: string | null): Promise<Evaluation> {
  if (!await accountDeliveryEnabled(schedule.userId)) return { eligible: false, code: 'account_opt_out' };
  const current = await getDb().select().from(reminderSchedules)
    .where(and(eq(reminderSchedules.id, schedule.id), eq(reminderSchedules.userId, schedule.userId))).get();
  if (!current || !current.enabled || current.revision !== schedule.revision) {
    return { eligible: false, code: 'schedule_obsolete' };
  }
  const localNow = fromDate(now, current.timezone);
  if (isTimeInQuietHours(`${String(localNow.hour).padStart(2, '0')}:${String(localNow.minute).padStart(2, '0')}`)) {
    return { eligible: false, code: 'quiet_hours' };
  }
  if (isAdvancedKind(current.kind) && await getProjectedPlan(current.userId, now.toISOString()) !== 'pro') {
    return { eligible: false, code: 'pro_required' };
  }
  const date = localDateKey(now, current.timezone);
  if (current.kind === 'checkin') return await checkinEligible(current.userId, date);
  if (current.kind === 'habit') return await habitEligible(current, date);
  if (current.kind === 'resurfacing') return await resurfacingEligible(current, date, expectedResurfacingKey);
  return { eligible: true };
}

function sortedDevices(devices: PushTokenRow[]) {
  return [...devices].sort((left, right) => {
    const bySeen = right.lastSeenAt.localeCompare(left.lastSeenAt);
    return bySeen || left.deviceId.localeCompare(right.deviceId);
  });
}

async function advanceSchedule(schedule: ScheduleRow, now: Date) {
  const daysOfWeek = parseDays(schedule.daysOfWeek);
  const nextDueUtc = calculateNextDueUtc(schedule.time, daysOfWeek, schedule.timezone, now);
  await getDb().update(reminderSchedules).set({ nextDueUtc, updatedAt: now.toISOString() })
    .where(and(
      eq(reminderSchedules.id, schedule.id),
      eq(reminderSchedules.userId, schedule.userId),
      eq(reminderSchedules.revision, schedule.revision),
      eq(reminderSchedules.nextDueUtc, schedule.nextDueUtc)
    )).run();
}

function occurrenceKey(schedules: ScheduleRow[]) {
  if (schedules[0]!.kind === 'habit') {
    return `habit:${schedules[0]!.userId}:${schedules[0]!.nextDueUtc.slice(0, 16)}`;
  }
  return schedules
    .map((schedule) => `${schedule.id}:${schedule.revision}:${schedule.nextDueUtc}`)
    .sort()
    .join('|');
}

async function enqueueOccurrence(
  schedules: ScheduleRow[],
  logicalSchedules: ScheduleRow[],
  evaluation: Evaluation,
  now: Date
) {
  const primary = schedules[0]!;
  const devices = sortedDevices(await listEnabledPushDeviceTokens(primary.userId));
  const target = devices[0];
  if (!target) return false;
  const occurrenceId = crypto.randomUUID();
  const localDate = localDateKey(now, primary.timezone);
  const expiresAt = new Date(new Date(primary.nextDueUtc).getTime() + MAX_STALE_MS).toISOString();
  const payload: ReminderOutboxPayload = {
    version: 1,
    kind: primary.kind as ReminderOutboxPayload['kind'],
    destination: primary.destination as ReminderOutboxPayload['destination'],
    localDate,
    targetDate: evaluation.targetDate ?? localDate,
    sourceKind: evaluation.sourceKind ?? null,
    opaqueRecordId: schedules.length === 1 ? (evaluation.opaqueRecordId ?? null) : null,
    occurrenceId,
    scheduleRefs: schedules.map((schedule) => ({ id: schedule.id, revision: schedule.revision })),
    resurfacingKey: evaluation.resurfacingKey ?? null
  };
  reminderOutboxPayloadSchema.parse(payload);
  const insert = getDb().insert(reminderDeliveryOutbox).values({
    id: occurrenceId,
    occurrenceKey: occurrenceKey(logicalSchedules),
    scheduleId: primary.id,
    scheduleRevision: primary.revision,
    userId: primary.userId,
    kind: primary.kind,
    localDay: localDate,
    resurfacingKey: evaluation.resurfacingKey ?? null,
    dueUtc: primary.nextDueUtc,
    expiresAt,
    targetDeviceId: target.deviceId,
    status: 'pending',
    nextAttemptAt: now.toISOString(),
    payload: JSON.stringify(payload),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString()
  }).onConflictDoNothing().toSQL();
  const advances = logicalSchedules.map((schedule) => getDb().update(reminderSchedules).set({
    nextDueUtc: calculateNextDueUtc(schedule.time, parseDays(schedule.daysOfWeek), schedule.timezone, now),
    updatedAt: now.toISOString()
  }).where(and(
    eq(reminderSchedules.id, schedule.id),
    eq(reminderSchedules.userId, schedule.userId),
    eq(reminderSchedules.revision, schedule.revision),
    eq(reminderSchedules.nextDueUtc, schedule.nextDueUtc)
  )).toSQL());
  await executeD1Batch([insert, ...advances]);
  return true;
}

function groupDueSchedules(rows: ScheduleRow[]) {
  const units: ScheduleRow[][] = [];
  const habitGroups = new Map<string, ScheduleRow[]>();
  for (const row of rows) {
    if (row.kind !== 'habit') {
      units.push([row]);
      continue;
    }
    const key = `${row.userId}:${row.nextDueUtc.slice(0, 16)}`;
    const group = habitGroups.get(key) ?? [];
    group.push(row);
    habitGroups.set(key, group);
  }
  units.push(...habitGroups.values());
  return units.sort((left, right) => {
    const leftAuto = left[0]!.kind === 'resurfacing' ? 1 : 0;
    const rightAuto = right[0]!.kind === 'resurfacing' ? 1 : 0;
    return leftAuto - rightAuto || left[0]!.nextDueUtc.localeCompare(right[0]!.nextDueUtc);
  });
}

async function enqueueDueReminders(now: Date) {
  const rows = await getDb().select().from(reminderSchedules)
    .where(and(eq(reminderSchedules.enabled, 1), lte(reminderSchedules.nextDueUtc, now.toISOString())))
    .orderBy(asc(reminderSchedules.nextDueUtc))
    .limit(DUE_BATCH_LIMIT).all();
  const result = { evaluated: rows.length, enqueued: 0, suppressed: 0, skipped: 0 };

  for (const unit of groupDueSchedules(rows)) {
    const dueMs = Math.min(...unit.map((schedule) => Date.parse(schedule.nextDueUtc)));
    if (!Number.isFinite(dueMs) || now.getTime() - dueMs > MAX_STALE_MS) {
      for (const schedule of unit) await advanceSchedule(schedule, now);
      result.skipped += unit.length;
      continue;
    }
    const eligibleSchedules: ScheduleRow[] = [];
    let evaluation: Evaluation = { eligible: false, code: 'not_eligible' };
    for (const schedule of unit) {
      const current = await evaluateSchedule(schedule, now);
      if (current.eligible) {
        eligibleSchedules.push(schedule);
        evaluation = current;
      }
    }
    if (!eligibleSchedules.length) {
      for (const schedule of unit) await advanceSchedule(schedule, now);
      result.suppressed += unit.length;
      continue;
    }
    if (await enqueueOccurrence(eligibleSchedules, unit, evaluation, now)) result.enqueued += 1;
    else {
      result.skipped += eligibleSchedules.length;
      for (const schedule of unit) await advanceSchedule(schedule, now);
    }
  }
  return result;
}

async function claimOutbox(row: OutboxRow, now: Date): Promise<OutboxRow | null> {
  const leaseToken = crypto.randomUUID();
  await getDb().update(reminderDeliveryOutbox).set({
    status: 'processing',
    attempts: row.attempts + 1,
    leaseToken,
    leaseExpiresAt: new Date(now.getTime() + CLAIM_LEASE_MS).toISOString(),
    updatedAt: now.toISOString()
  }).where(and(
    eq(reminderDeliveryOutbox.id, row.id),
    sql`${reminderDeliveryOutbox.submittedAt} IS NULL`,
    sql`(${reminderDeliveryOutbox.status} = 'pending' OR (${reminderDeliveryOutbox.status} = 'processing' AND ${reminderDeliveryOutbox.leaseExpiresAt} <= ${now.toISOString()}))`,
    lte(reminderDeliveryOutbox.nextAttemptAt, now.toISOString()),
    gt(reminderDeliveryOutbox.expiresAt, now.toISOString())
  )).run();
  const claimed = await getDb().select().from(reminderDeliveryOutbox)
    .where(and(eq(reminderDeliveryOutbox.id, row.id), eq(reminderDeliveryOutbox.leaseToken, leaseToken))).get();
  return claimed ?? null;
}

async function finishOutbox(row: OutboxRow, status: 'delivered' | 'failed' | 'unknown' | 'suppressed', code: string | null) {
  const now = nowIso();
  await getDb().update(reminderDeliveryOutbox).set({
    status,
    diagnosticCode: code,
    deliveredAt: status === 'delivered' ? now : row.deliveredAt,
    leaseToken: null,
    leaseExpiresAt: null,
    nextAttemptAt: null,
    updatedAt: now
  }).where(and(eq(reminderDeliveryOutbox.id, row.id), eq(reminderDeliveryOutbox.leaseToken, row.leaseToken!))).run();
}

async function retryOutbox(row: OutboxRow, code: string, now: Date) {
  const delay = TRANSIENT_BACKOFF_MS[Math.min(row.attempts - 1, TRANSIENT_BACKOFF_MS.length - 1)]!;
  const next = new Date(now.getTime() + delay);
  if (next.toISOString() >= row.expiresAt) {
    await finishOutbox(row, 'suppressed', 'transient_expired');
    return;
  }
  await getDb().update(reminderDeliveryOutbox).set({
    status: 'pending',
    submittedAt: null,
    diagnosticCode: code,
    nextAttemptAt: next.toISOString(),
    leaseToken: null,
    leaseExpiresAt: null,
    updatedAt: now.toISOString()
  }).where(and(eq(reminderDeliveryOutbox.id, row.id), eq(reminderDeliveryOutbox.leaseToken, row.leaseToken!))).run();
}

async function currentScheduleRefs(payload: ReminderOutboxPayload) {
  const rows = await getDb().select().from(reminderSchedules)
    .where(inArray(reminderSchedules.id, payload.scheduleRefs.map((ref) => ref.id))).all();
  return payload.scheduleRefs.map((ref) => rows.find((row) => row.id === ref.id && row.revision === ref.revision))
    .filter((row): row is ScheduleRow => Boolean(row));
}

async function winsConcurrentBudget(row: OutboxRow) {
  const contenders = await getDb().select({ id: reminderDeliveryOutbox.id })
    .from(reminderDeliveryOutbox)
    .where(and(
      eq(reminderDeliveryOutbox.userId, row.userId),
      eq(reminderDeliveryOutbox.localDay, row.localDay),
      eq(reminderDeliveryOutbox.status, 'processing')
    ))
    .orderBy(sql`CASE WHEN ${reminderDeliveryOutbox.kind} = 'resurfacing' THEN 1 ELSE 0 END`, asc(reminderDeliveryOutbox.createdAt), asc(reminderDeliveryOutbox.id))
    .limit(1).get();
  return contenders?.id === row.id;
}

async function budgetAllows(row: OutboxRow, now: Date) {
  if (!await winsConcurrentBudget(row)) return { allowed: false, code: 'concurrent_priority' };
  if (row.kind === 'resurfacing') {
    const userDefined = await getDb().select({ id: reminderDeliveryOutbox.id }).from(reminderDeliveryOutbox)
      .where(and(
        eq(reminderDeliveryOutbox.userId, row.userId),
        eq(reminderDeliveryOutbox.localDay, row.localDay),
        sql`${reminderDeliveryOutbox.kind} != 'resurfacing'`,
        sql`${reminderDeliveryOutbox.status} IN ('pending', 'processing')`,
        lte(reminderDeliveryOutbox.dueUtc, now.toISOString())
      )).limit(1).get();
    if (userDefined) return { allowed: false, code: 'user_schedule_priority' };
  }
  const aggregate = await getDb().select({
    count: sql<number>`count(*)`,
    lastDeliveredAt: sql<string | null>`max(${reminderDeliveryOutbox.deliveredAt})`
  }).from(reminderDeliveryOutbox).where(and(
    eq(reminderDeliveryOutbox.userId, row.userId),
    eq(reminderDeliveryOutbox.localDay, row.localDay),
    eq(reminderDeliveryOutbox.status, 'delivered')
  )).get();
  if ((aggregate?.count ?? 0) >= MAX_DAILY_DELIVERIES_BUDGET) return { allowed: false, code: 'daily_budget' };
  if (aggregate?.lastDeliveredAt
    && now.getTime() - Date.parse(aggregate.lastDeliveredAt) < MIN_DELIVERY_SPACING_MS) {
    return { allowed: false, code: 'delivery_spacing' };
  }
  return { allowed: true, code: null };
}

function privacySafeMessage(row: OutboxRow, payload: ReminderOutboxPayload, token: string): FcmMessage {
  const collapseId = `amd-${payload.occurrenceId}`;
  return {
    token,
    notification: { title: 'All My Days', body: 'A gentle reminder is ready.' },
    data: {
      destination: payload.destination,
      date: payload.targetDate ?? payload.localDate,
      recordId: payload.opaqueRecordId ?? '',
      occurrenceId: payload.occurrenceId,
      kind: payload.kind,
      sourceKind: payload.sourceKind ?? ''
    },
    android: { ttl: '900s', collapseKey: collapseId, priority: 'NORMAL' },
    apns: {
      headers: {
        'apns-collapse-id': collapseId,
        'apns-expiration': String(Math.floor(Date.parse(row.expiresAt) / 1000)),
        'apns-priority': '5'
      },
      payload: { aps: { sound: 'default', 'thread-id': 'all-my-days-reminders' } }
    }
  };
}

async function deliverClaimed(row: OutboxRow, now: Date) {
  let decoded: unknown;
  try {
    decoded = JSON.parse(row.payload);
  } catch {
    decoded = null;
  }
  const parsed = reminderOutboxPayloadSchema.safeParse(decoded);
  if (!parsed.success || parsed.data.occurrenceId !== row.id || parsed.data.localDate !== row.localDay) {
    await finishOutbox(row, 'failed', 'invalid_outbox_payload');
    return 'failed';
  }
  const payload = parsed.data;
  if (!await accountDeliveryEnabled(row.userId)) {
    await finishOutbox(row, 'suppressed', 'account_opt_out');
    return 'suppressed';
  }
  const schedules = await currentScheduleRefs(payload);
  if (schedules.length !== payload.scheduleRefs.length || schedules.some((schedule) => !schedule.enabled)) {
    await finishOutbox(row, 'suppressed', 'schedule_obsolete');
    return 'suppressed';
  }
  const eligible: ScheduleRow[] = [];
  for (const schedule of schedules) {
    const check = await evaluateSchedule(schedule, now, payload.resurfacingKey);
    if (check.eligible) eligible.push(schedule);
  }
  if (!eligible.length) {
    await finishOutbox(row, 'suppressed', 'content_or_entitlement_changed');
    return 'suppressed';
  }
  const budget = await budgetAllows(row, now);
  if (!budget.allowed) {
    await finishOutbox(row, 'suppressed', budget.code!);
    return 'suppressed';
  }

  const devices = sortedDevices(await listEnabledPushDeviceTokens(row.userId));
  const targetIndex = devices.findIndex((device) => device.deviceId === row.targetDeviceId);
  if (targetIndex < 0) {
    await finishOutbox(row, 'suppressed', 'target_unavailable');
    return 'suppressed';
  }
  const candidates = [devices[targetIndex]!, ...devices.filter((_, index) => index !== targetIndex)];
  if (!await reserveReminderSubmission(row.id, row.leaseToken!, now)) {
    await finishOutbox(row, 'suppressed', 'submission_budget_or_lease');
    return 'suppressed';
  }
  for (const device of candidates) {
    const latestDevices = await listEnabledPushDeviceTokens(row.userId);
    const latestSchedules = await currentScheduleRefs(payload);
    if (!await accountDeliveryEnabled(row.userId)
      || !latestDevices.some((current) => current.deviceId === device.deviceId && current.fcmToken === device.fcmToken)
      || latestSchedules.length !== payload.scheduleRefs.length
      || latestSchedules.some((schedule) => !schedule.enabled)) {
      await finishOutbox(row, 'suppressed', 'opt_out_or_device_changed');
      return 'suppressed';
    }
    const stillEligible = await Promise.all(latestSchedules.map((schedule) => (
      evaluateSchedule(schedule, now, payload.resurfacingKey)
    )));
    if (!stillEligible.some((evaluation) => evaluation.eligible)) {
      await finishOutbox(row, 'suppressed', 'content_or_entitlement_changed');
      return 'suppressed';
    }
    const sent = await reminderSender(undefined, privacySafeMessage(row, payload, device.fcmToken));
    if (sent.ok) {
      await getDb().update(reminderDeliveryOutbox).set({ targetDeviceId: device.deviceId })
        .where(and(eq(reminderDeliveryOutbox.id, row.id), eq(reminderDeliveryOutbox.leaseToken, row.leaseToken!))).run();
      await finishOutbox(row, 'delivered', null);
      for (const schedule of eligible) {
        await getDb().update(reminderSchedules).set({ lastDeliveredAt: now.toISOString(), updatedAt: now.toISOString() })
          .where(and(eq(reminderSchedules.id, schedule.id), eq(reminderSchedules.revision, schedule.revision))).run();
      }
      return 'delivered';
    }
    if ('disabled' in sent && sent.disabled) {
      await finishOutbox(row, 'failed', sent.reason);
      return 'failed';
    }
    if (sent.kind === 'invalid_token') {
      await revokePushDeviceToken(row.userId, { deviceId: device.deviceId, fcmToken: device.fcmToken });
      continue;
    }
    if (sent.kind === 'transient') {
      await retryOutbox(row, sent.code, now);
      return 'retried';
    }
    if (sent.kind === 'unknown') {
      await finishOutbox(row, 'unknown', sent.code);
      return 'unknown';
    }
    await finishOutbox(row, 'failed', sent.code);
    return 'failed';
  }
  await finishOutbox(row, 'failed', 'all_tokens_invalid');
  return 'failed';
}

async function dispatchOutbox(now: Date) {
  await recoverUnknownReminderSubmissions(now);
  const expired = await getDb().update(reminderDeliveryOutbox).set({
    status: 'suppressed',
    diagnosticCode: 'occurrence_expired',
    leaseToken: null,
    leaseExpiresAt: null,
    nextAttemptAt: null,
    updatedAt: now.toISOString()
  }).where(and(
    sql`${reminderDeliveryOutbox.status} IN ('pending', 'processing')`,
    lte(reminderDeliveryOutbox.expiresAt, now.toISOString())
  )).run();
  void expired;

  const candidates = await getDb().select().from(reminderDeliveryOutbox)
    .where(and(
      sql`(${reminderDeliveryOutbox.status} = 'pending' OR (${reminderDeliveryOutbox.status} = 'processing' AND ${reminderDeliveryOutbox.leaseExpiresAt} <= ${now.toISOString()}))`,
      lte(reminderDeliveryOutbox.nextAttemptAt, now.toISOString()),
      gt(reminderDeliveryOutbox.expiresAt, now.toISOString())
    ))
    .orderBy(sql`CASE WHEN ${reminderDeliveryOutbox.kind} = 'resurfacing' THEN 1 ELSE 0 END`, asc(reminderDeliveryOutbox.dueUtc))
    .limit(OUTBOX_BATCH_LIMIT).all();
  const result = { delivered: 0, suppressed: 0, failed: 0, unknown: 0, retried: 0 };
  for (const candidate of candidates) {
    const claimed = await claimOutbox(candidate, now);
    if (!claimed) continue;
    const outcome = await deliverClaimed(claimed, now);
    if (outcome in result) result[outcome as keyof typeof result] += 1;
  }
  return result;
}

export async function evaluateAndDispatchReminders(_event?: H3Event, clock = new Date()) {
  const config = getBillingConfig();
  if (!config.reminders.enabled) {
    return { evaluated: 0, enqueued: 0, delivered: 0, suppressed: 0, skipped: 0, failed: 0, unknown: 0, retried: 0 };
  }
  await syncBillingRuntimeProjection();
  const runtime = await getBillingRuntimeState();
  if (!runtime?.reminderDispatchEnabled || runtime.environment !== config.environment) {
    return { evaluated: 0, enqueued: 0, delivered: 0, suppressed: 0, skipped: 0, failed: 0, unknown: 0, retried: 0 };
  }
  const enqueue = await enqueueDueReminders(clock);
  const dispatch = await dispatchOutbox(clock);
  return { ...enqueue, ...dispatch, suppressed: enqueue.suppressed + dispatch.suppressed };
}
