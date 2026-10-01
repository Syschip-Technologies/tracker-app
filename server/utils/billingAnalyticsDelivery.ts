import { claimBillingAnalytics, enqueueBillingAnalytics, finishBillingAnalytics, suppressBillingAnalytics } from '~~/server/db/repositories/billingAnalytics';
import { deliverBillingAnalyticsEvent } from './analytics';
import { analyticsEventNames, type AnalyticsEventName } from '~~/lib/domain/analytics';
import { getDb } from '~~/server/db/client';
import { billingAccessProjection } from '~~/server/db/schema';
import { asc, sql } from 'drizzle-orm';
import { getAccountUsage } from './entitlements';
import { getBillingConfig } from './billingConfig';
import { useRuntimeConfig } from '#imports';

const allowed = new Set<string>(analyticsEventNames);

export async function deliverDueBillingAnalytics(limit = 25) {
  const rows = await claimBillingAnalytics(limit);
  const results = await Promise.allSettled(rows.map(async (row) => {
    if (!allowed.has(row.eventName)) {
      await finishBillingAnalytics(row.id, row.leaseToken!, true);
      return 'unsupported';
    }
    let properties: Record<string, string | number | boolean | null> = {};
    try { properties = JSON.parse(row.propertiesJson); } catch { /* safe empty payload */ }
    const result = await deliverBillingAnalyticsEvent(row.userId, row.eventName as AnalyticsEventName, row.dedupeKey, properties, row.occurredAt);
    if (result.invalidIdentity) {
      await suppressBillingAnalytics(row.id, row.leaseToken!, 'invalid_analytics_identity');
      return 'suppressed';
    }
    if (result.consentDenied) {
      await suppressBillingAnalytics(row.id, row.leaseToken!);
      return 'suppressed';
    }
    if (result.disabled) {
      await suppressBillingAnalytics(row.id, row.leaseToken!, 'analytics_disabled');
      return 'disabled';
    }
    await finishBillingAnalytics(row.id, row.leaseToken!, result.delivered, 'analytics_delivery_failed');
    return result.delivered ? 'delivered' : result.disabled ? 'disabled' : 'failed';
  }));
  return { attempted: rows.length, failed: results.filter((item) => item.status === 'rejected').length };
}

export async function enqueueDailyBillingUsage(limit = 100, now = new Date()) {
  const runtime = useRuntimeConfig();
  if (!runtime.public.analytics?.enabled || !runtime.public.posthog?.publicKey) return;
  const day = now.toISOString().slice(0, 10);
  const environment = getBillingConfig().environment;
  const usagePrefix = `usage:${day}:`;
  const users = await getDb().select({ userId: billingAccessProjection.userId }).from(billingAccessProjection)
    .where(sql`EXISTS (SELECT 1 FROM analytics_consent consent
      JOIN account_lifecycle lifecycle ON lifecycle.user_id=consent.user_id
      WHERE consent.user_id=${billingAccessProjection.userId} AND consent.state='allowed' AND lifecycle.state='active')
    AND NOT EXISTS (
      SELECT 1 FROM billing_analytics_outbox queued
      WHERE queued.environment = ${environment}
        AND queued.dedupe_key = ${usagePrefix} || ${billingAccessProjection.userId}
    )`)
    .orderBy(asc(billingAccessProjection.userId)).limit(Math.max(1, Math.min(100, limit))).all();
  await Promise.allSettled(users.map(async ({ userId }) => {
    const usage = await getAccountUsage(userId);
    const events: Array<Promise<unknown>> = [
      enqueueBillingAnalytics(userId, 'billing_usage_snapshot', `${usagePrefix}${userId}`, {
        day, active_habits: usage.activeHabits.used, story_items: usage.storyItems.used,
        storage_used_bytes: usage.storageBytes.usedBytes, storage_reserved_bytes: usage.storageBytes.reservedBytes
      })
    ];
    const resources = [
      { resource: 'active_habits', used: usage.activeHabits.used, limit: usage.activeHabits.limit,
        approaching: usage.activeHabits.isApproachingQuota, over: usage.activeHabits.isAtOrOverQuota },
      { resource: 'story_items', used: usage.storyItems.used, limit: usage.storyItems.limit,
        approaching: usage.storyItems.isApproachingQuota, over: usage.storyItems.isAtOrOverQuota },
      { resource: 'storage_bytes', used: usage.storageBytes.totalChargedBytes, limit: usage.storageBytes.limitBytes,
        approaching: usage.storageBytes.isApproachingQuota, over: usage.storageBytes.isAtOrOverQuota }
    ];
    for (const resource of resources) {
      if (!resource.approaching || resource.over) continue;
      events.push(enqueueBillingAnalytics(userId, 'quota_approaching',
        `approaching:${day}:${userId}:${resource.resource}`, {
          resource: resource.resource, usage: resource.used, limit: resource.limit, platform: 'server'
        }));
    }
    await Promise.allSettled(events);
  }));
}
