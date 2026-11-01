import crypto from 'node:crypto';
import { fromDate, getDayOfWeek } from '@internationalized/date';
import { and, asc, eq, gt, gte, inArray, lte, sql } from 'drizzle-orm';
import type { H3Event } from 'h3';
import { executeD1Batch, getDb } from '~~/server/db/client';
import {
  dayMedia,
  days,
  homeResurfacingSeen,
  accountLifecycle,
  reminderAccountSettings,
  reminderDeliveryOutbox,
  reminderSchedules,
  retentionActivityState
} from '~~/server/db/schema';
import { getBillingRuntimeState } from '~~/server/db/repositories/billing';
import { listHabits, listHabitsForReminderDate, listHabitEntriesBulkPage } from '~~/server/db/repositories/habits';
import { fetchResurfacingCard } from '~~/server/db/repositories/home';
import { fetchUserPreferences } from '~~/server/db/repositories/userPreferences';
import { listEnabledPushDeviceTokens, revokePushDeviceToken } from '~~/server/db/repositories/pushDeviceTokens';
import { getHabitPeriodBounds, getHabitPeriodStatus } from '~~/lib/domain/habitProgress';
import { getHomeHabitStatusSummary, isHabitScheduledOnDate } from '~~/lib/domain/homeHabits';
import { isHabitReminderActionable } from '~~/lib/domain/habitReminders';
import { isPushEligibleResurfacingCard } from '~~/lib/domain/home';
import { semanticJournalPlainText } from '~~/lib/domain/journal';
import {
  isAutomaticNotification,
  REMINDER_KINDS,
  MAX_GROUPED_HABIT_REMINDERS,
  MIN_DELIVERY_SPACING_MS,
  calculateNextDueUtc,
  reminderRecurrenceDays,
  isTimeInQuietHours,
  usesReminderQuietHours,
  localDateKey,
  reminderDestinationForSource,
  reminderOccurrenceKey,
  reminderOutboxPayloadSchema,
  reminderNotificationBody,
  type HabitNotificationPrompt,
  type ReminderOutboxPayload
} from '~~/lib/domain/reminders';
import { sendFcmMessage, type FcmFailureKind, type FcmMessage } from '~~/server/utils/fcm';
import { reminderPreviewUrl } from '~~/server/utils/reminderMediaPreview';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { accountIsArchived } from '~~/server/utils/entitlements';
import { reserveReminderSubmission, recoverUnknownReminderSubmissions } from '~~/server/db/repositories/reminderDelivery';
import { futureReturnReminderState, scheduledReturnReminderStage, nextReactivationStage,
  reactivationDueUtc, RETURN_REMINDER_TIME, reactivationOccurrenceKey, type ReactivationStage } from '~~/lib/domain/retention';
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
  habitPrompt?: HabitNotificationPrompt;
  habitName?: string;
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
    semanticJournalPlainText(day?.text ?? '').length > 0
    || semanticJournalPlainText(day?.journalEntry ?? '').length > 0
    || hasPersistedStatus(day?.statusSelectionsJson ?? null)
    || (media?.count ?? 0) > 0
  );
  const recent = await db.select({ lastTodayForegroundAt: retentionActivityState.lastTodayForegroundAt })
    .from(retentionActivityState).where(eq(retentionActivityState.userId, userId)).get();
  if (recent?.lastTodayForegroundAt && now.getTime() - Date.parse(recent.lastTodayForegroundAt) < 10 * 60_000) {
    return { eligible: false, code: 'today_recently_active' };
  }
  const habitIds = (await listHabits(userId)).filter(item => !item.archivedAt).map(habit => habit.id);
  const actionability = await habitActionability(userId, habitIds, date, periodOptions);
  const activeHabits = [...actionability.values()].some(result => result.eligible);
  return hasContent && !activeHabits
    ? { eligible: false, code: 'checkin_already_complete' }
    : { eligible: true };
}

