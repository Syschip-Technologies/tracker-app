import crypto from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import { createError } from 'h3';
import { getDb } from '../client';
import {
  reminderSchedules,
  pushDeviceTokens,
  billingEntitlements,
  habits
} from '../schema';
import {
  validateScheduleTime,
  calculateNextDueUtc,
  type ReminderKind,
  type ReminderSchedule
} from '~~/lib/domain/reminders';

const nowIso = () => new Date().toISOString();

export interface CreateScheduleInput {
  kind: ReminderKind;
  habitId?: string | null;
  title?: string | null;
  time: string;
  daysOfWeek: number[];
  timezone: string;
  enabled?: boolean;
}

export interface UpdateScheduleInput {
  habitId?: string | null;
  title?: string | null;
  time?: string;
  daysOfWeek?: number[];
  timezone?: string;
  enabled?: boolean;
}

export async function listReminderSchedules(userId: string): Promise<ReminderSchedule[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(reminderSchedules)
    .where(eq(reminderSchedules.userId, userId))
    .all();

  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    kind: r.kind as ReminderKind,
    habitId: r.habitId ?? null,
    title: r.title ?? null,
    time: r.time,
    daysOfWeek: JSON.parse(r.daysOfWeek || '[]') as number[],
    timezone: r.timezone,
    enabled: Boolean(r.enabled),
    pausedDueToDowngrade: Boolean(r.pausedDueToDowngrade),
    nextDueUtc: r.nextDueUtc,
    lastDeliveredAt: r.lastDeliveredAt ?? null,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt
  }));
}

export async function getReminderSchedule(userId: string, id: string): Promise<ReminderSchedule | null> {
  const db = getDb();
  const r = await db
    .select()
    .from(reminderSchedules)
    .where(and(eq(reminderSchedules.userId, userId), eq(reminderSchedules.id, id)))
    .get();

  if (!r) return null;

  return {
    id: r.id,
    userId: r.userId,
    kind: r.kind as ReminderKind,
    habitId: r.habitId ?? null,
    title: r.title ?? null,
    time: r.time,
    daysOfWeek: JSON.parse(r.daysOfWeek || '[]') as number[],
    timezone: r.timezone,
    enabled: Boolean(r.enabled),
    pausedDueToDowngrade: Boolean(r.pausedDueToDowngrade),
    nextDueUtc: r.nextDueUtc,
    lastDeliveredAt: r.lastDeliveredAt ?? null,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt
  };
}

export async function createReminderSchedule(userId: string, input: CreateScheduleInput): Promise<ReminderSchedule> {
  const db = getDb();
  const now = nowIso();

  // 1. Validate quiet hours
  const timeValidation = validateScheduleTime(input.time);
  if (!timeValidation.valid) {
    throw createError({ statusCode: 400, statusMessage: timeValidation.error });
  }

  // 2. Check entitlement
  const entitlement = await db
    .select()
    .from(billingEntitlements)
    .where(eq(billingEntitlements.userId, userId))
    .get();
  const isPro = entitlement ? Boolean(entitlement.isPro) : false;

  // 3. Quota enforcement
  const existingSchedules = await listReminderSchedules(userId);

  if (!isPro) {
    if (input.kind !== 'checkin' && input.kind !== 'resurfacing') {
      throw createError({
        statusCode: 409,
        statusMessage: 'Custom and habit reminders require Pro',
        data: { code: 'quota_exceeded', resource: 'reminder_schedules', limit: 1, used: existingSchedules.length }
      });
    }

    const existingCheckin = existingSchedules.find((s) => s.kind === 'checkin');
    if (input.kind === 'checkin' && existingCheckin) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Free plan includes 1 daily check-in schedule',
        data: { code: 'quota_exceeded', resource: 'reminder_schedules', limit: 1, used: 1 }
      });
    }
  } else {
    // Pro caps: 5 account schedules, 20 habit schedules
    if (input.kind === 'habit') {
      if (!input.habitId) {
        throw createError({ statusCode: 400, statusMessage: 'Habit ID required for habit reminder' });
      }
      const habitCount = existingSchedules.filter((s) => s.kind === 'habit').length;
      if (habitCount >= 20) {
        throw createError({
          statusCode: 409,
          statusMessage: 'Maximum 20 habit reminder schedules reached',
          data: { code: 'quota_exceeded', resource: 'reminder_schedules', limit: 20, used: habitCount }
        });
      }
      // Check habit exists and is not archived
      const habit = await db
        .select()
        .from(habits)
        .where(and(eq(habits.userId, userId), eq(habits.id, input.habitId)))
        .get();
      if (!habit || habit.archivedAt) {
        throw createError({ statusCode: 400, statusMessage: 'Active habit not found' });
      }
    } else {
      const accountCount = existingSchedules.filter((s) => s.kind !== 'habit').length;
      if (accountCount >= 5) {
        throw createError({
          statusCode: 409,
          statusMessage: 'Maximum 5 account reminder schedules reached',
          data: { code: 'quota_exceeded', resource: 'reminder_schedules', limit: 5, used: accountCount }
        });
      }
    }
  }

  const id = crypto.randomUUID();
  const nextDueUtc = calculateNextDueUtc(input.time, input.daysOfWeek, input.timezone);

  await db.insert(reminderSchedules).values({
    id,
    userId,
    kind: input.kind,
    habitId: input.habitId ?? null,
    title: input.title ?? null,
    time: input.time,
    daysOfWeek: JSON.stringify(input.daysOfWeek),
    timezone: input.timezone,
    enabled: input.enabled !== false ? 1 : 0,
    pausedDueToDowngrade: 0,
    nextDueUtc,
    createdAt: now,
    updatedAt: now
  }).run();

  return (await getReminderSchedule(userId, id))!;
}

