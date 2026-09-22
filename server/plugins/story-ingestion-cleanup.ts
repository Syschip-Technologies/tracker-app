import { expireStoryIngestionDrafts } from '~~/server/db/repositories/storyIngestion';
import { syncBillingRuntimeProjection } from '~~/server/db/repositories/billing';
import { processDueRevenueCatInboxEvents, reconcileDueEntitlements } from '~~/server/utils/billingReconciliation';
import { runMediaCleanupSweep } from '~~/server/utils/mediaCleanup';
import { evaluateAndDispatchReminders } from '~~/server/utils/reminderScheduler';
import { deliverDueBillingAnalytics, enqueueDailyBillingUsage } from '~~/server/utils/billingAnalyticsDelivery';
import { processOneAccountDeletionJob, retireCompletedDeletionTombstones } from '~~/server/utils/accountDeletionJobs';
import { processOneAccountExportJob } from '~~/server/utils/accountExportJobs';
import { cleanupRetentionOperationalState, processRetentionActivityIntents } from '~~/server/db/repositories/retentionActivity';
import { cleanupAnalyticsOutbox } from '~~/server/db/repositories/billingAnalytics';

async function runMinuteWork() {
  // Start destructive intent first. Provider or export latency must not delay
  // reminders, and billing configuration failure must not block account erasure.
  const billingAndReminderWork = async () => {
    await syncBillingRuntimeProjection();
    const results = await Promise.allSettled([
      processDueRevenueCatInboxEvents(20),
      reconcileDueEntitlements(10),
      (async () => {
        await processRetentionActivityIntents();
        return evaluateAndDispatchReminders();
      })(),
      deliverDueBillingAnalytics(25)
    ]);
    const failures = results.filter(result => result.status === 'rejected');
    if (failures.length) throw new Error(`scheduled_billing_work_failed:${failures.length}`);
  };
  const results = await Promise.allSettled([
    processOneAccountDeletionJob(),
    processOneAccountExportJob(),
    runMediaCleanupSweep(20),
    billingAndReminderWork()
  ]);
  const failures = results.filter(result => result.status === 'rejected');
  if (failures.length) {
    console.error('[scheduled-work] minute_tick_failed', { code: 'scheduled_work_failed', failures: failures.length });
  }
}

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('cloudflare:scheduled', ({ controller, context }) => {
    if (controller.cron === '* * * * *') {
      context.waitUntil(runMinuteWork());
    }
    if (controller.cron === '0 * * * *') {
      context.waitUntil(retireCompletedDeletionTombstones().catch(() => 0));
      context.waitUntil(cleanupAnalyticsOutbox().catch(() => 0));
      context.waitUntil(enqueueDailyBillingUsage(100));
      context.waitUntil(cleanupRetentionOperationalState().catch(() => {
        console.error('[retention] cleanup_failed', { code: 'cleanup_failed' });
      }));
      context.waitUntil(expireStoryIngestionDrafts()
        .then((count) => {
          if (count > 0) console.info('[story-ingestion] cleanup_completed', { operation: 'cleanup', count });
        })
        .catch(() => {
          console.error('[story-ingestion] cleanup_failed', {
            operation: 'cleanup',
            code: 'cleanup_failed'
          });
        }));
    }
  });
});