async function habitActionability(userId: string, ids: string[], date: string, options: Parameters<typeof getHabitPeriodBounds>[2], schedules?: ScheduleRow[]) {
  const results = new Map<string, Evaluation>();
  for (let offset = 0; offset < ids.length; offset += 80) {
    const chunk = ids.slice(offset, offset + 80);
    const habits = await listHabitsForReminderDate(userId, chunk, date);
    const bounds = habits.map(habit => getHabitPeriodBounds(habit, date, options));
    const page = await listHabitEntriesBulkPage(userId, habits.map(habit => habit.id), {
      from: bounds.map(bound => bound.start).sort()[0] ?? date,
      to: bounds.map(bound => bound.end).sort().at(-1) ?? date,
      limit: 8001
    });
    for (const id of chunk) {
      const habit = habits.find(habit => habit.id === id);
      let result: Evaluation = { eligible: false, code: 'habit_not_active_or_due' };
      if (page.truncated) result.code = 'evaluation_unavailable';
      else if (habit && !habit.archivedAt && isHabitScheduledOnDate(habit, date)) {
        const entries = page.entries.filter(entry => entry.habitId === id);
        const schedule = schedules?.find(row => row.habitId === id);
        // Daily check-ins retain their existing Today policy. Explicit schedules
        // can instead support practice before the period becomes urgent.
        let actionable: boolean;
        if (schedule) {
          actionable = isHabitReminderActionable(habit, entries, date,
            schedule.habitReminderMode === 'when_due' ? 'when_due' : 'selected_days', options);
        } else {
          const status = getHabitPeriodStatus(habit, entries, date, options);
          const atMost = String(habit.currentConfig?.direction ?? '').replace('_', '-').includes('most');
          const todayStatus = getHomeHabitStatusSummary(habit, entries, date, options);
          actionable = status.required != null && (atMost ? !status.hasReports && todayStatus.needsAttention : todayStatus.needsAttention);
        }
        const habitPrompt: HabitNotificationPrompt = String(habit.currentConfig?.direction ?? '').replace('_', '-') === 'at-most'
          ? 'report' : schedule?.habitReminderMode === 'when_due' ? 'due'
          : habit.currentConfig?.trackingMode === 'measured' ? 'progress' : 'practice';
        result = actionable ? { eligible: true, opaqueRecordId: id, targetDate: date, habitPrompt, habitName: habit.title,
          sourceKind: 'habit-reminder', sourceIdentity: `habit:${id}` }
          : { eligible: false, code: 'habit_not_active_or_due' };
      }
      results.set(id, result);
    }
  }
  return results;
}

// Fresh per-phase snapshots keep a 200-member group bounded, without caching
// eligibility across reservation/provider calls. Never exceed D1's bind limit.
async function evaluateHabitGroup(schedules: ScheduleRow[], now: Date): Promise<Evaluation[]> {
  const results = new Map<string, Evaluation>();
  const groups = new Map<string, ScheduleRow[]>();
  for (const schedule of schedules) {
    const date = localDateKey(now, schedule.timezone);
    const key = `${schedule.userId}:${date}`;
    const group = groups.get(key) ?? [];
    group.push(schedule);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    const primary = group[0]!;
    if (await accountIsArchived(primary.userId, now)) {
      for (const schedule of group) results.set(schedule.id, { eligible: false, code: 'pro_required' });
      continue;
    }
    const date = localDateKey(now, primary.timezone);
    const allowed = await accountDeliveryEnabled(primary.userId);
    const options = { weekStartsOn: (await fetchUserPreferences(primary.userId)).prefs.weekStartsOn };
    const actionability = await habitActionability(primary.userId, group.flatMap(row => row.habitId ? [row.habitId] : []), date, options, group);
    for (let offset = 0; offset < group.length; offset += 80) {
      const chunk = group.slice(offset, offset + 80);
      const current = await getDb().select().from(reminderSchedules).where(and(
        eq(reminderSchedules.userId, primary.userId), inArray(reminderSchedules.id, chunk.map(row => row.id))
      )).all();
      for (const schedule of chunk) {
        const latest = current.find(row => row.id === schedule.id);
        let result: Evaluation = actionability.get(schedule.habitId ?? '') ?? { eligible: false, code: 'habit_missing' };
        if (!allowed) result = { eligible: false, code: 'account_opt_out' };
        else if (!latest?.enabled || latest.revision !== schedule.revision || latest.kind !== 'habit') result = { eligible: false, code: 'schedule_obsolete' };
        else if (!parseDays(latest.daysOfWeek).includes(getDayOfWeek(fromDate(now, latest.timezone), 'en-US', 'sun'))) {
          result = { eligible: false, code: 'habit_not_active_or_due' };
        }
        results.set(schedule.id, result);
      }
    }
  }
  return schedules.map(schedule => results.get(schedule.id)!);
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
  if (usesReminderQuietHours(current.kind)
    && isTimeInQuietHours(`${String(localNow.hour).padStart(2, '0')}:${String(localNow.minute).padStart(2, '0')}`)) {
    return { eligible: false, code: 'quiet_hours' };
  }
  // T0051 archive: don't invite journaling or habit logging the account can't save.
  if (current.kind !== 'resurfacing' && await accountIsArchived(current.userId, now)) return { eligible: false, code: 'pro_required' };
  const date = localDateKey(now, current.timezone);
  if (current.kind === 'checkin') return await checkinEligible(current.userId, date, now);
  if (current.kind === 'habit') return (await evaluateHabitGroup([current], now))[0]!;
  if (current.kind === 'resurfacing') return await resurfacingEligible(current, date, expectedResurfacingKey);
  return { eligible: false, code: 'unsupported_category' };
}

