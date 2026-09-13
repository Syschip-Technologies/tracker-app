import crypto from 'node:crypto';
import { fromDate } from '@internationalized/date';
import { and, asc, eq, gt, gte, inArray, lte, sql } from 'drizzle-orm';
import type { H3Event } from 'h3';
import { executeD1Batch, getDb } from '~~/server/db/client';
import {
  dayMedia,
  days,
  homeResurfacingSeen,
  reminderAccountSettings,
  reminderDeliveryOutbox,
  reminderSchedules,
  retentionActivityState
} from '~~/server/db/schema';
import { getBillingRuntimeState, getProjectedPlan, syncBillingRuntimeProjection } from '~~/server/db/repositories/billing';
import { getHabit, listHabitConfigVersions, listHabitEntries, listHabits } from '~~/server/db/repositories/habits';
import { fetchResurfacingCard } from '~~/server/db/repositories/home';
import { fetchUserPreferences } from '~~/server/db/repositories/userPreferences';
import { listEnabledPushDeviceTokens, revokePushDeviceToken } from '~~/server/db/repositories/pushDeviceTokens';
import { getHabitPeriodBounds, getHabitPeriodStatus } from '~~/lib/domain/habitProgress';
import { isHabitScheduledOnDate } from '~~/lib/domain/homeHabits';
import { getHomeHabitStatusSummary } from '~~/lib/domain/homeHabits';
import { habitWithConfig, resolveHabitConfigForDate } from '~~/lib/domain/habitConfigHistory';
import { isPushEligibleResurfacingCard } from '~~/lib/domain/home';
import { getWeeklyReviewNotificationEligibility } from '~~/server/db/repositories/weeklyReviews';
import { semanticPlainText } from '~~/lib/domain/weeklyReview';
import {
  MAX_DAILY_DELIVERIES_BUDGET,
  MIN_DELIVERY_SPACING_MS,
  calculateNextDueUtc,
  isTimeInQuietHours,
  localDateKey,
  reminderDestinationForSource,
  reminderOccurrenceKey,
  reminderOutboxPayloadSchema,
  type ReminderOutboxPayload
} from '~~/lib/domain/reminders';
import { sendFcmMessage, type FcmMessage } from '~~/server/utils/fcm';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { reserveReminderSubmission, recoverUnknownReminderSubmissions } from '~~/server/db/repositories/reminderDelivery';
import { nextReactivationStage, reactivationDueUtc, reactivationOccurrenceKey } from '~~/lib/domain/retention';
import { enqueueBillingAnalytics } from '~~/server/db/repositories/billingAnalytics';
import { hasRecentRetentionSourceExposure } from '~~/server/db/repositories/retentionActivity';

const DUE_BATCH_LIMIT = 100;
const OUTBOX_BATCH_LIMIT = 50;
const MAX_STALE_MS = 15 * 60_000;
const CLAIM_LEASE_MS = 60_000;
const TRANSIENT_BACKOFF_MS = [60_000, 2 * 60_000, 5 * 60_000] as const;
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
  sourceIdentity?: string | null;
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
    .where(and(
      eq(reminderAccountSettings.userId, userId),
      sql`NOT EXISTS (SELECT 1 FROM account_lifecycle lifecycle
        WHERE lifecycle.user_id=${userId} AND lifecycle.state!='active')`
    )).get();
  return Boolean(row?.deliveryOptIn);
}

async function checkinEligible(userId: string, date: string, now: Date): Promise<Evaluation> {
  const db = getDb();
  const periodOptions = { weekStartsOn: (await fetchUserPreferences(userId)).prefs.weekStartsOn };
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
    semanticPlainText(day?.text ?? '').length > 0
    || semanticPlainText(day?.journalEntry ?? '').length > 0
    || hasPersistedStatus(day?.statusSelectionsJson ?? null)
    || (media?.count ?? 0) > 0
  );
  const recent = await db.select({ lastTodayForegroundAt: retentionActivityState.lastTodayForegroundAt })
    .from(retentionActivityState).where(eq(retentionActivityState.userId, userId)).get();
  if (recent?.lastTodayForegroundAt && now.getTime() - Date.parse(recent.lastTodayForegroundAt) < 10 * 60_000) {
    return { eligible: false, code: 'today_recently_active' };
  }
  const activeHabits = (await Promise.all((await listHabits(userId)).filter(item => !item.archivedAt).map(async (storedHabit) => {
      const configs = await listHabitConfigVersions(userId, storedHabit.id);
      const habit = habitWithConfig(storedHabit, resolveHabitConfigForDate(configs, date, storedHabit.currentConfig));
      if (!isHabitScheduledOnDate(habit, date)) return false;
      const bounds = getHabitPeriodBounds(habit, date, periodOptions);
      const entries = await listHabitEntries(userId, habit.id, { from: bounds.start, to: bounds.end });
      const status = getHabitPeriodStatus(habit, entries, date, periodOptions);
      if (status.required == null) return false;
      const atMost = String(habit.currentConfig?.direction ?? '').replace('_', '-').includes('most');
      const todayStatus = getHomeHabitStatusSummary(habit, entries, date, periodOptions);
      return atMost ? !status.hasReports && todayStatus.needsAttention : todayStatus.needsAttention;
    }))).some(Boolean);
  return hasContent && !activeHabits
    ? { eligible: false, code: 'checkin_already_complete' }
    : { eligible: true };
}

