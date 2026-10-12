import { sql } from 'drizzle-orm';
import { getDb } from '../client';
import { BILLING_POLICY_VERSION, PLAN_LIMITS } from '~~/lib/domain/billing';
import { isWebBillingConfigured, type BillingConfig } from '~~/server/utils/billingConfig';
import { getEmailConfig } from '~~/server/utils/email/config';

/** Admission hints only: domain workers still own claims, leases and retries.
 * One read on an idle minute; no per-account queries and no idle writes.
 */
export async function getScheduledWork(config: BillingConfig, now = new Date(), maintenance = true) {
  const timestamp = now.toISOString();
  const stale = new Date(now.getTime() - 5 * 60_000).toISOString();
  const nearExpiry = new Date(now.getTime() + 6 * 60 * 60_000).toISOString();
  const providerConfigured = Boolean(config.revenueCat.secretKey && config.revenueCat.projectId);
  const planMatches = (plan: 'free' | 'pro') => {
    const limits = PLAN_LIMITS[plan];
    return sql`EXISTS (SELECT 1 FROM billing_plan_limits WHERE plan=${plan}
      AND policy_version=${BILLING_POLICY_VERSION} AND max_active_habits=${limits.maxActiveHabits}
      AND max_story_items=${limits.maxStoryItems} AND max_storage_bytes=${limits.maxStorageBytes}
      AND max_account_schedules=${limits.maxAccountSchedules} AND max_habit_schedules=${limits.maxHabitSchedules})`;
  };
  const work = await getDb().select({
    policy: sql<number>`NOT (${planMatches('free')} AND ${planMatches('pro')} AND EXISTS (
      SELECT 1 FROM billing_runtime_state WHERE id=1 AND environment=${config.environment}
        AND policy_version=${BILLING_POLICY_VERSION}
        AND quota_enforcement_enabled=${Number(config.quotaEnforcementEnabled)}
        AND reminder_dispatch_enabled=${Number(config.reminders.enabled)}))`,
    deletion: sql<number>`EXISTS (SELECT 1 FROM account_deletion_jobs
      WHERE state IN ('queued','processing','retrying')
        AND (next_attempt_at IS NULL OR next_attempt_at<=${timestamp})
        AND (lease_expires_at IS NULL OR lease_expires_at<=${timestamp}))`,
    exports: sql<number>`EXISTS (SELECT 1 FROM account_export_jobs
      WHERE (state IN ('queued','preparing','cleanup') OR (state IN ('ready','failed') AND phase='cleanup'))
        AND (next_attempt_at IS NULL OR next_attempt_at<=${timestamp})
        AND (lease_expires_at IS NULL OR lease_expires_at<=${timestamp}))
      OR EXISTS (SELECT 1 FROM account_export_jobs WHERE state='ready' AND expires_at<=${timestamp})`,
    activity: sql<number>`EXISTS (SELECT 1 FROM retention_activity_intents
      WHERE next_attempt_at<=${timestamp} AND (lease_expires_at IS NULL OR lease_expires_at<=${timestamp})
        AND NOT EXISTS (SELECT 1 FROM account_lifecycle lifecycle
          WHERE lifecycle.user_id=retention_activity_intents.user_id AND lifecycle.state!='active'))`,
    reminders: config.reminders.enabled ? sql<number>`
      EXISTS (SELECT 1 FROM reminder_schedules WHERE kind IN ('checkin','habit','resurfacing') AND enabled=1 AND next_due_utc<=${timestamp})
      OR EXISTS (SELECT 1 FROM retention_activity_state WHERE next_due_utc<=${timestamp})
      OR EXISTS (SELECT 1 FROM reminder_delivery_outbox WHERE status='pending'
        AND next_attempt_at<=${timestamp})
      OR EXISTS (SELECT 1 FROM reminder_delivery_outbox WHERE status='pending'
        AND expires_at<=${timestamp})
      OR EXISTS (SELECT 1 FROM reminder_delivery_outbox WHERE status='processing'
        AND lease_expires_at<=${timestamp})
      OR EXISTS (SELECT 1 FROM reminder_delivery_outbox WHERE status='processing'
        AND submitted_at IS NULL AND expires_at<=${timestamp})` : sql<number>`0`,
    webhooks: providerConfigured ? sql<number>`EXISTS (SELECT 1 FROM billing_webhook_inbox
      WHERE environment=${config.environment} AND project_id=${config.revenueCat.projectId}
        AND (status IN ('pending','failed') OR (status='processing' AND lease_expires_at<=${timestamp}))
        AND (next_attempt_at IS NULL OR next_attempt_at<=${timestamp}))` : sql<number>`0`,
    entitlements: maintenance && providerConfigured ? sql<number>`
      EXISTS (SELECT 1 FROM billing_entitlements WHERE environment=${config.environment}
        AND pending_sync=1 AND updated_at<=${stale})
      OR EXISTS (SELECT 1 FROM billing_entitlements WHERE environment=${config.environment}
        AND is_pro=1 AND current_period_ends_at<=${nearExpiry}
        AND last_verified_at<=${stale} AND updated_at<=${stale})` : sql<number>`0`,
    analytics: sql<number>`EXISTS (SELECT 1 FROM billing_analytics_outbox WHERE environment=${config.environment}
      AND ((status IN ('pending','failed') AND (next_attempt_at IS NULL OR next_attempt_at<=${timestamp}))
        OR (status='processing' AND lease_expires_at<=${timestamp})))`,
    web: isWebBillingConfigured(config) ? sql<number>`EXISTS (SELECT 1 FROM billing_web_subscriptions
      WHERE environment=${config.environment} AND next_sync_at<=${timestamp}
        AND (sync_lease_expires_at IS NULL OR sync_lease_expires_at<=${timestamp}))
      OR EXISTS (SELECT 1 FROM billing_rc_outbox WHERE environment=${config.environment}
        AND ((status IN ('pending','failed') AND (next_attempt_at IS NULL OR next_attempt_at<=${timestamp}))
          OR (status='processing' AND lease_expires_at<=${timestamp})))` : sql<number>`0`,
    email: getEmailConfig().enabled ? sql<number>`EXISTS (SELECT 1 FROM email_outbox
      WHERE (status IN ('pending','failed') AND (next_attempt_at IS NULL OR next_attempt_at<=${timestamp}))
        OR (status='processing' AND lease_expires_at<=${timestamp}))` : sql<number>`0`,
    media: maintenance ? sql<number>`
      EXISTS (SELECT 1 FROM media_storage_objects WHERE status IN ('pending_delete','cleanup_pending'))
      OR EXISTS (SELECT 1 FROM media_storage_objects WHERE status='stored' AND unattached_expires_at<=${timestamp})
      OR EXISTS (SELECT 1 FROM media_upload_reservations WHERE status IN ('active','cleanup_pending') AND lease_expires_at<=${timestamp})` : sql<number>`0`
  }).from(sql`(SELECT 1)`).get();
  if (!work) throw new Error('scheduled_work_probe_failed');
  return work;
}
