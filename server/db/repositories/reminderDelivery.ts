import { eq } from 'drizzle-orm';
import { fromDate, toCalendarDate } from '@internationalized/date';
import { executeD1Batch, getDb } from '../client';
import { accountLifecycle, reminderAccountSettings, reminderDeliveryOutbox } from '../schema';
import { isTimeInQuietHours, localDateKey, usesReminderQuietHours } from '~~/lib/domain/reminders';

/** Commit the submission boundary and account budget in one serialized D1 write.
 * A process lost beyond this boundary must never blindly resubmit to FCM.
 */
export async function reserveReminderSubmission(id: string, leaseToken: string, now = new Date(), expectedContentRevision?: number) {
  const timestamp = now.toISOString();
  const spacingCutoff = new Date(now.getTime() - 60 * 60_000).toISOString();
  const account = await getDb().select({
    timezone: reminderAccountSettings.timezone,
    kind: reminderDeliveryOutbox.kind,
    userId: reminderDeliveryOutbox.userId,
    localDay: reminderDeliveryOutbox.localDay
  }).from(reminderAccountSettings)
    .innerJoin(reminderDeliveryOutbox, eq(reminderAccountSettings.userId, reminderDeliveryOutbox.userId))
    .where(eq(reminderDeliveryOutbox.id, id)).get();
  if (!account) return false;
  const contentRevision = expectedContentRevision ?? (await getDb().select({ revision: accountLifecycle.contentRevision })
    .from(accountLifecycle).where(eq(accountLifecycle.userId, account.userId)).get())?.revision ?? 0;
  const localNow = fromDate(now, account.timezone);
  // A habit occurrence must never be re-evaluated as the following day's log.
  if (account.kind === 'habit' && localDateKey(now, account.timezone) !== account.localDay) return false;
  if (usesReminderQuietHours(account.kind)
    && isTimeInQuietHours(`${String(localNow.hour).padStart(2, '0')}:${String(localNow.minute).padStart(2, '0')}`)) return false;
  const dayStart = toCalendarDate(localNow);
  const dayEnd = dayStart.add({ days: 1 });
  const rollingStart = dayStart.subtract({ days: 6 });
  const results = await executeD1Batch([{
    sql: `UPDATE reminder_delivery_outbox SET submitted_at=?, updated_at=?
      WHERE id=? AND lease_token=? AND status='processing' AND submitted_at IS NULL
        AND kind IN ('habit','checkin','resurfacing','reactivation')
        AND lease_expires_at > ? AND due_utc <= ? AND expires_at > ?
        AND EXISTS (SELECT 1 FROM reminder_account_settings a
          WHERE a.user_id=reminder_delivery_outbox.user_id AND a.delivery_opt_in=1 AND a.timezone=?)
        AND NOT EXISTS (SELECT 1 FROM account_lifecycle lifecycle
          WHERE lifecycle.user_id=reminder_delivery_outbox.user_id AND lifecycle.state!='active')
        AND (
          (reminder_delivery_outbox.kind='reactivation'
            AND reminder_delivery_outbox.category_ref='reactivation'
            AND EXISTS (SELECT 1 FROM retention_activity_state r
              JOIN reminder_account_settings rs ON rs.user_id=r.user_id
              WHERE r.user_id=reminder_delivery_outbox.user_id
                AND r.cycle_generation=reminder_delivery_outbox.activity_generation
                AND rs.reactivation_enabled=1))
          OR
          (reminder_delivery_outbox.kind!='reactivation'
            AND json_array_length(reminder_delivery_outbox.payload, '$.scheduleRefs') > 0
            AND NOT EXISTS (
              SELECT 1 FROM json_each(reminder_delivery_outbox.payload, '$.scheduleRefs') ref
              WHERE NOT EXISTS (
                SELECT 1 FROM reminder_schedules s WHERE s.id=json_extract(ref.value, '$.id')
                  AND s.user_id=reminder_delivery_outbox.user_id AND s.enabled=1
                  AND s.revision=json_extract(ref.value, '$.revision')
              )
            ))
        )
        AND (kind NOT IN ('resurfacing','reactivation') OR (
          coalesce((SELECT content_revision FROM account_lifecycle a WHERE a.user_id=reminder_delivery_outbox.user_id),0)=?
          AND NOT EXISTS (SELECT 1 FROM retention_activity_state r
            WHERE r.user_id=reminder_delivery_outbox.user_id AND r.last_foreground_at > ?)
          AND (kind!='reactivation' OR (
            NOT EXISTS (SELECT 1 FROM reminder_schedules s WHERE s.user_id=reminder_delivery_outbox.user_id AND s.kind='checkin' AND s.enabled=1)
            AND (coalesce(json_extract(payload,'$.reactivationStage'),-1)!=0 OR EXISTS (
              SELECT 1 FROM retention_activity_state r WHERE r.user_id=reminder_delivery_outbox.user_id
                AND r.first_native_seen_at IS NOT NULL AND coalesce(r.last_foreground_at,r.first_native_seen_at)<=?
                AND (r.last_action_at IS NULL OR r.last_action_at<r.first_native_seen_at)))
          ))
          AND NOT EXISTS (SELECT 1 FROM reminder_delivery_outbox other
            WHERE other.user_id=reminder_delivery_outbox.user_id AND other.id!=reminder_delivery_outbox.id
              AND other.kind IN ('habit','checkin') AND other.submitted_at > ?)
          AND NOT EXISTS (SELECT 1 FROM reminder_delivery_outbox higher
            WHERE higher.user_id=reminder_delivery_outbox.user_id AND higher.id!=reminder_delivery_outbox.id
              AND higher.kind IN ('habit','checkin') AND higher.submitted_at IS NULL
              AND higher.status IN ('pending','processing') AND higher.next_attempt_at<=? AND higher.due_utc<=? AND higher.expires_at>?)
          AND NOT EXISTS (SELECT 1 FROM reminder_delivery_outbox other
            WHERE other.user_id=reminder_delivery_outbox.user_id AND other.id!=reminder_delivery_outbox.id
              AND other.kind IN ('resurfacing','reactivation') AND other.submitted_at IS NOT NULL
              AND (other.submitted_at>? OR (other.submitted_at>=? AND other.submitted_at<?)))
          AND (kind!='reactivation' OR NOT EXISTS (SELECT 1 FROM reminder_delivery_outbox higher
            WHERE higher.user_id=reminder_delivery_outbox.user_id AND higher.kind='resurfacing'
              AND higher.submitted_at IS NULL AND higher.status IN ('pending','processing')
              AND higher.next_attempt_at<=? AND higher.due_utc<=? AND higher.expires_at>?))
          AND (kind!='resurfacing' OR (
            NOT EXISTS (SELECT 1 FROM retention_source_exposures x
              WHERE x.user_id=reminder_delivery_outbox.user_id
                AND x.source_identity=json_extract(reminder_delivery_outbox.payload,'$.sourceIdentity') AND x.exposed_on>=?)
            AND NOT EXISTS (SELECT 1 FROM home_resurfacing_seen s
              WHERE s.user_id=reminder_delivery_outbox.user_id AND s.resurfacing_key=reminder_delivery_outbox.resurfacing_key)
            AND
            (SELECT count(*) FROM reminder_delivery_outbox other
              WHERE other.user_id=reminder_delivery_outbox.user_id AND other.kind='resurfacing'
                AND other.id!=reminder_delivery_outbox.id AND other.submitted_at>=?) < 3
            AND NOT EXISTS (SELECT 1 FROM reminder_delivery_outbox other
              WHERE other.user_id=reminder_delivery_outbox.user_id AND other.id!=reminder_delivery_outbox.id
                AND other.submitted_at>=? AND json_extract(other.payload,'$.sourceIdentity') IS NOT NULL
                AND json_extract(other.payload,'$.sourceIdentity')=json_extract(reminder_delivery_outbox.payload,'$.sourceIdentity'))
          ))
        )) RETURNING id`,
    params: [timestamp, timestamp, id, leaseToken, timestamp, timestamp, timestamp, account.timezone,
      contentRevision, new Date(now.getTime() - 10 * 60_000).toISOString(), new Date(now.getTime() - 2 * 60 * 60_000).toISOString(),
      spacingCutoff, timestamp, timestamp, timestamp,
      new Date(now.getTime() - 24 * 60 * 60_000).toISOString(),
      dayStart.toDate(account.timezone).toISOString(), dayEnd.toDate(account.timezone).toISOString(),
      timestamp, timestamp, timestamp,
      rollingStart.toString(), rollingStart.toDate(account.timezone).toISOString(), rollingStart.toDate(account.timezone).toISOString()]
  }]);
  return (results[0] as { results?: Array<{ id: string }> })?.results?.some((row) => row.id === id) === true;
}

export async function recoverUnknownReminderSubmissions(now = new Date()) {
  await executeD1Batch([{
    sql: `UPDATE reminder_delivery_outbox SET status='unknown', diagnostic_code='submission_worker_lost',
      lease_token=NULL, lease_expires_at=NULL, next_attempt_at=NULL, updated_at=?
      WHERE status='processing' AND submitted_at IS NOT NULL AND lease_expires_at <= ?`,
    params: [now.toISOString(), now.toISOString()]
  }]);
}