async function habitEligible(schedule: ScheduleRow, date: string): Promise<Evaluation> {
  if (!schedule.habitId) return { eligible: false, code: 'habit_missing' };
  const storedHabit = await getHabit(schedule.userId, schedule.habitId);
  if (!storedHabit || storedHabit.archivedAt) {
    return { eligible: false, code: 'habit_not_active_or_due' };
  }
  const configs = await listHabitConfigVersions(schedule.userId, storedHabit.id);
  const habit = habitWithConfig(storedHabit, resolveHabitConfigForDate(configs, date, storedHabit.currentConfig));
  if (!isHabitScheduledOnDate(habit, date)) return { eligible: false, code: 'habit_not_active_or_due' };
  const periodOptions = { weekStartsOn: (await fetchUserPreferences(schedule.userId)).prefs.weekStartsOn };
  const bounds = getHabitPeriodBounds(habit, date, periodOptions);
  const entries = await listHabitEntries(schedule.userId, schedule.habitId, {
    from: bounds.start,
    to: bounds.end
  });
  const status = getHabitPeriodStatus(habit, entries, date, periodOptions);
  const atMost = String(habit.currentConfig?.direction ?? '').replace('_', '-').includes('most');
  const todayStatus = getHomeHabitStatusSummary(habit, entries, date, periodOptions);
  const actionable = status.required != null
    && (atMost ? !status.hasReports && todayStatus.needsAttention : todayStatus.needsAttention);
  if (!actionable) {
    return { eligible: false, code: status.satisfied ? 'habit_period_satisfied' : 'habit_has_no_goal' };
  }
  return {
    eligible: true,
    opaqueRecordId: schedule.habitId,
    targetDate: date,
    sourceKind: 'habit-reminder',
    sourceIdentity: `habit:${schedule.habitId}`
  };
}

async function resurfacingEligible(schedule: ScheduleRow, date: string, expectedKey?: string | null): Promise<Evaluation> {
  const db = getDb();
  const card = await fetchResurfacingCard(schedule.userId, date);
  if (!card || card.sourceId === 'example-resurfacing' || card.resurfacingKey.startsWith('example-resurfacing:')) {
    return { eligible: false, code: 'resurfacing_empty' };
  }
  if (!isPushEligibleResurfacingCard(card, date)) return { eligible: false, code: 'resurfacing_low_confidence' };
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

  const localDate = fromDate(new Date(`${date}T12:00:00.000Z`), 'UTC').subtract({ days: 6 });
  const rollingStart = `${String(localDate.year).padStart(4, '0')}-${String(localDate.month).padStart(2, '0')}-${String(localDate.day).padStart(2, '0')}`;
  const count = await db.select({ count: sql<number>`count(*)` }).from(reminderDeliveryOutbox)
    .where(and(
      eq(reminderDeliveryOutbox.userId, schedule.userId),
      eq(reminderDeliveryOutbox.kind, 'resurfacing'),
      sql`${reminderDeliveryOutbox.status} IN ('accepted','delivered','unknown')`,
      sql`${reminderDeliveryOutbox.localDay} >= ${rollingStart}`
    )).get();
  if ((count?.count ?? 0) >= 3) return { eligible: false, code: 'resurfacing_weekly_budget' };
  if (await hasRecentRetentionSourceExposure(schedule.userId, card.sourceId, rollingStart)) {
    return { eligible: false, code: 'resurfacing_source_cooldown' };
  }
  const priorSubmission = await db.select({ id: reminderDeliveryOutbox.id }).from(reminderDeliveryOutbox)
    .where(and(
      eq(reminderDeliveryOutbox.userId, schedule.userId),
      sql`${reminderDeliveryOutbox.status} IN ('accepted','delivered','unknown')`,
      sql`json_extract(${reminderDeliveryOutbox.payload}, '$.sourceIdentity') = ${card.sourceId}`,
      sql`${reminderDeliveryOutbox.localDay} >= ${rollingStart}`
    )).limit(1).get();
  if (priorSubmission) return { eligible: false, code: 'resurfacing_source_cooldown' };
  const opaqueRecordId = (card.sourceKind === 'journal-day' || card.sourceKind === 'media-day') && card.sourceId.startsWith('day:')
    ? card.sourceId.slice('day:'.length)
    : card.sourceKind === 'story-event' && card.sourceId.startsWith('event:')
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
    sourceKind: card.sourceKind,
    sourceIdentity: card.sourceId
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
  if (current.kind === 'checkin' || current.kind === 'resurfacing') {
    const inactive = await getDb().select({ nextDueUtc: retentionActivityState.nextDueUtc, completedStage: retentionActivityState.completedStage })
      .from(retentionActivityState).where(eq(retentionActivityState.userId, current.userId)).get();
    if (inactive && (inactive.completedStage >= 3 || (inactive.nextDueUtc && inactive.nextDueUtc <= now.toISOString()))) {
      return { eligible: false, code: 'quiet_after_break' };
    }
  }
  if (current.kind === 'checkin') return await checkinEligible(current.userId, date, now);
  if (current.kind === 'habit') return await habitEligible(current, date);
  if (current.kind === 'resurfacing') return await resurfacingEligible(current, date, expectedResurfacingKey);
  if (current.kind === 'weekly_reflection') {
    const review = await getWeeklyReviewNotificationEligibility(current.userId, now);
    return review.eligibility.eligible
      ? { eligible: true, targetDate: review.weekStart }
      : { eligible: false, code: `weekly_${review.eligibility.reason}` };
  }
  return { eligible: true };
}