export async function updateReminderSchedule(
  userId: string,
  id: string,
  patch: UpdateScheduleInput
): Promise<ReminderSchedule> {
  const db = getDb();
  const now = nowIso();
  const existing = await getReminderSchedule(userId, id);
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Schedule not found' });
  }

  const nextTime = patch.time ?? existing.time;
  if (patch.time) {
    const timeValidation = validateScheduleTime(patch.time);
    if (!timeValidation.valid) {
      throw createError({ statusCode: 400, statusMessage: timeValidation.error });
    }
  }

  const nextDays = patch.daysOfWeek ?? existing.daysOfWeek;
  const nextTimezone = patch.timezone ?? existing.timezone;
  const nextDueUtc = calculateNextDueUtc(nextTime, nextDays, nextTimezone);

  // If enabling, check entitlement
  if (patch.enabled === true && !existing.enabled) {
    const entitlement = await db
      .select()
      .from(billingEntitlements)
      .where(eq(billingEntitlements.userId, userId))
      .get();
    const isPro = entitlement ? Boolean(entitlement.isPro) : false;
    if (!isPro && existing.kind !== 'checkin' && existing.kind !== 'resurfacing') {
      throw createError({
        statusCode: 409,
        statusMessage: 'Pro subscription required to enable this reminder schedule',
        data: { code: 'quota_exceeded', resource: 'reminder_schedules' }
      });
    }
  }

  await db
    .update(reminderSchedules)
    .set({
      habitId: patch.habitId !== undefined ? patch.habitId : existing.habitId,
      title: patch.title !== undefined ? patch.title : existing.title,
      time: nextTime,
      daysOfWeek: JSON.stringify(nextDays),
      timezone: nextTimezone,
      enabled: patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : (existing.enabled ? 1 : 0),
      pausedDueToDowngrade: 0,
      nextDueUtc,
      updatedAt: now
    })
    .where(and(eq(reminderSchedules.userId, userId), eq(reminderSchedules.id, id)))
    .run();

  return (await getReminderSchedule(userId, id))!;
}

export async function deleteReminderSchedule(userId: string, id: string): Promise<void> {
  const db = getDb();
  await db
    .delete(reminderSchedules)
    .where(and(eq(reminderSchedules.userId, userId), eq(reminderSchedules.id, id)))
    .run();
}

export async function reconcileScheduleEntitlement(userId: string, isPro: boolean) {
  const db = getDb();
  const now = nowIso();

  if (!isPro) {
    // Downgrade: keep Free daily checkin, pause all Pro schedules
    const schedules = await listReminderSchedules(userId);
    let keptCheckin = false;

    for (const schedule of schedules) {
      if (schedule.kind === 'checkin' && !keptCheckin) {
        keptCheckin = true;
        continue;
      }
      if (schedule.kind !== 'resurfacing') {
        await db
          .update(reminderSchedules)
          .set({
            enabled: 0,
            pausedDueToDowngrade: 1,
            updatedAt: now
          })
          .where(and(eq(reminderSchedules.userId, userId), eq(reminderSchedules.id, schedule.id)))
          .run();
      }
    }
  }
}

// Device token operations
export async function upsertPushDeviceToken(
  userId: string,
  input: {
    deviceId: string;
    fcmToken: string;
    platform: string;
    appVersion?: string;
  }
) {
  const db = getDb();
  const now = nowIso();

  // Atomically revoke any existing association of this fcmToken to other users
  await db
    .update(pushDeviceTokens)
    .set({
      enabled: 0,
      revokedAt: now,
      updatedAt: now
    })
    .where(
      and(
        eq(pushDeviceTokens.fcmToken, input.fcmToken),
        sql`${pushDeviceTokens.userId} != ${userId}`
      )
    )
    .run();

  await db
    .insert(pushDeviceTokens)
    .values({
      userId,
      deviceId: input.deviceId,
      fcmToken: input.fcmToken,
      platform: input.platform,
      appVersion: input.appVersion ?? null,
      enabled: 1,
      lastSeenAt: now,
      createdAt: now,
      updatedAt: now
    })
    .onConflictDoUpdate({
      target: [pushDeviceTokens.userId, pushDeviceTokens.deviceId],
      set: {
        fcmToken: input.fcmToken,
        platform: input.platform,
        appVersion: input.appVersion ?? null,
        enabled: 1,
        lastSeenAt: now,
        revokedAt: null,
        updatedAt: now
      }
    })
    .run();
}

export async function revokePushDeviceToken(userId: string, tokenOrDeviceId: string) {
  const db = getDb();
  const now = nowIso();
  await db
    .update(pushDeviceTokens)
    .set({
      enabled: 0,
      revokedAt: now,
      updatedAt: now
    })
    .where(
      and(
        eq(pushDeviceTokens.userId, userId),
        sql`${pushDeviceTokens.fcmToken} = ${tokenOrDeviceId} OR ${pushDeviceTokens.deviceId} = ${tokenOrDeviceId}`
      )
    )
    .run();
}

export async function getMostRecentActiveDevice(userId: string) {
  const db = getDb();
  const device = await db
    .select()
    .from(pushDeviceTokens)
    .where(and(eq(pushDeviceTokens.userId, userId), eq(pushDeviceTokens.enabled, 1)))
    .orderBy(desc(pushDeviceTokens.lastSeenAt))
    .limit(1)
    .get();

  return device ?? null;
}
