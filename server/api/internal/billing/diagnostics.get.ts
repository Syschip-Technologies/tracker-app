import { and, eq, sql } from 'drizzle-orm';
import { getDb } from '~~/server/db/client';
import {
  billingAccessProjection,
  billingAnalyticsOutbox,
  billingEntitlements,
  billingWebhookInbox,
  media,
  mediaStorageObjects,
  mediaUploadReservations,
  reminderDeliveryOutbox
} from '~~/server/db/schema';
import { disableCache } from '~~/server/utils/auth';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { requireBillingOperator } from '~~/server/utils/operatorAuth';

export default defineEventHandler(async (event) => {
  requireBillingOperator(event);
  disableCache(event);
  const db = getDb();
  const environment = getBillingConfig().environment;
  const [webhooks, unknownProducts, reconciliation, accounting, drift, cleanup, reminders, invalidTokens, analytics] = await Promise.all([
    db.select({ count: sql<number>`count(*)`, oldestAt: sql<string | null>`min(${billingWebhookInbox.createdAt})` })
      .from(billingWebhookInbox).where(and(eq(billingWebhookInbox.environment, environment),
        sql`${billingWebhookInbox.status} IN ('pending', 'failed', 'processing')`)).get(),
    db.select({ count: sql<number>`count(*)` }).from(billingWebhookInbox)
      .where(and(eq(billingWebhookInbox.environment, environment),
        eq(billingWebhookInbox.diagnosticCode, 'billing_product_mapping_unknown'))).get(),
    db.select({ count: sql<number>`count(*)`, oldestAt: sql<string | null>`min(${billingEntitlements.updatedAt})` })
      .from(billingEntitlements).where(and(eq(billingEntitlements.environment, environment),
        sql`(${billingEntitlements.pendingSync}=1 OR ${billingEntitlements.refreshLeaseToken} IS NOT NULL)`)).get(),
    db.select({ count: sql<number>`count(*)` }).from(billingAccessProjection)
      .where(and(eq(billingAccessProjection.environment, environment),
        sql`${billingAccessProjection.mediaAccountingState} != 'ready'`)).get(),
    db.select({ count: sql<number>`count(*)` }).from(media).where(sql`
      NOT EXISTS (SELECT 1 FROM media_storage_objects object
        WHERE object.user_id=${media.userId} AND object.media_id=${media.id}
          AND object.pathname=${media.originalPathname} AND object.role='original' AND object.byte_size=${media.originalBytes})
      OR NOT EXISTS (SELECT 1 FROM media_storage_objects object
        WHERE object.user_id=${media.userId} AND object.media_id=${media.id}
          AND object.pathname=${media.thumbPathname} AND object.role='preview' AND object.byte_size=${media.thumbBytes})
      OR (${media.displayPathname} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM media_storage_objects object
        WHERE object.user_id=${media.userId} AND object.media_id=${media.id}
          AND object.pathname=${media.displayPathname} AND object.role='display' AND object.byte_size=${media.displayBytes}))
    `).get(),
    db.select({ count: sql<number>`count(*)`, bytes: sql<number>`coalesce(sum(${mediaStorageObjects.byteSize}), 0)` })
      .from(mediaStorageObjects).where(sql`${mediaStorageObjects.status} IN ('pending_delete', 'cleanup_pending')`).get(),
    db.select({ count: sql<number>`count(*)`, oldestAt: sql<string | null>`min(${reminderDeliveryOutbox.createdAt})` })
      .from(reminderDeliveryOutbox).where(sql`${reminderDeliveryOutbox.status} IN ('pending', 'processing', 'unknown')`).get(),
    db.select({ count: sql<number>`count(*)` }).from(reminderDeliveryOutbox)
      .where(sql`${reminderDeliveryOutbox.diagnosticCode} IN ('all_tokens_invalid', 'target_unavailable')`).get(),
    db.select({ count: sql<number>`count(*)`, oldestAt: sql<string | null>`min(${billingAnalyticsOutbox.createdAt})` })
      .from(billingAnalyticsOutbox).where(and(eq(billingAnalyticsOutbox.environment, environment),
        sql`${billingAnalyticsOutbox.status} IN ('pending', 'failed', 'processing')`)).get()
  ]);
  const reservations = await db.select({ count: sql<number>`count(*)`, bytes: sql<number>`coalesce(sum(${mediaUploadReservations.expectedBytes}), 0)` })
    .from(mediaUploadReservations).where(sql`${mediaUploadReservations.status}='cleanup_pending'`).get();
  return {
    environment,
    generatedAt: new Date().toISOString(),
    signals: [
      { code: 'billing_webhook_backlog', count: webhooks?.count ?? 0, oldestAt: webhooks?.oldestAt ?? null },
      { code: 'billing_product_mapping_unknown', count: unknownProducts?.count ?? 0 },
      { code: 'billing_reconciliation_pending', count: reconciliation?.count ?? 0, oldestAt: reconciliation?.oldestAt ?? null },
      { code: 'media_accounting_not_ready', count: accounting?.count ?? 0 },
      { code: 'media_accounting_drift', count: drift?.count ?? 0 },
      { code: 'media_cleanup_pending', count: (cleanup?.count ?? 0) + (reservations?.count ?? 0),
        bytes: (cleanup?.bytes ?? 0) + (reservations?.bytes ?? 0) },
      { code: 'reminder_queue_pending', count: reminders?.count ?? 0, oldestAt: reminders?.oldestAt ?? null },
      { code: 'reminder_invalid_token_outcomes', count: invalidTokens?.count ?? 0 },
      { code: 'billing_analytics_backlog', count: analytics?.count ?? 0, oldestAt: analytics?.oldestAt ?? null }
    ]
  };
});