function sortedDevices(devices: PushTokenRow[]) {
  return [...devices].sort((left, right) => {
    const bySeen = right.lastSeenAt.localeCompare(left.lastSeenAt);
    return bySeen || left.deviceId.localeCompare(right.deviceId);
  });
}

function compatibleDevices(devices: PushTokenRow[], kind: string) {
  if (kind !== 'reactivation') return sortedDevices(devices);
  return sortedDevices(devices.filter(device => device.routingVersion >= 2));
}

async function advanceSchedule(schedule: ScheduleRow, now: Date) {
  const daysOfWeek = parseDays(schedule.daysOfWeek);
  const nextDueUtc = calculateNextDueUtc(schedule.time, reminderRecurrenceDays({ ...schedule, daysOfWeek }), schedule.timezone, now);
  await getDb().update(reminderSchedules).set({ nextDueUtc, updatedAt: now.toISOString() })
    .where(and(
      eq(reminderSchedules.id, schedule.id),
      eq(reminderSchedules.userId, schedule.userId),
      eq(reminderSchedules.revision, schedule.revision),
      eq(reminderSchedules.nextDueUtc, schedule.nextDueUtc)
    )).run();
}

function occurrenceKey(schedules: ScheduleRow[], occurrenceDate: string) {
  const primary = schedules[0]!;
  return reminderOccurrenceKey(
    primary.kind as Exclude<ReminderOutboxPayload['kind'], 'reactivation'>,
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
    destination: reminderDestinationForSource(evaluation.sourceKind ?? null, primary.destination as ReminderOutboxPayload['destination']),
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
    reactivationStage: null
  };
  reminderOutboxPayloadSchema.parse(payload);
  const key = occurrenceKey(schedules, localDate);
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
    nextDueUtc: calculateNextDueUtc(schedule.time, reminderRecurrenceDays({ ...schedule, daysOfWeek: parseDays(schedule.daysOfWeek) }), schedule.timezone, now),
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
    const priority = (kind: string) => kind === 'habit' ? 0
      : kind === 'checkin' ? 1 : 2;
    return priority(left[0]!.kind) - priority(right[0]!.kind)
      || left[0]!.nextDueUtc.localeCompare(right[0]!.nextDueUtc);
  });
}

