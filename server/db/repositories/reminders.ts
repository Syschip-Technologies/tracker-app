import crypto from 'node:crypto';
import { and, asc, eq, sql } from 'drizzle-orm';
import { createError } from 'h3';
import { executeD1Batch, getDb } from '../client';
import {
  accountLifecycle,
  habits,
  reminderAccountSettings,
  reminderDeliveryOutbox,
  reminderSchedules,
  retentionActivityState
} from '../schema';
import { getAccountBillingStatus } from '~~/server/utils/entitlements';
import { fetchLegacyReminderPreference } from './userPreferences';
import { PLAN_LIMITS, type PlanId } from '~~/lib/domain/billing';
import {
  calculateNextDueUtc,
  HABIT_REMINDER_MODES,
  reminderRecurrenceDays,
  isValidReminderTimezone,
  reminderScheduleSchema,
  validateScheduleTime,
  type ReminderAccountSettings,
  type ReminderDestination,
  type ReminderKind,
  type HabitReminderMode,
  type ReminderSchedule
} from '~~/lib/domain/reminders';
import { futureReturnReminderState } from '~~/lib/domain/retention';
import { enqueueBillingAnalytics } from './billingAnalytics';

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6] as const;
const MAX_CUSTOM_LABEL_LENGTH = 60;
const nowIso = () => new Date().toISOString();

type ScheduleRow = typeof reminderSchedules.$inferSelect;

function futureReactivationState(
  activity: typeof retentionActivityState.$inferSelect,
  timezone: string,
  now: Date
) {
  return { ...futureReturnReminderState(activity, timezone, now), policyVersion: 1 };
}

export interface CreateScheduleInput {
  kind: ReminderKind;
  habitId?: string | null;
  title?: string | null;
  destination?: ReminderDestination;
  time: string;
  daysOfWeek: number[];
  habitReminderMode?: HabitReminderMode;
  timezone: string;
  enabled?: boolean;
}

export interface UpdateScheduleInput {
  expectedRevision?: number;
  title?: string | null;
  destination?: ReminderDestination;
  time?: string;
  daysOfWeek?: number[];
  habitReminderMode?: HabitReminderMode;
  timezone?: string;
  enabled?: boolean;
}

export interface UpdateReminderAccountSettingsInput {
  deliveryOptIn?: boolean;
  timezone?: string;
  reactivationEnabled?: boolean;
  photoPreviewsEnabled?: boolean;
  contextualOfferState?: 'shown' | 'dismissed';
}

