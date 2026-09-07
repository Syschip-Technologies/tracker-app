import crypto from 'node:crypto';
import { and, desc, eq, lte, sql } from 'drizzle-orm';
import type { H3Event } from 'h3';
import { getDb } from '~~/server/db/client';
import {
  reminderSchedules,
  reminderDeliveryOutbox,
  pushDeviceTokens,
  billingEntitlements,
  days
} from '~~/server/db/schema';
import {
  isTimeInQuietHours,
  calculateNextDueUtc,
  canDeliverNotification
} from '~~/lib/domain/reminders';
import { sendFcmMessage, type FcmMessage } from '~~/server/utils/fcm';

const nowIso = () => new Date().toISOString();

export async function evaluateAndDispatchReminders(event?: H3Event) {
  const db = getDb();
  const now = new Date();
  const nowStr = now.toISOString();

  // 1. Fetch due active schedules
  const dueSchedules = await db
    .select()
    .from(reminderSchedules)
    .where(
      and(
        eq(reminderSchedules.enabled, 1),
        lte(reminderSchedules.nextDueUtc, nowStr)
      )
    )
    .all();

  const results = {
    evaluated: dueSchedules.length,
    delivered: 0,
    suppressed: 0,
    skipped: 0
  };

  for (const schedule of dueSchedules) {
    const daysOfWeek = JSON.parse(schedule.daysOfWeek || '[]') as number[];
    const nextDueUtc = calculateNextDueUtc(schedule.time, daysOfWeek, schedule.timezone, now);

    // Entitlement verification
    const entitlement = await db
      .select()
      .from(billingEntitlements)
      .where(eq(billingEntitlements.userId, schedule.userId))
      .get();
    const isPro = entitlement ? Boolean(entitlement.isPro) : false;

    if (!isPro && schedule.kind !== 'checkin' && schedule.kind !== 'resurfacing') {
      // Downgrade pause
      await db
        .update(reminderSchedules)
        .set({
          enabled: 0,
          pausedDueToDowngrade: 1,
          nextDueUtc,
          updatedAt: nowStr
        })
        .where(eq(reminderSchedules.id, schedule.id))
        .run();
      results.suppressed++;
      continue;
    }

    // Quiet hours check
    if (isTimeInQuietHours(schedule.time)) {
      await db
        .update(reminderSchedules)
        .set({ nextDueUtc, updatedAt: nowStr })
        .where(eq(reminderSchedules.id, schedule.id))
        .run();
      results.suppressed++;
      continue;
    }

    // Content suppression for daily check-in: suppress if day already logged
    if (schedule.kind === 'checkin') {
      const localDateKey = new Intl.DateTimeFormat('en-CA', { timeZone: schedule.timezone }).format(now);
      const dayRow = await db
        .select({
          text: days.text,
          journalEntry: days.journalEntry
        })
        .from(days)
        .where(and(eq(days.userId, schedule.userId), eq(days.date, localDateKey)))
        .get();

      const hasContent = Boolean(
        (dayRow?.text && dayRow.text.trim().length > 0) ||
        (dayRow?.journalEntry && dayRow.journalEntry.trim().length > 0)
      );

      if (hasContent) {
        await db
          .update(reminderSchedules)
          .set({ nextDueUtc, updatedAt: nowStr })
          .where(eq(reminderSchedules.id, schedule.id))
          .run();
        results.suppressed++;
        continue;
      }
    }

    // Budget check
    const localDayStart = new Intl.DateTimeFormat('en-CA', { timeZone: schedule.timezone }).format(now);
    const deliveriesTodayRow = await db
      .select({ count: sql<number>`count(*)` })
      .from(reminderDeliveryOutbox)
      .where(
        and(
          eq(reminderDeliveryOutbox.userId, schedule.userId),
          eq(reminderDeliveryOutbox.status, 'delivered'),
          sql`${reminderDeliveryOutbox.createdAt} >= ${localDayStart}`
        )
      )
      .get();
    const deliveriesToday = deliveriesTodayRow?.count ?? 0;

    const deliveryCheck = canDeliverNotification(schedule.lastDeliveredAt, deliveriesToday, now);
    if (!deliveryCheck.allowed) {
      // Defer to next window
      await db
        .update(reminderSchedules)
        .set({ nextDueUtc, updatedAt: nowStr })
        .where(eq(reminderSchedules.id, schedule.id))
        .run();
      results.skipped++;
      continue;
    }

    // Target device
    const device = await db
      .select()
      .from(pushDeviceTokens)
      .where(and(eq(pushDeviceTokens.userId, schedule.userId), eq(pushDeviceTokens.enabled, 1)))
      .orderBy(desc(pushDeviceTokens.lastSeenAt))
      .limit(1)
      .get();

    if (!device) {
      // No active registered device
      await db
        .update(reminderSchedules)
        .set({ nextDueUtc, updatedAt: nowStr })
        .where(eq(reminderSchedules.id, schedule.id))
        .run();
      results.skipped++;
      continue;
    }

    // Create outbox entry
    const outboxId = crypto.randomUUID();
    const notificationTitle = 'All My Days';
    let notificationBody = 'Time for your daily reflection.';
    if (schedule.kind === 'habit') notificationBody = 'Time for your habit check-in.';
    else if (schedule.kind === 'weekly_reflection') notificationBody = 'Time for your weekly reflection.';
    else if (schedule.kind === 'resurfacing') notificationBody = 'A memory from the past is ready for you.';

    const messagePayload = {
      scheduleId: schedule.id,
      kind: schedule.kind,
      title: notificationTitle,
      body: notificationBody
    };

    await db.insert(reminderDeliveryOutbox).values({
      id: outboxId,
      scheduleId: schedule.id,
      userId: schedule.userId,
      dueUtc: schedule.nextDueUtc,
      targetDeviceTokenId: device.deviceId,
      status: 'pending',
      payload: JSON.stringify(messagePayload),
      createdAt: nowStr,
      updatedAt: nowStr
    }).run();

    // Dispatch if event provided (with FCM credentials)
    if (event) {
      try {
        const fcmMsg: FcmMessage = {
          token: device.fcmToken,
          notification: {
            title: notificationTitle,
            body: notificationBody
          },
          data: {
            scheduleId: schedule.id,
            kind: schedule.kind
          }
        };
        const fcmRes = await sendFcmMessage(event, fcmMsg);
        if (fcmRes.ok) {
          await db
            .update(reminderDeliveryOutbox)
            .set({ status: 'delivered', updatedAt: nowIso() })
            .where(eq(reminderDeliveryOutbox.id, outboxId))
            .run();
          results.delivered++;
        } else {
          const failureReason = ('error' in fcmRes ? fcmRes.error : fcmRes.reason) || 'Failed';
          await db
            .update(reminderDeliveryOutbox)
            .set({ status: 'failed', lastError: failureReason, updatedAt: nowIso() })
            .where(eq(reminderDeliveryOutbox.id, outboxId))
            .run();
        }
      } catch (err: any) {
        await db
          .update(reminderDeliveryOutbox)
          .set({ status: 'failed', lastError: err?.message || 'Error', updatedAt: nowIso() })
          .where(eq(reminderDeliveryOutbox.id, outboxId))
          .run();
      }
    } else {
      results.delivered++;
    }

    // Update schedule
    await db
      .update(reminderSchedules)
      .set({
        lastDeliveredAt: nowStr,
        nextDueUtc,
        updatedAt: nowStr
      })
      .where(eq(reminderSchedules.id, schedule.id))
      .run();
  }

  return results;
}
