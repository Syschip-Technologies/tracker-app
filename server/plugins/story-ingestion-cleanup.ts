import { expireStoryIngestionDrafts } from '~~/server/db/repositories/storyIngestion';
import { syncBillingRuntimeProjection } from '~~/server/db/repositories/billing';
import { processDueRevenueCatInboxEvents, reconcileDueEntitlements } from '~~/server/utils/billingReconciliation';
import { runMediaCleanupSweep } from '~~/server/utils/mediaCleanup';
import { evaluateAndDispatchReminders } from '~~/server/utils/reminderScheduler';
import { deliverDueBillingAnalytics, enqueueDailyBillingUsage } from '~~/server/utils/billingAnalyticsDelivery';
import { processOneAccountDeletionJob, retireCompletedDeletionTombstones } from '~~/server/utils/accountDeletionJobs';
import { processOneAccountExportJob } from '~~/server/utils/accountExportJobs';

async function runMinuteWork() {
  await syncBillingRuntimeProjection();
  // Destructive intent gets the first bounded slot so export work cannot delay
  // revocation/cleanup. Both processors are lease-safe across overlapping crons.
  await processOneAccountDeletionJob().catch((error) => {
    console.error('[account-deletion] tick_failed', { code: String((error as Error)?.name || 'unknown') });
    return { processed: false };
  });
  await processOneAccountExportJob().catch((error) => {
    console.error('[account-export] tick_failed', { code: String((error as Error)?.name || 'unknown') });
  });
  const results = await Promise.allSettled([
    processDueRevenueCatInboxEvents(20),
    reconcileDueEntitlements(10),
    runMediaCleanupSweep(20),
    evaluateAndDispatchReminders(),
    deliverDueBillingAnalytics(25)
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
      context.waitUntil(enqueueDailyBillingUsage(100));
      context.waitUntil(expireStoryIngestionDrafts()
        .then((count) => {
          if (count > 0) console.info('[story-ingestion] cleanup_completed', { operation: 'cleanup', count });
        })
        .catch((error) => {
          console.error('[story-ingestion] cleanup_failed', {
            operation: 'cleanup',
            code: String((error as Error)?.name ?? 'unknown')
          });
        }));
    }
  });
});
