import { getScheduledWork } from '../db/repositories/scheduledWork';
import { getBillingConfig, isWebBillingConfigured } from './billingConfig';
import { scheduledWorkFailureDiagnostic } from './scheduledWorkFailure';

async function isolated(task: string, run: () => Promise<unknown>) {
  try { await run(); }
  catch (error) {
    // Fixed task/stage names and closed failure categories only. Never log
    // payloads, user IDs, SQL, provider messages, or the original Error object.
    console.error('[scheduled-work] task_failed', { task, ...scheduledWorkFailureDiagnostic(error) });
  }
}

export async function runScheduledMinute(scheduledAt = new Date()) {
  await isolated('minute', async () => {
    const config = getBillingConfig();
    const work = await getScheduledWork(config, new Date(), scheduledAt.getUTCMinutes() % 5 === 0);
    const policy = work.policy
      ? isolated('policy', async () => (await import('../db/repositories/billing')).syncBillingRuntimeProjection())
      : Promise.resolve();
    await Promise.all([
      policy,
      work.deletion && isolated('deletion', async () => (await import('./accountDeletionJobs')).processOneAccountDeletionJob()),
      work.exports && isolated('exports', async () => (await import('./accountExportJobs')).processAccountExportJobs()),
      work.media && isolated('media', async () => (await import('./mediaCleanup')).runMediaCleanupSweep(20)),
      work.email && isolated('email', async () => (await import('./email/outbox')).processEmailOutbox(20)),
      (async () => {
        await policy;
        await Promise.all([
          work.webhooks && isolated('webhooks', async () => (await import('./billingReconciliation')).processDueRevenueCatInboxEvents(20)),
          work.entitlements && isolated('entitlements', async () => (await import('./billingReconciliation')).reconcileDueEntitlements(10)),
          (async () => {
            if (work.activity) await isolated('activity', async () => (await import('../db/repositories/retentionActivity')).processRetentionActivityIntents());
            // Activity can create a reminder after the probe. Re-evaluate in the same tick.
            if (config.reminders.enabled && (work.reminders || work.activity)) {
              await isolated('reminders', async () => (await import('./reminderScheduler')).evaluateAndDispatchReminders());
            }
          })(),
          work.web && isolated('web-billing', async () => {
            const webSync = await import('./billing/webSync');
            await webSync.syncDueWebSubscriptions(10);
            await webSync.processRcOutbox(20);
          }),
          work.analytics && isolated('analytics', async () => (await import('./billingAnalyticsDelivery')).deliverDueBillingAnalytics(25))
        ]);
      })()
    ]);
  });
}

export async function runScheduledHour(scheduledAt = new Date()) {
  await Promise.all([
    // Daily: unlinks are atomic now, so this only repairs older leftovers.
    scheduledAt.getUTCHours() === 3
      && isolated('media-reconcile', async () => (await import('../db/repositories/usage')).reconcileUnreferencedMedia()),
    // Daily: tells the operator when an account nears the 20 GB allowance (storage-tier decision).
    scheduledAt.getUTCHours() === 4
      && isolated('storage-watch', async () => (await import('./storageWatch')).reportAccountsNearStorageLimit()),
    isolated('deletion-tombstones', async () => (await import('./accountDeletionJobs')).retireCompletedDeletionTombstones()),
    isolated('analytics-retention', async () => (await import('../db/repositories/billingAnalytics')).cleanupAnalyticsOutbox()),
    isWebBillingConfigured(getBillingConfig())
      && isolated('web-billing-cleanup', async () => (await import('./billing/webSync')).cleanupDeletedWebCustomers()),
    isolated('email-retention', async () => (await import('../db/repositories/emailOutbox')).cleanupEmailOutbox()),
    isolated('trial-notices', async () => (await import('./trialNotices')).processTrialNotices()),
    isolated('usage', async () => (await import('./billingAnalyticsDelivery')).enqueueDailyBillingUsage(100)),
    isolated('retention', async () => (await import('../db/repositories/retentionActivity')).cleanupRetentionOperationalState()),
    isolated('story-drafts', async () => (await import('../db/repositories/storyIngestion')).expireStoryIngestionDrafts()),
    isolated('event-media-drafts', async () => (await import('../db/repositories/story')).expireAbandonedEventMediaDrafts())
  ]);
}