function sortedDevices(devices: PushTokenRow[]) {
  return [...devices].sort((left, right) => {
    const bySeen = right.lastSeenAt.localeCompare(left.lastSeenAt);
    return bySeen || left.deviceId.localeCompare(right.deviceId);
  });
}

function compatibleDevices(devices: PushTokenRow[], kind: string) {
  if (kind !== 'weekly_reflection' && kind !== 'reactivation') return sortedDevices(devices);
  return sortedDevices(devices.filter(device => device.routingVersion >= 2));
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

function occurrenceKey(schedules: ScheduleRow[], evaluation: Evaluation, occurrenceDate: string) {
  const primary = schedules[0]!;
  if (schedules[0]!.kind === 'weekly_reflection') {
    return `weekly-review:${primary.userId}:${evaluation.targetDate}`;
  }
  return reminderOccurrenceKey(
    primary.kind as Exclude<ReminderOutboxPayload['kind'], 'weekly_reflection' | 'reactivation'>,
    primary.userId,
    occurrenceDate,
    schedules.map(schedule => schedule.id)
  );
}

async function enqueueOccurrence(
  schedules: ScheduleRow[],
  logicalSchedules: ScheduleRow[],
  evaluation: Evaluation,
  now: Date
) {
  const primary = schedules[0]!;
  const devices = compatibleDevices(await listEnabledPushDeviceTokens(primary.userId), primary.kind);
  const target = devices[0];
  if (!target) return false;
  const occurrenceId = crypto.randomUUID();
  const localDate = localDateKey(now, primary.timezone);
  const expiresAt = new Date(new Date(primary.nextDueUtc).getTime() + MAX_STALE_MS).toISOString();
  const payload: ReminderOutboxPayload = {
    version: 2,
    kind: primary.kind as ReminderOutboxPayload['kind'],
    destination: primary.kind === 'custom'
      ? primary.destination as ReminderOutboxPayload['destination']
      : reminderDestinationForSource(evaluation.sourceKind ?? null, primary.destination as ReminderOutboxPayload['destination']),
    localDate,
    targetDate: evaluation.targetDate ?? localDate,
    sourceKind: evaluation.sourceKind ?? null,
    opaqueRecordId: schedules.length === 1 ? (evaluation.opaqueRecordId ?? null) : null,
    occurrenceId,
    scheduleRefs: schedules.map((schedule) => ({ id: schedule.id, revision: schedule.revision })),
    memberIdentities: schedules.flatMap(schedule => schedule.habitId ? [`habit:${schedule.habitId}`] : []),
    resurfacingKey: evaluation.resurfacingKey ?? null,
    sourceIdentity: schedules.length === 1 ? evaluation.sourceIdentity ?? null : null,
    categoryRef: null,
    activityGeneration: null,
    weekStart: primary.kind === 'weekly_reflection' ? evaluation.targetDate ?? null : null
  };
  reminderOutboxPayloadSchema.parse(payload);
  const key = occurrenceKey(schedules, evaluation, localDate);
  const insert = getDb().insert(reminderDeliveryOutbox).values({
    id: occurrenceId,
    occurrenceKey: key,
    scheduleId: primary.id,
    scheduleRevision: primary.revision,
    userId: primary.userId,
    kind: primary.kind,
    localDay: localDate,
    resurfacingKey: evaluation.resurfacingKey ?? null,
    categoryRef: null,
    activityGeneration: null,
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
  const stored = await getDb().select({ id: reminderDeliveryOutbox.id }).from(reminderDeliveryOutbox)
    .where(eq(reminderDeliveryOutbox.occurrenceKey, key)).get();
  if (stored?.id !== occurrenceId) return false;
  await enqueueBillingAnalytics(primary.userId, 'notification_queued', `notification-queued:${occurrenceId}`, {
    category: primary.kind,
    source_kind: evaluation.sourceKind ?? undefined,
    occurrence_id: occurrenceId
  }).catch(() => undefined);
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
    const priority = (kind: string) => kind === 'habit' || kind === 'custom' ? 0
      : kind === 'weekly_reflection' ? 1 : kind === 'checkin' ? 2 : 3;
    return priority(left[0]!.kind) - priority(right[0]!.kind)
      || left[0]!.nextDueUtc.localeCompare(right[0]!.nextDueUtc);
  });
}

async function habitMemberConsumed(schedule: ScheduleRow, occurrenceDate: string) {
  if (schedule.kind !== 'habit' || !schedule.habitId) return false;
  const identity = `habit:${schedule.habitId}`;
  const consumed = await getDb().select({ id: reminderDeliveryOutbox.id }).from(reminderDeliveryOutbox)
    .where(and(
      eq(reminderDeliveryOutbox.userId, schedule.userId),
      eq(reminderDeliveryOutbox.kind, 'habit'),
      eq(reminderDeliveryOutbox.localDay, occurrenceDate),
      sql`(
        EXISTS (SELECT 1 FROM json_each(${reminderDeliveryOutbox.payload}, '$.memberIdentities') member
          WHERE member.value=${identity})
        OR EXISTS (SELECT 1 FROM json_each(${reminderDeliveryOutbox.payload}, '$.scheduleRefs') ref
          WHERE json_extract(ref.value, '$.id')=${schedule.id})
      )`
    )).limit(1).get();
  return Boolean(consumed);
}

async function enqueueDueReminders(now: Date) {
  const rows = await getDb().select().from(reminderSchedules)
    .where(and(eq(reminderSchedules.enabled, 1), lte(reminderSchedules.nextDueUtc, now.toISOString())))
    .orderBy(sql`CASE
      WHEN ${reminderSchedules.kind} IN ('habit','custom') THEN 0
      WHEN ${reminderSchedules.kind}='weekly_reflection' THEN 1
      WHEN ${reminderSchedules.kind}='checkin' THEN 2
      WHEN ${reminderSchedules.kind}='resurfacing' THEN 3
      ELSE 4 END`, asc(reminderSchedules.nextDueUtc))
    .limit(DUE_BATCH_LIMIT).all();
  const result = { evaluated: rows.length, enqueued: 0, suppressed: 0, skipped: 0 };
  const analyticsTasks: Promise<unknown>[] = [];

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
      const occurrenceDate = localDateKey(now, schedule.timezone);
      if (await habitMemberConsumed(schedule, occurrenceDate)) continue;
      const current = await evaluateSchedule(schedule, now).catch((): Evaluation => ({
        eligible: false,
        code: 'evaluation_unavailable'
      }));
      analyticsTasks.push(enqueueBillingAnalytics(schedule.userId, 'notification_eligibility',
        `notification-eligibility:${schedule.id}:${schedule.revision}:${schedule.nextDueUtc}`, {
          category: schedule.kind,
          reason: current.eligible ? 'eligible' : current.code ?? 'not_eligible',
          source_kind: current.sourceKind ?? undefined
        }).catch(() => undefined));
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
  await Promise.allSettled(analyticsTasks);
  return result;
}

async function enqueueDueReactivations(now: Date) {
  const rows = await getDb().select().from(retentionActivityState)
    .where(and(sql`${retentionActivityState.nextDueUtc} IS NOT NULL`, lte(retentionActivityState.nextDueUtc, now.toISOString())))
    .orderBy(asc(retentionActivityState.nextDueUtc)).limit(DUE_BATCH_LIMIT).all();
  let enqueued = 0;
  let suppressed = 0;
  for (const row of rows) {
    try {
    const settings = await getDb().select().from(reminderAccountSettings)
      .where(eq(reminderAccountSettings.userId, row.userId)).get();
    const timezone = settings?.timezone ?? 'UTC';
    const scheduledStage = row.completedStage < 3 ? 3 : 7;
    const stage = nextReactivationStage({
      baselineLocalDate: localDateKey(new Date(row.baselineAt), timezone),
      todayLocalDate: localDateKey(now, timezone),
      completedStage: row.completedStage as 0 | 3 | 7
    });
    const completedStage = stage ?? scheduledStage;
    const checkin = await getDb().select({ time: reminderSchedules.time }).from(reminderSchedules)
      .where(and(eq(reminderSchedules.userId, row.userId), eq(reminderSchedules.kind, 'checkin'))).limit(1).get();
    const time = checkin?.time ?? '20:30';
    const nextDue = completedStage === 3
      ? reactivationDueUtc(new Date(row.baselineAt), timezone, time, 7)
      : null;
    const advance = getDb().update(retentionActivityState).set({
      completedStage,
      nextDueUtc: nextDue,
      updatedAt: now.toISOString()
    }).where(and(
      eq(retentionActivityState.userId, row.userId),
      eq(retentionActivityState.cycleGeneration, row.cycleGeneration),
      eq(retentionActivityState.completedStage, row.completedStage),
      eq(retentionActivityState.nextDueUtc, row.nextDueUtc!)
    )).toSQL();
    const stageDueUtc = stage ? reactivationDueUtc(new Date(row.baselineAt), timezone, time, stage) : row.nextDueUtc!;
    const dueMs = Date.parse(stageDueUtc);
    if (!settings?.deliveryOptIn || !settings.reactivationEnabled || !row.lastActionAt
      || !stage || !Number.isFinite(dueMs) || now.getTime() < dueMs || now.getTime() - dueMs > MAX_STALE_MS) {
      await executeD1Batch([advance]);
      suppressed += 1;
      continue;
    }
    const devices = compatibleDevices(await listEnabledPushDeviceTokens(row.userId), 'reactivation');
    const target = devices[0];
    if (!target) {
      await executeD1Batch([advance]);
      suppressed += 1;
      continue;
    }
    let destination: ReminderOutboxPayload['destination'] = 'home';
    let targetDate = localDateKey(now, settings.timezone);
    let weekStart: string | null = null;
    let resurfacingKey: string | null = null;
    let sourceKind: ReminderOutboxPayload['sourceKind'] = null;
    let opaqueRecordId: string | null = null;
    let sourceIdentity: string | null = null;
    const review = await getWeeklyReviewNotificationEligibility(row.userId, now).catch(() => null);
    if (review?.eligibility.eligible) {
      destination = 'review';
      targetDate = review.weekStart;
      weekStart = review.weekStart;
    } else {
      const memorySchedule = await getDb().select().from(reminderSchedules).where(and(
        eq(reminderSchedules.userId, row.userId), eq(reminderSchedules.kind, 'resurfacing'), eq(reminderSchedules.enabled, 1)
      )).limit(1).get();
      if (memorySchedule) {
        const memory = await resurfacingEligible(memorySchedule, targetDate).catch(() => ({ eligible: false } as Evaluation));
        if (memory.eligible) {
          destination = reminderDestinationForSource(
            memory.sourceKind ?? null,
            memorySchedule.destination as ReminderOutboxPayload['destination']
          );
          targetDate = memory.targetDate ?? targetDate;
          resurfacingKey = memory.resurfacingKey ?? null;
          sourceKind = memory.sourceKind ?? null;
          opaqueRecordId = memory.opaqueRecordId ?? null;
          sourceIdentity = memory.sourceIdentity ?? null;
        }
      }
    }
    const collision = await getDb().select({ id: reminderDeliveryOutbox.id }).from(reminderDeliveryOutbox).where(and(
      eq(reminderDeliveryOutbox.userId, row.userId), eq(reminderDeliveryOutbox.localDay, localDateKey(now, settings.timezone)),
      destination === 'review' ? eq(reminderDeliveryOutbox.kind, 'weekly_reflection')
        : resurfacingKey ? eq(reminderDeliveryOutbox.resurfacingKey, resurfacingKey) : undefined,
      sql`${reminderDeliveryOutbox.status} IN ('pending','processing','accepted','delivered','unknown')`
    )).limit(1).get();
    if (collision && (destination === 'review' || resurfacingKey)) {
      await executeD1Batch([advance]);
      suppressed += 1;
      continue;
    }
    const occurrenceId = crypto.randomUUID();
    const payload: ReminderOutboxPayload = {
      version: 2, kind: 'reactivation', destination,
      localDate: localDateKey(now, settings.timezone), targetDate, sourceKind, opaqueRecordId,
      occurrenceId, scheduleRefs: [], memberIdentities: [], resurfacingKey,
      sourceIdentity,
      categoryRef: 'reactivation', activityGeneration: row.cycleGeneration, weekStart
    };
    reminderOutboxPayloadSchema.parse(payload);
    const insert = getDb().insert(reminderDeliveryOutbox).values({
      id: occurrenceId,
      occurrenceKey: reactivationOccurrenceKey(row.userId, row.cycleGeneration, stage),
      scheduleId: null, scheduleRevision: null, userId: row.userId, kind: 'reactivation',
      localDay: payload.localDate, resurfacingKey, categoryRef: 'reactivation', activityGeneration: row.cycleGeneration,
      dueUtc: stageDueUtc, expiresAt: new Date(dueMs + MAX_STALE_MS).toISOString(),
      targetDeviceId: target.deviceId, status: 'pending', nextAttemptAt: now.toISOString(),
      payload: JSON.stringify(payload), createdAt: now.toISOString(), updatedAt: now.toISOString()
    }).onConflictDoNothing().toSQL();
    await executeD1Batch([insert, advance]);
    const key = reactivationOccurrenceKey(row.userId, row.cycleGeneration, stage);
    const stored = await getDb().select({ id: reminderDeliveryOutbox.id }).from(reminderDeliveryOutbox)
      .where(eq(reminderDeliveryOutbox.occurrenceKey, key)).get();
    if (stored?.id === occurrenceId) {
      await enqueueBillingAnalytics(row.userId, 'notification_queued', `notification-queued:${occurrenceId}`, {
        category: 'reactivation', stage: String(stage), source_kind: sourceKind ?? undefined,
        occurrence_id: occurrenceId
      }).catch(() => undefined);
      enqueued += 1;
    }
    } catch (error) {
      suppressed += 1;
      console.warn('[reminders] isolated reactivation evaluation failure', {
        userId: row.userId,
        generation: row.cycleGeneration,
        error: error instanceof Error ? error.name : 'unknown'
      });
    }
  }
  return { evaluated: rows.length, enqueued, suppressed };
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

async function finishOutbox(
  row: OutboxRow,
  status: 'accepted' | 'failed' | 'unknown' | 'suppressed',
  code: string | null,
  clock: Date,
  options: { releaseUnsentReservation?: boolean } = {}
) {
  const now = clock.toISOString();
  const changed = await getDb().update(reminderDeliveryOutbox).set({
    status,
    diagnosticCode: code,
    submittedAt: options.releaseUnsentReservation ? null : undefined,
    deliveredAt: status === 'accepted' ? now : row.deliveredAt,
    leaseToken: null,
    leaseExpiresAt: null,
    nextAttemptAt: null,
    updatedAt: now
  }).where(and(eq(reminderDeliveryOutbox.id, row.id), eq(reminderDeliveryOutbox.leaseToken, row.leaseToken!)))
    .returning({ id: reminderDeliveryOutbox.id }).get();
  if (!changed) return;
  const eventName = status === 'accepted' ? 'notification_accepted'
    : status === 'failed' ? 'notification_failed'
      : status === 'unknown' ? 'notification_unknown' : 'notification_eligibility';
  await enqueueBillingAnalytics(row.userId, eventName, `notification-${status}:${row.id}`, {
    category: row.kind,
    reason: code ?? (status === 'accepted' ? 'provider_accepted' : 'suppressed'),
    occurrence_id: row.id,
    delay_ms: Math.max(0, clock.getTime() - Date.parse(row.dueUtc))
  }).catch(() => undefined);
}

async function retryOutbox(row: OutboxRow, code: string, now: Date) {
  const delay = TRANSIENT_BACKOFF_MS[Math.min(row.attempts - 1, TRANSIENT_BACKOFF_MS.length - 1)]!;
  const next = new Date(now.getTime() + delay);
  if (next.toISOString() >= row.expiresAt) {
    await finishOutbox(row, 'suppressed', 'transient_expired', now);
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

async function evaluateStoredSchedule(schedule: ScheduleRow, payload: ReminderOutboxPayload, now: Date): Promise<Evaluation> {
  if (schedule.kind !== 'weekly_reflection') {
    return await evaluateSchedule(schedule, now, payload.resurfacingKey);
  }
  if (!payload.weekStart || await getProjectedPlan(schedule.userId, now.toISOString()) !== 'pro') {
    return { eligible: false, code: 'pro_required' };
  }
  const review = await getWeeklyReviewNotificationEligibility(schedule.userId, now, {
    weekStart: payload.weekStart,
    materialize: false
  }).catch((error: any) => {
    if (error?.statusCode === 400 || error?.statusCode === 404) return null;
    throw error;
  });
  if (!review) return { eligible: false, code: 'weekly_empty_review' };
  return review.eligibility.eligible
    ? { eligible: true, targetDate: review.weekStart }
    : { eligible: false, code: `weekly_${review.eligibility.reason}` };
}

async function reactivationPayloadEligible(row: OutboxRow, payload: ReminderOutboxPayload, now: Date) {
  const state = await getDb().select().from(retentionActivityState).where(eq(retentionActivityState.userId, row.userId)).get();
  const settings = await getDb().select().from(reminderAccountSettings).where(eq(reminderAccountSettings.userId, row.userId)).get();
  if (!state || state.cycleGeneration !== payload.activityGeneration || !settings?.reactivationEnabled) return false;
  if (payload.weekStart) {
    const review = await getWeeklyReviewNotificationEligibility(row.userId, now, {
      weekStart: payload.weekStart, materialize: false
    }).catch((error: any) => {
      if (error?.statusCode === 400 || error?.statusCode === 404) return null;
      throw error;
    });
    return Boolean(review?.eligibility.eligible);
  }
  if (payload.resurfacingKey) {
    const schedule = await getDb().select().from(reminderSchedules).where(and(
      eq(reminderSchedules.userId, row.userId),
      eq(reminderSchedules.kind, 'resurfacing'),
      eq(reminderSchedules.enabled, 1)
    )).limit(1).get();
    if (!schedule) return false;
    // Reactivation replaces automatic memories during a break; source policy
    // still applies, but the automatic category's inactivity pause does not.
    const memory = await resurfacingEligible(schedule, payload.localDate, payload.resurfacingKey);
    return memory.eligible
      && memory.sourceIdentity === payload.sourceIdentity
      && memory.sourceKind === payload.sourceKind;
  }
  return true;
}

async function winsConcurrentBudget(row: OutboxRow, now: Date) {
  const contenders = await getDb().select({ id: reminderDeliveryOutbox.id })
    .from(reminderDeliveryOutbox)
    .where(and(
      eq(reminderDeliveryOutbox.userId, row.userId),
      eq(reminderDeliveryOutbox.localDay, row.localDay),
      sql`${reminderDeliveryOutbox.status} IN ('pending','processing')`,
      sql`${reminderDeliveryOutbox.submittedAt} IS NULL`,
      lte(reminderDeliveryOutbox.nextAttemptAt, now.toISOString()),
      lte(reminderDeliveryOutbox.dueUtc, now.toISOString()),
      gt(reminderDeliveryOutbox.expiresAt, now.toISOString())
    ))
    .orderBy(sql`CASE
      WHEN ${reminderDeliveryOutbox.kind} IN ('habit','custom') THEN 0
      WHEN ${reminderDeliveryOutbox.kind}='weekly_reflection' THEN 1
      WHEN ${reminderDeliveryOutbox.kind}='checkin' THEN 2
      WHEN ${reminderDeliveryOutbox.kind}='resurfacing' THEN 3
      ELSE 4 END`, asc(reminderDeliveryOutbox.createdAt), asc(reminderDeliveryOutbox.id))
    .limit(1).get();
  return contenders?.id === row.id;
}

async function budgetAllows(row: OutboxRow, now: Date) {
  if (!await winsConcurrentBudget(row, now)) return { allowed: false, code: 'concurrent_priority' };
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
    lastDeliveredAt: sql<string | null>`max(${reminderDeliveryOutbox.submittedAt})`
  }).from(reminderDeliveryOutbox).where(and(
    eq(reminderDeliveryOutbox.userId, row.userId),
    eq(reminderDeliveryOutbox.localDay, row.localDay),
    sql`${reminderDeliveryOutbox.submittedAt} IS NOT NULL`
  )).get();
  if ((aggregate?.count ?? 0) >= MAX_DAILY_DELIVERIES_BUDGET) return { allowed: false, code: 'daily_budget' };
  if (aggregate?.lastDeliveredAt
    && now.getTime() - Date.parse(aggregate.lastDeliveredAt) < MIN_DELIVERY_SPACING_MS) {
    return { allowed: false, code: 'delivery_spacing' };
  }
  return { allowed: true, code: null };
}

function privacySafeMessage(row: OutboxRow, payload: ReminderOutboxPayload, token: string, now: Date): FcmMessage {
  const collapseId = `amd-${payload.occurrenceId}`;
  const bodies: Record<ReminderOutboxPayload['kind'], string> = {
    checkin: 'A moment to check in with your day.',
    habit: 'A reminder you set is ready.',
    weekly_reflection: 'Your week in All My Days is ready.',
    resurfacing: 'A memory from your journey is ready.',
    reactivation: payload.destination === 'review'
      ? 'Your recent week is here to revisit.'
      : payload.resurfacingKey
        ? 'A memory is here when you want to revisit it.'
        : 'Pick up your day whenever you are ready.',
    custom: 'A reminder you set is ready.'
  };
  const remainingSeconds = Math.max(0, Math.floor((Date.parse(row.expiresAt) - now.getTime()) / 1000));
  return {
    token,
    notification: { title: 'All My Days', body: bodies[payload.kind] },
    data: {
      destination: payload.destination,
      date: payload.targetDate ?? payload.localDate,
      recordId: payload.opaqueRecordId ?? '',
      occurrenceId: payload.occurrenceId,
      kind: payload.kind,
      sourceKind: payload.sourceKind ?? '',
      routeVersion: '2',
      weekStart: payload.weekStart ?? ''
    },
    android: { ttl: `${remainingSeconds}s`, collapseKey: collapseId, priority: 'NORMAL' },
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
    await finishOutbox(row, 'failed', 'invalid_outbox_payload', now);
    return 'failed';
  }
  const payload = parsed.data;
  if (!await accountDeliveryEnabled(row.userId)) {
    await finishOutbox(row, 'suppressed', 'account_opt_out', now);
    return 'suppressed';
  }
  const schedules = row.kind === 'reactivation' ? [] : await currentScheduleRefs(payload);
  if (row.kind !== 'reactivation' && (schedules.length !== payload.scheduleRefs.length || schedules.some((schedule) => !schedule.enabled))) {
    await finishOutbox(row, 'suppressed', 'schedule_obsolete', now);
    return 'suppressed';
  }
  const eligible: ScheduleRow[] = [];
  if (row.kind === 'reactivation') {
    if (!await reactivationPayloadEligible(row, payload, now)) {
      await finishOutbox(row, 'suppressed', 'reactivation_cycle_changed', now);
      return 'suppressed';
    }
  } else for (const schedule of schedules) {
    const check = await evaluateStoredSchedule(schedule, payload, now);
    if (check.eligible) eligible.push(schedule);
  }
  if (row.kind !== 'reactivation' && !eligible.length) {
    await finishOutbox(row, 'suppressed', 'content_or_entitlement_changed', now);
    return 'suppressed';
  }
  const budget = await budgetAllows(row, now);
  if (!budget.allowed) {
    await finishOutbox(row, 'suppressed', budget.code!, now);
    return 'suppressed';
  }

  const devices = compatibleDevices(await listEnabledPushDeviceTokens(row.userId), row.kind);
  const targetIndex = devices.findIndex((device) => device.deviceId === row.targetDeviceId);
  if (targetIndex < 0) {
    await finishOutbox(row, 'suppressed', 'target_unavailable', now);
    return 'suppressed';
  }
  const candidates = [devices[targetIndex]!, ...devices.filter((_, index) => index !== targetIndex)];
  if (!await reserveReminderSubmission(row.id, row.leaseToken!, now)) {
    await finishOutbox(row, 'suppressed', 'submission_budget_or_lease', now);
    return 'suppressed';
  }
  let deliveredSchedules = eligible;
  for (const device of candidates) {
    const latestDevices = await listEnabledPushDeviceTokens(row.userId);
    const latestSchedules = row.kind === 'reactivation' ? [] : await currentScheduleRefs(payload);
    const reactivationCurrent = row.kind === 'reactivation'
      ? await getDb().select({
          generation: retentionActivityState.cycleGeneration,
          enabled: reminderAccountSettings.reactivationEnabled
        }).from(retentionActivityState)
          .innerJoin(reminderAccountSettings, eq(reminderAccountSettings.userId, retentionActivityState.userId))
          .where(eq(retentionActivityState.userId, row.userId)).get()
      : null;
    if (!await accountDeliveryEnabled(row.userId)
      || !latestDevices.some((current) => current.deviceId === device.deviceId && current.fcmToken === device.fcmToken)
      || (row.kind === 'reactivation'
        && (!reactivationCurrent?.enabled || reactivationCurrent.generation !== payload.activityGeneration))
      || (row.kind !== 'reactivation' && latestSchedules.length !== payload.scheduleRefs.length)
      || latestSchedules.some((schedule) => !schedule.enabled)) {
      await finishOutbox(row, 'suppressed', 'opt_out_or_device_changed', now, { releaseUnsentReservation: true });
      return 'suppressed';
    }
    if (row.kind === 'reactivation' && !await reactivationPayloadEligible(row, payload, now)) {
      await finishOutbox(row, 'suppressed', 'content_or_entitlement_changed', now, { releaseUnsentReservation: true });
      return 'suppressed';
    }
    const stillEligible = await Promise.allSettled(latestSchedules.map((schedule) => (
      evaluateStoredSchedule(schedule, payload, now)
    )));
    if (row.kind !== 'reactivation' && !stillEligible.some((evaluation) => (
      evaluation.status === 'fulfilled' && evaluation.value.eligible
    ))) {
      await finishOutbox(row, 'suppressed', 'content_or_entitlement_changed', now, { releaseUnsentReservation: true });
      return 'suppressed';
    }
    if (row.kind === 'habit') {
      const activeIndexes = stillEligible.flatMap((evaluation, index) => (
        evaluation.status === 'fulfilled' && evaluation.value.eligible ? [index] : []
      ));
      deliveredSchedules = activeIndexes.map(index => latestSchedules[index]!);
      payload.opaqueRecordId = activeIndexes.length === 1 ? latestSchedules[activeIndexes[0]!]!.habitId : null;
      await getDb().update(reminderDeliveryOutbox).set({ payload: JSON.stringify(payload), updatedAt: now.toISOString() })
        .where(and(eq(reminderDeliveryOutbox.id, row.id), eq(reminderDeliveryOutbox.leaseToken, row.leaseToken!))).run();
    }
    const sent = await reminderSender(undefined, privacySafeMessage(row, payload, device.fcmToken, now));
    if (sent.ok) {
      await getDb().update(reminderDeliveryOutbox).set({ targetDeviceId: device.deviceId })
        .where(and(eq(reminderDeliveryOutbox.id, row.id), eq(reminderDeliveryOutbox.leaseToken, row.leaseToken!))).run();
      await finishOutbox(row, 'accepted', null, now);
      for (const schedule of deliveredSchedules) {
        await getDb().update(reminderSchedules).set({ lastDeliveredAt: now.toISOString(), updatedAt: now.toISOString() })
          .where(and(eq(reminderSchedules.id, schedule.id), eq(reminderSchedules.revision, schedule.revision))).run();
      }
      return 'accepted';
    }
    if ('disabled' in sent && sent.disabled) {
      await finishOutbox(row, 'failed', sent.reason, now);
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
      await finishOutbox(row, 'unknown', sent.code, now);
      return 'unknown';
    }
    await finishOutbox(row, 'failed', sent.code, now);
    return 'failed';
  }
  await finishOutbox(row, 'failed', 'all_tokens_invalid', now);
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
    lte(reminderDeliveryOutbox.expiresAt, now.toISOString()),
    sql`${reminderDeliveryOutbox.submittedAt} IS NULL`
  )).run();
  void expired;

  const candidates = await getDb().select().from(reminderDeliveryOutbox)
    .where(and(
      sql`(${reminderDeliveryOutbox.status} = 'pending' OR (${reminderDeliveryOutbox.status} = 'processing' AND ${reminderDeliveryOutbox.leaseExpiresAt} <= ${now.toISOString()}))`,
      lte(reminderDeliveryOutbox.nextAttemptAt, now.toISOString()),
      gt(reminderDeliveryOutbox.expiresAt, now.toISOString())
    ))
    .orderBy(sql`CASE
      WHEN ${reminderDeliveryOutbox.kind} IN ('habit','custom') THEN 0
      WHEN ${reminderDeliveryOutbox.kind}='weekly_reflection' THEN 1
      WHEN ${reminderDeliveryOutbox.kind}='checkin' THEN 2
      WHEN ${reminderDeliveryOutbox.kind}='resurfacing' THEN 3
      ELSE 4 END`, asc(reminderDeliveryOutbox.dueUtc))
    .limit(OUTBOX_BATCH_LIMIT).all();
  const result = { accepted: 0, suppressed: 0, failed: 0, unknown: 0, retried: 0 };
  for (const candidate of candidates) {
    const claimed = await claimOutbox(candidate, now);
    if (!claimed) continue;
    try {
      const outcome = await deliverClaimed(claimed, now);
      if (outcome in result) result[outcome as keyof typeof result] += 1;
    } catch (error) {
      const current = await getDb().select({ submittedAt: reminderDeliveryOutbox.submittedAt })
        .from(reminderDeliveryOutbox).where(eq(reminderDeliveryOutbox.id, claimed.id)).get();
      if (current?.submittedAt) {
        await finishOutbox(claimed, 'unknown', 'dispatch_exception', now);
        result.unknown += 1;
      } else {
        await retryOutbox(claimed, 'dispatch_exception', now);
        result.retried += 1;
      }
      console.warn('[reminders] isolated dispatch failure', {
        occurrenceId: claimed.id,
        error: error instanceof Error ? error.name : 'unknown'
      });
    }
  }
  return result;
}

export async function evaluateAndDispatchReminders(_event?: H3Event, clock = new Date()) {
  const config = getBillingConfig();
  if (!config.reminders.enabled) {
    return { evaluated: 0, enqueued: 0, accepted: 0, suppressed: 0, skipped: 0, failed: 0, unknown: 0, retried: 0 };
  }
  await syncBillingRuntimeProjection();
  const runtime = await getBillingRuntimeState();
  if (!runtime?.reminderDispatchEnabled || runtime.environment !== config.environment) {
    return { evaluated: 0, enqueued: 0, accepted: 0, suppressed: 0, skipped: 0, failed: 0, unknown: 0, retried: 0 };
  }
  const enqueue = await enqueueDueReminders(clock);
  const reactivation = await enqueueDueReactivations(clock);
  const dispatch = await dispatchOutbox(clock);
  return {
    ...enqueue,
    evaluated: enqueue.evaluated + reactivation.evaluated,
    enqueued: enqueue.enqueued + reactivation.enqueued,
    ...dispatch,
    suppressed: enqueue.suppressed + reactivation.suppressed + dispatch.suppressed
  };
}