async function enqueueDueReminders(now: Date) {
  const rows = await getDb().select().from(reminderSchedules)
    .where(and(eq(reminderSchedules.enabled, 1), inArray(reminderSchedules.kind, [...REMINDER_KINDS]), lte(reminderSchedules.nextDueUtc, now.toISOString())))
    .orderBy(sql`CASE
      WHEN ${reminderSchedules.kind}='habit' THEN 0
      WHEN ${reminderSchedules.kind}='checkin' THEN 1
      WHEN ${reminderSchedules.kind}='resurfacing' THEN 2
      ELSE 3 END`, asc(reminderSchedules.nextDueUtc))
    .limit(DUE_BATCH_LIMIT).all();
  const result = { evaluated: 0, enqueued: 0, suppressed: 0, skipped: 0, failed: 0 };
  const analyticsTasks: Promise<unknown>[] = [];

  for (let unit of groupDueSchedules(rows)) {
    // One failing unit must not stop the rest of the tick. It is not advanced, so a
    // transient failure retries next minute; MAX_STALE_MS eventually skips a stuck one.
    try {
      if (unit[0]!.kind === 'habit') {
        const primary = unit[0]!;
        // The global page may cut through an account's due minute. Load its whole
        // group before enqueueing so the next tick cannot send a second half.
        const minuteStart = `${primary.nextDueUtc.slice(0, 16)}:00.000Z`;
        const minuteEnd = new Date(Date.parse(minuteStart) + 60_000).toISOString();
        unit = await getDb().select().from(reminderSchedules).where(and(
          eq(reminderSchedules.userId, primary.userId), eq(reminderSchedules.kind, 'habit'),
          eq(reminderSchedules.enabled, 1), sql`${reminderSchedules.nextDueUtc} >= ${minuteStart}`,
          sql`${reminderSchedules.nextDueUtc} < ${minuteEnd}`, lte(reminderSchedules.nextDueUtc, now.toISOString())
        )).orderBy(asc(reminderSchedules.id)).limit(MAX_GROUPED_HABIT_REMINDERS).all();
      }
      if (!unit.length) continue;
      if (result.evaluated + unit.length > DUE_BATCH_LIMIT + MAX_GROUPED_HABIT_REMINDERS) break;
      result.evaluated += unit.length;
      const dueMs = Math.min(...unit.map((schedule) => Date.parse(schedule.nextDueUtc)));
      if (!Number.isFinite(dueMs) || now.getTime() - dueMs > MAX_STALE_MS
        || (unit[0]!.kind === 'habit'
          && localDateKey(new Date(dueMs), unit[0]!.timezone) !== localDateKey(now, unit[0]!.timezone))) {
        for (const schedule of unit) await advanceSchedule(schedule, now);
        result.skipped += unit.length;
        continue;
      }
      const eligibleSchedules: ScheduleRow[] = [];
      let evaluation: Evaluation = { eligible: false, code: 'not_eligible' };
      const consumedMembers = new Set<string>();
      if (unit[0]!.kind === 'habit') {
        const prior = await getDb().select({ payload: reminderDeliveryOutbox.payload, localDay: reminderDeliveryOutbox.localDay }).from(reminderDeliveryOutbox).where(and(
          eq(reminderDeliveryOutbox.userId, unit[0]!.userId), eq(reminderDeliveryOutbox.kind, 'habit'),
          inArray(reminderDeliveryOutbox.localDay, [...new Set(unit.map(row => localDateKey(now, row.timezone)))])
        )).limit(1000).all();
        for (const row of prior) {
          try {
            const payload = JSON.parse(row.payload) as ReminderOutboxPayload;
            for (const member of payload.memberIdentities ?? []) consumedMembers.add(`${row.localDay}:${member}`);
            for (const ref of payload.scheduleRefs ?? []) consumedMembers.add(`${row.localDay}:${ref.id}`);
          } catch { /* Invalid prior payloads cannot invent member identities. */ }
        }
        if (prior.length === 1000) for (const row of unit) consumedMembers.add(`${localDateKey(now, row.timezone)}:${row.id}`);
      }
      const checks = unit[0]!.kind === 'habit'
        ? await evaluateHabitGroup(unit, now).catch(() => unit.map((): Evaluation => ({ eligible: false, code: 'evaluation_unavailable' })))
        : await Promise.all(unit.map(row => evaluateSchedule(row, now).catch((): Evaluation => ({ eligible: false, code: 'evaluation_unavailable' }))));
      for (const [index, schedule] of unit.entries()) {
        const date = localDateKey(now, schedule.timezone);
        if (consumedMembers.has(`${date}:${schedule.id}`) || consumedMembers.has(`${date}:habit:${schedule.habitId}`)) continue;
        const current = checks[index]!;
        // Grouped reminders are one category occurrence, not 200 analytics jobs.
        if (unit.length === 1) analyticsTasks.push(enqueueBillingAnalytics(schedule.userId, 'notification_eligibility',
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
      if (unit.length > 1) analyticsTasks.push(enqueueBillingAnalytics(unit[0]!.userId, 'notification_eligibility',
        `notification-eligibility-group:${unit[0]!.id}:${unit[0]!.revision}:${unit[0]!.nextDueUtc}`, {
          category: unit[0]!.kind, reason: eligibleSchedules.length ? 'eligible' : 'not_eligible',
          source_kind: evaluation.sourceKind ?? undefined
        }).catch(() => undefined));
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
    } catch {
      result.failed += 1;
      console.error('[reminders] enqueue_unit_failed', { code: 'unit_failed' });
    }
  }
  await Promise.allSettled(analyticsTasks);
  return result;
}

async function enqueueDueReactivations(now: Date) {
  const rows = await getDb().select().from(retentionActivityState)
    .where(and(sql`${retentionActivityState.nextDueUtc} IS NOT NULL`, lte(retentionActivityState.nextDueUtc, now.toISOString()),
      sql`NOT EXISTS (SELECT 1 FROM account_lifecycle a WHERE a.user_id=${retentionActivityState.userId} AND a.state!='active')`))
    .orderBy(asc(retentionActivityState.nextDueUtc)).limit(DUE_BATCH_LIMIT).all();
  let enqueued = 0;
  let suppressed = 0;
  for (const row of rows) {
    try {
      const settings = await getDb().select().from(reminderAccountSettings)
        .where(eq(reminderAccountSettings.userId, row.userId)).get();
      const timezone = settings?.timezone ?? 'UTC';
      const scheduledStage = row.policyVersion === 1 ? scheduledReturnReminderStage(row, timezone) : null;
      const todayStage = row.policyVersion === 1 ? nextReactivationStage({
        baselineLocalDate: localDateKey(new Date(row.baselineAt), timezone),
        todayLocalDate: localDateKey(now, timezone), completedStage: row.completedStage as ReactivationStage
      }) : null;
      const todayDue = todayStage === null ? null : reactivationDueUtc(new Date(row.baselineAt), timezone, RETURN_REMINDER_TIME, todayStage);
      const dayZeroToday = scheduledStage === 0 && row.firstNativeSeenAt
        && localDateKey(new Date(row.firstNativeSeenAt), timezone) === localDateKey(now, timezone);
      const stage = dayZeroToday ? 0 : todayDue && todayDue <= now.toISOString() ? todayStage : scheduledStage;
      const stageDueUtc = stage !== null && stage > 0
        ? reactivationDueUtc(new Date(row.baselineAt), timezone, RETURN_REMINDER_TIME, stage) : row.nextDueUtc!;
      const clock = stage === 0 ? { ...row, dayZeroHandledAt: now.toISOString() }
        : { ...row, completedStage: stage ?? row.completedStage };
      const future = futureReturnReminderState(clock, timezone, now);
      const advance = getDb().update(retentionActivityState).set({ ...future, policyVersion: 1, updatedAt: now.toISOString() })
        .where(and(eq(retentionActivityState.userId, row.userId),
          eq(retentionActivityState.cycleGeneration, row.cycleGeneration),
          eq(retentionActivityState.completedStage, row.completedStage),
          eq(retentionActivityState.nextDueUtc, row.nextDueUtc!))).toSQL();
      const dueMs = Date.parse(stageDueUtc);
      const localNow = fromDate(now, timezone);
      const checkin = await getDb().select({ id: reminderSchedules.id }).from(reminderSchedules)
        .where(and(eq(reminderSchedules.userId, row.userId), eq(reminderSchedules.kind, 'checkin'), eq(reminderSchedules.enabled, 1))).limit(1).get();
      const dayZeroActive = stage === 0 && (!row.firstNativeSeenAt
        || Boolean(row.lastActionAt && row.lastActionAt >= row.firstNativeSeenAt)
        || now.getTime() - Date.parse(row.lastForegroundAt ?? row.firstNativeSeenAt) < 2 * 60 * 60_000);
      if (!settings?.deliveryOptIn || !settings.reactivationEnabled || checkin || stage === null || dayZeroActive
        || isTimeInQuietHours(`${String(localNow.hour).padStart(2, '0')}:${String(localNow.minute).padStart(2, '0')}`)
        || !Number.isFinite(dueMs) || now.getTime() < dueMs || now.getTime() - dueMs > MAX_STALE_MS
        || localDateKey(new Date(dueMs), timezone) !== localDateKey(now, timezone)) {
        await executeD1Batch([advance]);
        suppressed += 1;
        continue;
      }
      const target = compatibleDevices(await listEnabledPushDeviceTokens(row.userId), 'reactivation')[0];
      if (!target) {
        await executeD1Batch([advance]);
        suppressed += 1;
        continue;
      }
      const occurrenceId = crypto.randomUUID();
      const localDate = localDateKey(now, timezone);
      const key = reactivationOccurrenceKey(row.userId, row.cycleGeneration, stage);
      const payload: ReminderOutboxPayload = {
        version: 2, kind: 'reactivation', destination: 'home', localDate, targetDate: localDate,
        sourceKind: null, opaqueRecordId: null, occurrenceId, scheduleRefs: [], memberIdentities: [],
        resurfacingKey: null, sourceIdentity: null, categoryRef: 'reactivation', activityGeneration: row.cycleGeneration,
        reactivationStage: stage
      };
      reminderOutboxPayloadSchema.parse(payload);
      const insert = getDb().insert(reminderDeliveryOutbox).values({
        id: occurrenceId, occurrenceKey: key, scheduleId: null, scheduleRevision: null, userId: row.userId,
        kind: 'reactivation', localDay: localDate, resurfacingKey: null, categoryRef: 'reactivation', activityGeneration: row.cycleGeneration,
        dueUtc: stageDueUtc, expiresAt: new Date(dueMs + MAX_STALE_MS).toISOString(), targetDeviceId: target.deviceId,
        status: 'pending', nextAttemptAt: now.toISOString(), payload: JSON.stringify(payload), createdAt: now.toISOString(), updatedAt: now.toISOString()
      }).onConflictDoNothing().toSQL();
      await executeD1Batch([insert, advance]);
      const stored = await getDb().select({ id: reminderDeliveryOutbox.id }).from(reminderDeliveryOutbox)
        .where(eq(reminderDeliveryOutbox.occurrenceKey, key)).get();
      if (stored?.id !== occurrenceId) continue;
      await enqueueBillingAnalytics(row.userId, 'notification_queued', `notification-queued:${occurrenceId}`, {
        category: 'reactivation', stage: String(stage), occurrence_id: occurrenceId
      }).catch(() => undefined);
      enqueued += 1;
    } catch {
      suppressed += 1;
      console.warn('[reminders] isolated reactivation evaluation failure', { generation: row.cycleGeneration, code: 'evaluation_failed' });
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
  const rows: ScheduleRow[] = [];
  for (let offset = 0; offset < payload.scheduleRefs.length; offset += 80) {
    rows.push(...await getDb().select().from(reminderSchedules)
      .where(inArray(reminderSchedules.id, payload.scheduleRefs.slice(offset, offset + 80).map(ref => ref.id))).all());
  }
  return payload.scheduleRefs.map((ref) => rows.find((row) => row.id === ref.id && row.revision === ref.revision))
    .filter((row): row is ScheduleRow => Boolean(row));
}

async function reactivationPayloadEligible(row: OutboxRow, payload: ReminderOutboxPayload, now: Date) {
  const state = await getDb().select().from(retentionActivityState).where(eq(retentionActivityState.userId, row.userId)).get();
  const settings = await getDb().select().from(reminderAccountSettings).where(eq(reminderAccountSettings.userId, row.userId)).get();
  if (!state || state.cycleGeneration !== payload.activityGeneration || !settings?.reactivationEnabled || payload.resurfacingKey) return false;
  const checkin = await getDb().select({ id: reminderSchedules.id }).from(reminderSchedules)
    .where(and(eq(reminderSchedules.userId, row.userId), eq(reminderSchedules.kind, 'checkin'), eq(reminderSchedules.enabled, 1))).limit(1).get();
  if (checkin) return false;
  if (payload.reactivationStage === 0 && (!state.firstNativeSeenAt
    || Boolean(state.lastActionAt && state.lastActionAt >= state.firstNativeSeenAt)
    || now.getTime() - Date.parse(state.lastForegroundAt ?? state.firstNativeSeenAt) < 2 * 60 * 60_000)) return false;
  const localNow = fromDate(now, settings.timezone);
  return !isTimeInQuietHours(`${String(localNow.hour).padStart(2, '0')}:${String(localNow.minute).padStart(2, '0')}`);
}

async function budgetAllows(row: OutboxRow, now: Date): Promise<{ allowed: boolean; code: string | null; contentRevision?: number }> {
  if (!isAutomaticNotification(row.kind)) return { allowed: true, code: null };
  const lifecycle = await getDb().select({ revision: accountLifecycle.contentRevision }).from(accountLifecycle)
    .where(eq(accountLifecycle.userId, row.userId)).get();
  const contentRevision = lifecycle?.revision ?? 0;
  const recent = await getDb().select({ foreground: retentionActivityState.lastForegroundAt }).from(retentionActivityState)
    .where(eq(retentionActivityState.userId, row.userId)).get();
  if (recent?.foreground && now.getTime() - Date.parse(recent.foreground) < 10 * 60_000) {
    return { allowed: false, code: 'today_recently_active' };
  }
  const windowStart = new Date(now.getTime() - MIN_DELIVERY_SPACING_MS).toISOString();
  const windowEnd = new Date(now.getTime() + MIN_DELIVERY_SPACING_MS).toISOString();
  const explicit = await getDb().select().from(reminderSchedules).where(and(
    eq(reminderSchedules.userId, row.userId), eq(reminderSchedules.enabled, 1),
    sql`${reminderSchedules.kind} IN ('habit','checkin')`,
    gte(reminderSchedules.nextDueUtc, windowStart), lte(reminderSchedules.nextDueUtc, windowEnd)
  )).all();
  for (const schedules of groupDueSchedules(explicit)) {
    const due = new Date(schedules[0]!.nextDueUtc);
    const eligible = schedules[0]!.kind === 'habit'
      ? (await evaluateHabitGroup(schedules, due)).some(value => value.eligible)
      : (await evaluateSchedule(schedules[0]!, due)).eligible;
    if (eligible) {
      return { allowed: false, code: 'user_schedule_priority' };
    }
  }
  return { allowed: true, code: null, contentRevision };
}

function privacySafeMessage(row: OutboxRow, payload: ReminderOutboxPayload, token: string, now: Date,
  context: Parameters<typeof reminderNotificationBody>[1] = {}): FcmMessage {
  const collapseId = `amd-${payload.occurrenceId}`;
  const remainingSeconds = Math.max(0, Math.floor((Date.parse(row.expiresAt) - now.getTime()) / 1000));
  return {
    token,
    notification: { title: 'All My Days', body: reminderNotificationBody(payload, context) },
    data: {
      destination: payload.destination,
      date: payload.targetDate ?? payload.localDate,
      recordId: payload.opaqueRecordId ?? '',
      occurrenceId: payload.occurrenceId,
      kind: payload.kind,
      sourceKind: payload.sourceKind ?? '',
      routeVersion: '2'
    },
    // These are visible alerts. Normal priority can outlive the short TTL in Doze.
    android: { ttl: `${remainingSeconds}s`, collapseKey: collapseId, priority: 'HIGH',
      notification: { channelId: 'reminders' } },
    apns: {
      headers: {
        'apns-collapse-id': collapseId,
        'apns-expiration': String(Math.floor(Date.parse(row.expiresAt) / 1000)),
        'apns-priority': '10',
        'apns-push-type': 'alert'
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
  } else if (row.kind === 'habit') {
    const checks = await evaluateHabitGroup(schedules, now);
    eligible.push(...schedules.filter((_, index) => checks[index]!.eligible));
  } else for (const schedule of schedules) {
    const check = await evaluateSchedule(schedule, now, payload.resurfacingKey);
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

  if (!compatibleDevices(await listEnabledPushDeviceTokens(row.userId), row.kind).length) {
    await finishOutbox(row, 'suppressed', 'target_unavailable', now);
    return 'suppressed';
  }
  if (!await reserveReminderSubmission(row.id, row.leaseToken!, now, budget.contentRevision)) {
    await finishOutbox(row, 'suppressed', 'submission_budget_or_lease', now);
    return 'suppressed';
  }
  // Re-check everything against the latest state once the submission is reserved.
  const latestSchedules = row.kind === 'reactivation' ? [] : await currentScheduleRefs(payload);
  const reactivationCurrent = row.kind === 'reactivation'
    ? await getDb().select({
        generation: retentionActivityState.cycleGeneration,
        enabled: reminderAccountSettings.reactivationEnabled
      }).from(retentionActivityState)
        .innerJoin(reminderAccountSettings, eq(reminderAccountSettings.userId, retentionActivityState.userId))
        .where(eq(retentionActivityState.userId, row.userId)).get()
    : null;
  // Every enabled device rings, like any reminder app; one copy per token.
  const devices = compatibleDevices(await listEnabledPushDeviceTokens(row.userId), row.kind)
    .filter((device, index, all) => all.findIndex(other => other.fcmToken === device.fcmToken) === index);
  if (!await accountDeliveryEnabled(row.userId) || !devices.length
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
  const stillEligible = row.kind === 'habit'
    ? (await evaluateHabitGroup(latestSchedules, now)).map(value => ({ status: 'fulfilled' as const, value }))
    : await Promise.allSettled(latestSchedules.map((schedule) => (
    evaluateSchedule(schedule, now, payload.resurfacingKey)
  )));
  if (row.kind !== 'reactivation' && !stillEligible.some((evaluation) => (
    evaluation.status === 'fulfilled' && evaluation.value.eligible
  ))) {
    await finishOutbox(row, 'suppressed', 'content_or_entitlement_changed', now, { releaseUnsentReservation: true });
    return 'suppressed';
  }
  let deliveredSchedules = eligible;
  if (row.kind === 'habit') {
    const activeIndexes = stillEligible.flatMap((evaluation, index) => (
      evaluation.status === 'fulfilled' && evaluation.value.eligible ? [index] : []
    ));
    deliveredSchedules = activeIndexes.map(index => latestSchedules[index]!);
    payload.opaqueRecordId = activeIndexes.length === 1 ? latestSchedules[activeIndexes[0]!]!.habitId : null;
    await getDb().update(reminderDeliveryOutbox).set({ payload: JSON.stringify(payload), updatedAt: now.toISOString() })
      .where(and(eq(reminderDeliveryOutbox.id, row.id), eq(reminderDeliveryOutbox.leaseToken, row.leaseToken!))).run();
  }
  const habitPrompts = stillEligible.flatMap(evaluation => evaluation.status === 'fulfilled'
    && evaluation.value.eligible && evaluation.value.habitPrompt ? [evaluation.value.habitPrompt] : []);
  const habitNames = stillEligible.flatMap(evaluation => evaluation.status === 'fulfilled'
    && evaluation.value.eligible && evaluation.value.habitName ? [evaluation.value.habitName] : []);
  const sends = await Promise.all(devices.map(async (device) => {
    const message = privacySafeMessage(row, payload, device.fcmToken, now, {
      habitPrompts,
      habitNames,
      localHour: latestSchedules[0] ? fromDate(now, latestSchedules[0].timezone).hour : undefined
    });
    const preview = await reminderPreviewUrl(row.id, device, now).catch(() => null);
    if (preview) {
      message.android!.notification = { ...message.android!.notification, image: preview };
      message.apns!.fcm_options = { image: preview };
      message.apns!.payload!.aps!['mutable-content'] = 1;
    }
    const sent = await reminderSender(undefined, message);
    if (!sent.ok && !sent.disabled && sent.kind === 'invalid_token') {
      await revokePushDeviceToken(row.userId, { deviceId: device.deviceId, fcmToken: device.fcmToken });
    }
    return { device, sent };
  }));

  // A device rejected while another accepts leaves no trace in the outbox (an invalid APNs credential drops every
  // iPhone that way), so each rejection is logged.
  for (const { device, sent } of sends) {
    if (!sent.ok && !sent.disabled) console.warn('[reminders] device_send_failed', { platform: device.platform, kind: sent.kind, code: sent.code });
  }
  // One device accepting is a delivered reminder: retrying would ring the others twice.
  const accepted = sends.find(({ sent }) => sent.ok);
  if (accepted) {
    await getDb().update(reminderDeliveryOutbox).set({ targetDeviceId: accepted.device.deviceId })
      .where(and(eq(reminderDeliveryOutbox.id, row.id), eq(reminderDeliveryOutbox.leaseToken, row.leaseToken!))).run();
    await finishOutbox(row, 'accepted', null, now);
    for (const schedule of deliveredSchedules) {
      await getDb().update(reminderSchedules).set({ lastDeliveredAt: now.toISOString(), updatedAt: now.toISOString() })
        .where(and(eq(reminderSchedules.id, schedule.id), eq(reminderSchedules.revision, schedule.revision))).run();
    }
    return 'accepted';
  }
  const failures = sends.flatMap(({ sent }) => sent.ok ? [] : [sent]);
  const disabled = failures.find(sent => sent.disabled);
  if (disabled?.disabled) {
    await finishOutbox(row, 'failed', disabled.reason, now);
    return 'failed';
  }
  const byKind = (kind: FcmFailureKind) => failures.find(sent => !sent.disabled && sent.kind === kind) as { code: string } | undefined;
  const unknown = byKind('unknown');
  if (unknown) {
    await finishOutbox(row, 'unknown', unknown.code, now);
    return 'unknown';
  }
  const transient = byKind('transient');
  if (transient) {
    await retryOutbox(row, transient.code, now);
    return 'retried';
  }
  const reason = byKind('permanent') ?? byKind('device_unreachable');
  await finishOutbox(row, 'failed', reason?.code ?? 'all_tokens_invalid', now);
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
      WHEN ${reminderDeliveryOutbox.kind}='habit' THEN 0
      WHEN ${reminderDeliveryOutbox.kind}='checkin' THEN 1
      WHEN ${reminderDeliveryOutbox.kind}='resurfacing' THEN 2
      ELSE 3 END`, asc(reminderDeliveryOutbox.dueUtc))
    .limit(OUTBOX_BATCH_LIMIT).all();
  const result = { accepted: 0, suppressed: 0, failed: 0, unknown: 0, retried: 0 };
  for (const candidate of candidates) {
    const claimed = await claimOutbox(candidate, now);
    if (!claimed) continue;
    try {
      const outcome = await deliverClaimed(claimed, now);
      if (outcome in result) result[outcome as keyof typeof result] += 1;
    } catch {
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
        code: 'dispatch_failed'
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
    failed: enqueue.failed + dispatch.failed,
    suppressed: enqueue.suppressed + reactivation.suppressed + dispatch.suppressed
  };
}