function parseDays(value: string): number[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function mapSchedule(row: ScheduleRow): ReminderSchedule {
  return reminderScheduleSchema.parse({
    id: row.id,
    userId: row.userId,
    kind: row.kind,
    habitId: row.habitId ?? null,
    title: row.title ?? null,
    destination: row.destination,
    time: row.time,
    daysOfWeek: parseDays(row.daysOfWeek),
    habitReminderMode: row.habitReminderMode,
    timezone: row.timezone,
    enabled: Boolean(row.enabled),
    pausedDueToDowngrade: Boolean(row.pausedDueToDowngrade),
    revision: row.revision,
    nextDueUtc: row.nextDueUtc,
    lastDeliveredAt: row.lastDeliveredAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  });
}

function normalizedDays(days: number[]): number[] {
  return [...new Set(days)].sort((a, b) => a - b);
}

function defaultDestination(kind: ReminderKind): ReminderDestination {
  if (kind === 'checkin') return 'home';
  if (kind === 'habit') return 'habits';
  if (kind === 'resurfacing') return 'home';
  return 'home';
}

function billingUnavailable(): never {
  throw createError({
    statusCode: 503,
    statusMessage: 'Billing verification is temporarily unavailable',
    data: { code: 'billing_unavailable', message: 'Retry billing verification before enabling this reminder.' }
  });
}

async function expansionPlan(userId: string, advanced: boolean): Promise<PlanId> {
  const status = await getAccountBillingStatus(userId);
  if (advanced && status.plan !== 'pro'
    && (status.accessStatus === 'verification_unavailable' || status.accessStatus === 'purchase_pending')) {
    billingUnavailable();
  }
  return status.plan;
}

function assertScheduleShape(input: {
  kind: ReminderKind;
  habitId?: string | null;
  title?: string | null;
  destination: ReminderDestination;
  time: string;
  daysOfWeek: number[];
  habitReminderMode: HabitReminderMode;
  timezone: string;
}) {
  if (!HABIT_REMINDER_MODES.includes(input.habitReminderMode)
    || (input.kind !== 'habit' && input.habitReminderMode !== 'selected_days')) {
    throw createError({ statusCode: 400, statusMessage: 'Due-only mode is available only for habit reminders.' });
  }
  const timeResult = validateScheduleTime(input.time, input.kind);
  if (!timeResult.valid) {
    throw createError({ statusCode: 400, statusMessage: timeResult.error });
  }
  if (!isValidReminderTimezone(input.timezone)) {
    throw createError({ statusCode: 400, statusMessage: 'Select a valid IANA timezone.' });
  }
  const days = normalizedDays(input.daysOfWeek);
  if (!days.length || days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
    throw createError({ statusCode: 400, statusMessage: 'Select at least one valid weekday.' });
  }
  if ((input.kind === 'checkin' || input.kind === 'resurfacing')
    && days.join(',') !== EVERY_DAY.join(',')) {
    throw createError({ statusCode: 400, statusMessage: 'Check-in and resurfacing schedules run every day.' });
  }
  if (input.kind === 'habit' && !input.habitId) {
    throw createError({ statusCode: 400, statusMessage: 'Choose an active habit for this reminder.' });
  }
  if (input.kind !== 'habit' && input.habitId) {
    throw createError({ statusCode: 400, statusMessage: 'Only habit reminders can reference a habit.' });
  }
  const title = input.title?.trim() || null;
  if (input.kind === 'custom' && !title) {
    throw createError({ statusCode: 400, statusMessage: 'Add a short label for this custom reminder.' });
  }
  if (title && title.length > MAX_CUSTOM_LABEL_LENGTH) {
    throw createError({ statusCode: 400, statusMessage: `Reminder labels can be at most ${MAX_CUSTOM_LABEL_LENGTH} characters.` });
  }
  if (input.kind === 'habit' && input.destination !== 'habits') {
    throw createError({ statusCode: 400, statusMessage: 'Habit reminders open Habits.' });
  }
  if (input.kind === 'checkin' && input.destination !== 'home') {
    throw createError({ statusCode: 400, statusMessage: 'Daily check-ins open Today.' });
  }
}

function isAdvanced(kind: ReminderKind) {
  return kind === 'custom';
}

function quotaError(plan: PlanId, kind: ReminderKind, used: number): never {
  const limit = kind === 'habit'
    ? PLAN_LIMITS[plan].maxHabitSchedules
    : PLAN_LIMITS[plan].maxAccountSchedules;
  throw createError({
    statusCode: 409,
    statusMessage: kind === 'habit'
      ? 'The per-habit reminder allowance has been reached.'
      : 'The account reminder allowance has been reached.',
    data: {
      code: 'quota_exceeded',
      resource: 'reminder_schedules',
      used,
      limit,
      requestedDelta: 1,
      remainingCapacity: Math.max(0, limit - used)
    }
  });
}

function databaseMessage(error: unknown) {
  const values: string[] = [];
  let cursor = error as { message?: string; cause?: unknown } | undefined;
  while (cursor && values.length < 6) {
    if (cursor.message) values.push(cursor.message);
    cursor = cursor.cause as typeof cursor;
  }
  return values.join(' ');
}

async function countSchedules(userId: string, kind: ReminderKind) {
  const condition = kind === 'habit'
    ? sql`${reminderSchedules.kind} = 'habit' AND ${reminderSchedules.enabled} = 1`
    : sql`${reminderSchedules.kind} NOT IN ('habit', 'resurfacing')`;
  const row = await getDb().select({ count: sql<number>`count(*)` })
    .from(reminderSchedules)
    .where(and(eq(reminderSchedules.userId, userId), condition))
    .get();
  return row?.count ?? 0;
}

async function mapCreateError(error: unknown, userId: string, plan: PlanId, kind: ReminderKind): Promise<never> {
  if (kind === 'habit' && databaseMessage(error).includes('UNIQUE constraint failed')) {
    throw createError({ statusCode: 409, statusMessage: 'This habit already has a reminder. Reload it before editing.',
      data: { code: 'reminder_already_exists' } });
  }
  if (databaseMessage(error).includes('habit_reminder_unavailable')) {
    throw createError({ statusCode: 400, statusMessage: 'This habit is archived or no longer exists.' });
  }
  if (!databaseMessage(error).includes('quota_exceeded:reminder_schedules')) throw error;
  quotaError(plan, kind, await countSchedules(userId, kind));
}

export async function ensureReminderAccountSettings(userId: string, suggestedTimezone?: string): Promise<ReminderAccountSettings> {
  const db = getDb();
  let row = await db.select().from(reminderAccountSettings)
    .where(eq(reminderAccountSettings.userId, userId)).get();
  if (row) {
    return {
      deliveryOptIn: Boolean(row.deliveryOptIn),
      timezone: row.timezone,
      legacyMigratedAt: row.legacyMigratedAt ?? null,
      reactivationEnabled: Boolean(row.reactivationEnabled),
      photoPreviewsEnabled: Boolean(row.photoPreviewsEnabled),
      contextualOfferState: row.contextualOfferState as ReminderAccountSettings['contextualOfferState']
    };
  }

  const legacy = await fetchLegacyReminderPreference(userId);
  const timezone = legacy.storyTimeZone && isValidReminderTimezone(legacy.storyTimeZone)
    ? legacy.storyTimeZone
    : suggestedTimezone && isValidReminderTimezone(suggestedTimezone)
      ? suggestedTimezone
      : 'UTC';
  const now = nowIso();
  const settingsInsert = db.insert(reminderAccountSettings).values({
    userId,
    deliveryOptIn: 0,
    reactivationEnabled: legacy.present ? 0 : 1,
    notificationDefaultsVersion: legacy.present ? 0 : 1,
    timezone,
    legacyMigratedAt: now,
    createdAt: now,
    updatedAt: now
  }).onConflictDoNothing().toSQL();

  const statements = [];
  if (legacy.present) {
    const time = validateScheduleTime(legacy.time).valid ? legacy.time : '20:00';
    statements.push({
      sql: `INSERT INTO reminder_schedules
        (id, user_id, kind, destination, time, days_of_week, timezone, enabled, revision, next_due_utc, created_at, updated_at)
        SELECT ?, ?, 'checkin', 'home', ?, ?, ?, 0, 1, ?, ?, ?
        WHERE NOT EXISTS (SELECT 1 FROM reminder_account_settings WHERE user_id=?)
          AND NOT EXISTS (SELECT 1 FROM reminder_schedules WHERE user_id=? AND kind NOT IN ('habit', 'resurfacing'))`,
      params: [crypto.randomUUID(), userId, time, JSON.stringify(EVERY_DAY), timezone,
        calculateNextDueUtc(time, [...EVERY_DAY], timezone), now, now, userId, userId]
    });
  }
  statements.push({
    sql: `INSERT INTO reminder_schedules
      (id,user_id,kind,destination,time,days_of_week,timezone,enabled,revision,next_due_utc,created_at,updated_at)
      SELECT ?,?,'resurfacing','home','09:00',?,?,1,1,?,?,?
      WHERE NOT EXISTS (SELECT 1 FROM reminder_account_settings WHERE user_id=?)
        AND NOT EXISTS (SELECT 1 FROM reminder_schedules WHERE user_id=? AND kind='resurfacing')`,
    params: [crypto.randomUUID(), userId, JSON.stringify(EVERY_DAY), timezone,
      calculateNextDueUtc('09:00', [...EVERY_DAY], timezone), now, now, userId, userId]
  });
  await executeD1Batch([...statements, settingsInsert]);

  row = await db.select().from(reminderAccountSettings)
    .where(eq(reminderAccountSettings.userId, userId)).get();
  if (!row) throw new Error('[reminders] reminder_account_settings_create_failed');
  return {
    deliveryOptIn: Boolean(row.deliveryOptIn),
    timezone: row.timezone,
    legacyMigratedAt: row.legacyMigratedAt ?? null,
    reactivationEnabled: Boolean(row.reactivationEnabled),
    photoPreviewsEnabled: Boolean(row.photoPreviewsEnabled),
    contextualOfferState: row.contextualOfferState as ReminderAccountSettings['contextualOfferState']
  };
}

/** Operator-only, one-time backfill. Never call on reads: later deletions stay deleted. */
export async function backfillMissingMemoriesSchedules(now = new Date(), limit = 100) {
  const candidates = await getDb().select({ userId: accountLifecycle.userId }).from(accountLifecycle)
    .where(and(eq(accountLifecycle.state, 'active'), sql`NOT EXISTS (
      SELECT 1 FROM reminder_schedules s WHERE s.user_id=${accountLifecycle.userId} AND s.kind='resurfacing'
    )`)).orderBy(asc(accountLifecycle.userId)).limit(limit).all();
  const stamp = now.toISOString();
  for (const { userId } of candidates) {
    const settings = await ensureReminderAccountSettings(userId);
    // The final condition is atomic with insertion, so concurrent backfills or
    // user-created schedules cannot duplicate a default or overwrite an opt-out.
    await executeD1Batch([{
      sql: `INSERT INTO reminder_schedules
        (id,user_id,kind,destination,time,days_of_week,timezone,enabled,revision,next_due_utc,created_at,updated_at)
        SELECT ?,?,'resurfacing','home','09:00',?,?,1,1,?,?,?
        WHERE EXISTS (SELECT 1 FROM account_lifecycle WHERE user_id=? AND state='active')
          AND NOT EXISTS (SELECT 1 FROM reminder_schedules WHERE user_id=? AND kind='resurfacing')`,
      params: [crypto.randomUUID(), userId, JSON.stringify(EVERY_DAY), settings.timezone,
        calculateNextDueUtc('09:00', [...EVERY_DAY], settings.timezone, now), stamp, stamp, userId, userId]
    }]);
  }
  return { processed: candidates.length };
}

export async function updateReminderAccountSettings(
  userId: string,
  input: UpdateReminderAccountSettingsInput,
  options: { now?: Date } = {}
): Promise<ReminderAccountSettings> {
  const current = await ensureReminderAccountSettings(userId);
  const timezone = input.timezone ?? current.timezone;
  if (!isValidReminderTimezone(timezone)) {
    throw createError({ statusCode: 400, statusMessage: 'Select a valid IANA timezone.' });
  }
  const clock = options.now ?? new Date();
  const now = clock.toISOString();
  const db = getDb();
  const statements = [db.update(reminderAccountSettings).set({
    ...(input.deliveryOptIn === undefined ? {} : { deliveryOptIn: input.deliveryOptIn ? 1 : 0 }),
    ...(input.timezone === undefined ? {} : { timezone }),
    ...(input.reactivationEnabled === undefined ? {} : { reactivationEnabled: input.reactivationEnabled ? 1 : 0 }),
    ...(input.photoPreviewsEnabled === undefined ? {} : { photoPreviewsEnabled: input.photoPreviewsEnabled ? 1 : 0 }),
    ...(input.contextualOfferState === undefined ? {} : { contextualOfferState: input.contextualOfferState }),
    updatedAt: now
  }).where(eq(reminderAccountSettings.userId, userId)).toSQL()];
  const shouldAdvanceSchedules = (input.deliveryOptIn === true && !current.deliveryOptIn)
    || (input.timezone !== undefined && timezone !== current.timezone);
  const shouldAdvanceReactivation = shouldAdvanceSchedules
    || (input.reactivationEnabled === true && !current.reactivationEnabled);
  const schedules = shouldAdvanceSchedules || shouldAdvanceReactivation
    ? await listReminderSchedules(userId) : [];
  if (shouldAdvanceSchedules) {
    for (const schedule of schedules) {
      statements.push(db.update(reminderSchedules).set({
        timezone, revision: sql`${reminderSchedules.revision} + 1`, updatedAt: now,
        nextDueUtc: calculateNextDueUtc(schedule.time, reminderRecurrenceDays(schedule), timezone, clock)
      }).where(and(eq(reminderSchedules.userId, userId), eq(reminderSchedules.id, schedule.id),
        eq(reminderSchedules.revision, schedule.revision))).toSQL());
    }
  }
  if (shouldAdvanceReactivation) {
    const activity = await db.select().from(retentionActivityState)
      .where(eq(retentionActivityState.userId, userId)).get();
    if (activity) {
      const future = futureReactivationState(activity, timezone, clock);
      statements.push(db.update(retentionActivityState).set({ ...future, updatedAt: now })
        .where(and(eq(retentionActivityState.userId, userId),
          eq(retentionActivityState.cycleGeneration, activity.cycleGeneration),
          eq(retentionActivityState.completedStage, activity.completedStage),
          sql`${retentionActivityState.nextDueUtc} IS ${activity.nextDueUtc}`)).toSQL());
      // A concurrent activity/cron write may have invalidated the computed
      // future. Wake the existing normalizer without overwriting its progress.
      statements.push({
        sql: `UPDATE retention_activity_state SET policy_version=0,next_due_utc=?,updated_at=?
          WHERE user_id=? AND NOT (policy_version=1 AND updated_at=?
            AND completed_stage=? AND next_due_utc IS ?)`,
        params: [now, now, userId, now, future.completedStage, future.nextDueUtc]
      });
    }
  }
  if (input.deliveryOptIn === false || input.reactivationEnabled === false || timezone !== current.timezone) {
    statements.push(db.update(reminderDeliveryOutbox).set({
      status: 'suppressed', diagnosticCode: 'account_settings_changed', updatedAt: now
    }).where(and(eq(reminderDeliveryOutbox.userId, userId),
      sql`${reminderDeliveryOutbox.status} IN ('pending', 'processing')`,
      input.deliveryOptIn === false || timezone !== current.timezone
        ? sql`1=1`
        : eq(reminderDeliveryOutbox.kind, 'reactivation'),
      sql`${reminderDeliveryOutbox.submittedAt} IS NULL`)).toSQL());
  }
  await executeD1Batch(statements);
  const preferenceEvents = [
    input.deliveryOptIn !== undefined && input.deliveryOptIn !== current.deliveryOptIn
      ? { category: 'master', enabled: input.deliveryOptIn } : null,
    input.reactivationEnabled !== undefined && input.reactivationEnabled !== current.reactivationEnabled
      ? { category: 'reactivation', enabled: input.reactivationEnabled } : null,
    input.photoPreviewsEnabled !== undefined && input.photoPreviewsEnabled !== current.photoPreviewsEnabled
      ? { category: 'photo_previews', enabled: input.photoPreviewsEnabled } : null
  ].filter((item): item is { category: 'master' | 'reactivation' | 'photo_previews'; enabled: boolean } => Boolean(item));
  await Promise.allSettled(preferenceEvents.map(({ category, enabled }) => (
    enqueueBillingAnalytics(userId, 'notification_preference_changed',
      `notification-preference:${userId}:${category}:${enabled}:${now}`, {
        category, reason: enabled ? 'enabled' : 'disabled'
      })
  )));
  return ensureReminderAccountSettings(userId);
}

export async function claimContextualReminderOffer(userId: string) {
  await ensureReminderAccountSettings(userId);
  const clock = new Date();
  const now = clock.toISOString();
  const claimed = await getDb().update(reminderAccountSettings).set({
    contextualOfferState: 'shown',
    updatedAt: now
  }).where(and(
    eq(reminderAccountSettings.userId, userId),
    eq(reminderAccountSettings.contextualOfferState, 'available')
  )).returning({ userId: reminderAccountSettings.userId }).get();
  return Boolean(claimed);
}

export async function listReminderSchedules(userId: string): Promise<ReminderSchedule[]> {
  await ensureReminderAccountSettings(userId);
  const rows = await getDb().select().from(reminderSchedules)
    .where(eq(reminderSchedules.userId, userId))
    .orderBy(asc(reminderSchedules.createdAt)).all();
  return rows.map(mapSchedule);
}

export async function getReminderSchedule(userId: string, id: string): Promise<ReminderSchedule | null> {
  const row = await getDb().select().from(reminderSchedules)
    .where(and(eq(reminderSchedules.userId, userId), eq(reminderSchedules.id, id))).get();
  return row ? mapSchedule(row) : null;
}

export async function createReminderSchedule(userId: string, input: CreateScheduleInput): Promise<ReminderSchedule> {
  await ensureReminderAccountSettings(userId);
  const db = getDb();
  const plan = input.kind === 'habit' ? 'free' : await expansionPlan(userId, isAdvanced(input.kind));
  const days = normalizedDays(input.daysOfWeek);
  const destination = input.destination ?? defaultDestination(input.kind);
  const habitReminderMode = input.habitReminderMode ?? 'selected_days';
  const recurrence = { kind: input.kind, habitReminderMode, daysOfWeek: days };
  assertScheduleShape({ ...input, destination, daysOfWeek: days, habitReminderMode });
  if (isAdvanced(input.kind) && plan !== 'pro') quotaError(plan, input.kind, await countSchedules(userId, input.kind));

  if (input.kind === 'habit') {
    const habit = await db.select({ id: habits.id }).from(habits)
      .where(and(eq(habits.userId, userId), eq(habits.id, input.habitId!), sql`${habits.archivedAt} IS NULL`)).get();
    if (!habit) throw createError({ statusCode: 400, statusMessage: 'Choose an active habit for this reminder.' });
  }

  const used = await countSchedules(userId, input.kind);
  const limit = input.kind === 'habit' ? PLAN_LIMITS[plan].maxHabitSchedules : PLAN_LIMITS[plan].maxAccountSchedules;
  if (input.kind !== 'resurfacing' && input.kind !== 'habit' && used >= limit) quotaError(plan, input.kind, used);

  const id = crypto.randomUUID();
  const now = nowIso();
  try {
    await db.insert(reminderSchedules).values({
      id,
      userId,
      kind: input.kind,
      habitId: input.habitId ?? null,
      title: input.title?.trim() || null,
      destination,
      time: input.time,
      daysOfWeek: JSON.stringify(days),
      habitReminderMode,
      timezone: input.timezone,
      enabled: input.enabled === true ? 1 : 0,
      pausedDueToDowngrade: 0,
      revision: 1,
      nextDueUtc: calculateNextDueUtc(input.time, reminderRecurrenceDays(recurrence), input.timezone),
      createdAt: now,
      updatedAt: now
    }).run();
  } catch (error) {
    await mapCreateError(error, userId, plan, input.kind);
  }
  const created = await getReminderSchedule(userId, id);
  if (!created) throw new Error('[reminders] reminder_schedule_create_failed');
  return created;
}

export async function updateReminderSchedule(
  userId: string,
  id: string,
  patch: UpdateScheduleInput,
  options: { now?: Date } = {}
): Promise<ReminderSchedule> {
  const existing = await getReminderSchedule(userId, id);
  if (!existing) throw createError({ statusCode: 404, statusMessage: 'Schedule not found' });
  if (patch.expectedRevision !== undefined && patch.expectedRevision !== existing.revision) {
    throw createError({ statusCode: 409, data: { code: 'reminder_revision_conflict' },
      statusMessage: 'This reminder changed elsewhere. Reload it before saving again.' });
  }
  const next = {
    ...existing,
    title: patch.title === undefined ? existing.title : patch.title,
    destination: patch.destination ?? existing.destination,
    time: patch.time ?? existing.time,
    daysOfWeek: normalizedDays(patch.daysOfWeek ?? existing.daysOfWeek),
    habitReminderMode: patch.habitReminderMode ?? existing.habitReminderMode,
    timezone: patch.timezone ?? existing.timezone,
    enabled: patch.enabled ?? existing.enabled
  };
  assertScheduleShape(next);

  const plan = existing.kind === 'habit' ? 'free' : await expansionPlan(userId, next.enabled && !existing.enabled && isAdvanced(existing.kind));
  if (next.enabled && !existing.enabled && isAdvanced(existing.kind) && plan !== 'pro') {
    quotaError(plan, existing.kind, await countSchedules(userId, existing.kind));
  }
  if (existing.kind === 'habit') {
    const habit = await getDb().select({ id: habits.id }).from(habits)
      .where(and(eq(habits.userId, userId), eq(habits.id, existing.habitId!), sql`${habits.archivedAt} IS NULL`)).get();
    if (!habit && next.enabled) throw createError({ statusCode: 400, statusMessage: 'This habit is archived or no longer exists.' });
  }

  const clock = options.now ?? new Date();
  const now = clock.toISOString();
  try {
    const updated = await getDb().update(reminderSchedules).set({
      title: next.title?.trim() || null,
      destination: next.destination,
      time: next.time,
      daysOfWeek: JSON.stringify(next.daysOfWeek),
      habitReminderMode: next.habitReminderMode,
      timezone: next.timezone,
      enabled: next.enabled ? 1 : 0,
      pausedDueToDowngrade: patch.enabled === undefined ? (existing.pausedDueToDowngrade ? 1 : 0) : 0,
      revision: (patch.expectedRevision ?? existing.revision) + 1,
      nextDueUtc: calculateNextDueUtc(next.time, reminderRecurrenceDays(next), next.timezone, clock),
      updatedAt: now
    }).where(and(eq(reminderSchedules.userId, userId), eq(reminderSchedules.id, id),
      eq(reminderSchedules.revision, patch.expectedRevision ?? existing.revision))).returning({ id: reminderSchedules.id }).get();
    if (!updated) throw createError({ statusCode: 409, data: { code: 'reminder_revision_conflict' },
      statusMessage: 'This reminder changed elsewhere. Reload it before saving again.' });
  } catch (error) {
    await mapCreateError(error, userId, plan, existing.kind);
  }
  await getDb().update(reminderDeliveryOutbox).set({
    status: 'suppressed',
    diagnosticCode: 'schedule_revised',
    updatedAt: now
  }).where(and(
    eq(reminderDeliveryOutbox.scheduleId, id),
    sql`${reminderDeliveryOutbox.status} IN ('pending', 'processing')`,
    sql`${reminderDeliveryOutbox.submittedAt} IS NULL`,
    sql`${reminderDeliveryOutbox.scheduleRevision} <= ${existing.revision}`
  )).run();
  return (await getReminderSchedule(userId, id))!;
}

export async function deleteReminderSchedule(userId: string, id: string): Promise<void> {
  const now = nowIso();
  await getDb().delete(reminderSchedules)
    .where(and(eq(reminderSchedules.userId, userId), eq(reminderSchedules.id, id))).run();
  await getDb().update(reminderDeliveryOutbox).set({
    status: 'suppressed',
    diagnosticCode: 'schedule_deleted',
    updatedAt: now
  }).where(and(
    eq(reminderDeliveryOutbox.userId, userId),
    eq(reminderDeliveryOutbox.scheduleId, id),
    sql`${reminderDeliveryOutbox.status} IN ('pending', 'processing')`,
    sql`${reminderDeliveryOutbox.submittedAt} IS NULL`
  )).run();
}

export async function reconcileScheduleEntitlement(userId: string, isPro: boolean) {
  if (isPro) return;
  const schedules = await listReminderSchedules(userId);
  const keep = schedules.find((schedule) => schedule.kind === 'checkin'
    && schedule.daysOfWeek.join(',') === EVERY_DAY.join(','));
  const now = nowIso();
  for (const schedule of schedules) {
    if (schedule.kind === 'habit' || schedule.kind === 'resurfacing' || schedule.id === keep?.id || !schedule.enabled) continue;
    await getDb().update(reminderSchedules).set({
      enabled: 0,
      pausedDueToDowngrade: 1,
      revision: schedule.revision + 1,
      updatedAt: now
    }).where(and(eq(reminderSchedules.userId, userId), eq(reminderSchedules.id, schedule.id))).run();
  }
}
