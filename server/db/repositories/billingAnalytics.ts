import crypto from 'node:crypto';
import { and, asc, eq, lte, or, sql } from 'drizzle-orm';
import { useRuntimeConfig } from '#imports';
import { getDb } from '../client';
import { billingAnalyticsOutbox } from '../schema';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { isAnalyticsEventName, sanitizeAnalyticsProperties, type AnalyticsEventName, type AnalyticsProperties } from '~~/lib/domain/analytics';
import { analyticsPolicyFromRuntime } from '~~/lib/domain/analyticsTransport';
import { isAnalyticsAllowed } from './analyticsConsent';

const nowIso = () => new Date().toISOString();
const MAX_DELIVERY_ATTEMPTS = 10;

export async function enqueueBillingAnalytics(
  userId: string,
  eventName: AnalyticsEventName,
  dedupeKey: string,
  properties: AnalyticsProperties = {},
  occurredAt = nowIso()
) {
  if (!isAnalyticsEventName(eventName)) return false;
  const runtimeConfig = useRuntimeConfig();
  if (!runtimeConfig.public.analytics?.enabled || !runtimeConfig.public.posthog?.publicKey) return false;
  if (!await isAnalyticsAllowed(userId)) return false;
  const environment = getBillingConfig().environment;
  const now = nowIso();
  await getDb().insert(billingAnalyticsOutbox).values({
    id: crypto.randomUUID(), userId, environment, eventName, dedupeKey,
    propertiesJson: JSON.stringify(sanitizeAnalyticsProperties(eventName, properties, analyticsPolicyFromRuntime(runtimeConfig))), status: 'pending', attempts: 0,
    nextAttemptAt: now, occurredAt, createdAt: now, updatedAt: now
  }).onConflictDoNothing({ target: [billingAnalyticsOutbox.environment, billingAnalyticsOutbox.dedupeKey] }).run();
  return true;
}

export async function claimBillingAnalytics(limit = 25, leaseMs = 30_000) {
  const now = nowIso();
  await getDb().run(sql`UPDATE billing_analytics_outbox SET status='suppressed',properties_json='{}',
    next_attempt_at=NULL,lease_token=NULL,lease_expires_at=NULL,diagnostic_code='consent_revoked',updated_at=${now}
    WHERE status IN ('pending','failed','processing') AND NOT EXISTS (
      SELECT 1 FROM analytics_consent consent JOIN account_lifecycle lifecycle ON lifecycle.user_id=consent.user_id
      WHERE consent.user_id=billing_analytics_outbox.user_id AND consent.state='allowed' AND lifecycle.state='active'
    )`);
  const due = await getDb().select({ id: billingAnalyticsOutbox.id }).from(billingAnalyticsOutbox)
    .where(and(eq(billingAnalyticsOutbox.environment, getBillingConfig().environment), or(
      and(sql`${billingAnalyticsOutbox.status} IN ('pending', 'failed')`,
        or(sql`${billingAnalyticsOutbox.nextAttemptAt} IS NULL`, lte(billingAnalyticsOutbox.nextAttemptAt, now))),
      and(eq(billingAnalyticsOutbox.status, 'processing'), lte(billingAnalyticsOutbox.leaseExpiresAt, now))
    ))).orderBy(asc(billingAnalyticsOutbox.createdAt)).limit(Math.max(1, Math.min(50, limit))).all();
  const claimed = [];
  for (const item of due) {
    const token = crypto.randomUUID();
    await getDb().update(billingAnalyticsOutbox).set({ status: 'processing', leaseToken: token,
      leaseExpiresAt: new Date(Date.now() + leaseMs).toISOString(), attempts: sql`${billingAnalyticsOutbox.attempts} + 1`, updatedAt: now })
      .where(and(eq(billingAnalyticsOutbox.id, item.id), or(
        sql`${billingAnalyticsOutbox.status} IN ('pending', 'failed')`,
        and(eq(billingAnalyticsOutbox.status, 'processing'), lte(billingAnalyticsOutbox.leaseExpiresAt, now))
      ))).run();
    const row = await getDb().select().from(billingAnalyticsOutbox)
      .where(and(eq(billingAnalyticsOutbox.id, item.id), eq(billingAnalyticsOutbox.leaseToken, token))).get();
    if (row) claimed.push(row);
  }
  return claimed;
}

export async function finishBillingAnalytics(id: string, leaseToken: string, delivered: boolean, code?: string) {
  const now = nowIso();
  const row = await getDb().select({ attempts: billingAnalyticsOutbox.attempts, createdAt: billingAnalyticsOutbox.createdAt }).from(billingAnalyticsOutbox)
    .where(and(eq(billingAnalyticsOutbox.id, id), eq(billingAnalyticsOutbox.leaseToken, leaseToken))).get();
  const delayMs = Math.min(60 * 60_000, 30_000 * 2 ** Math.min(Math.max(0, (row?.attempts ?? 1) - 1), 6));
  const expired = !delivered && (
    (row?.attempts ?? 1) >= MAX_DELIVERY_ATTEMPTS
    || Boolean(row?.createdAt && Date.now() - Date.parse(row.createdAt) >= 7 * 24 * 60 * 60_000)
  );
  await getDb().update(billingAnalyticsOutbox).set({
    status: delivered ? 'delivered' : expired ? 'discarded' : 'failed', deliveredAt: delivered ? now : null,
    propertiesJson: expired ? '{}' : undefined,
    nextAttemptAt: delivered || expired ? null : new Date(Date.now() + delayMs).toISOString(),
    leaseToken: null, leaseExpiresAt: null, diagnosticCode: delivered ? null : code ?? 'delivery_failed', updatedAt: now
  }).where(and(eq(billingAnalyticsOutbox.id, id), eq(billingAnalyticsOutbox.leaseToken, leaseToken))).run();
}

export async function suppressBillingAnalytics(id: string, leaseToken: string, code = 'consent_revoked') {
  const now = nowIso();
  await getDb().update(billingAnalyticsOutbox).set({ status: 'suppressed', propertiesJson: '{}',
    nextAttemptAt: null, leaseToken: null, leaseExpiresAt: null, diagnosticCode: code, updatedAt: now })
    .where(and(eq(billingAnalyticsOutbox.id, id), eq(billingAnalyticsOutbox.leaseToken, leaseToken))).run();
}

export async function cleanupAnalyticsOutbox(now = new Date()) {
  const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60_000).toISOString();
  const result = await getDb().delete(billingAnalyticsOutbox)
    .where(and(sql`${billingAnalyticsOutbox.status} IN ('delivered','suppressed','discarded')`, lte(billingAnalyticsOutbox.updatedAt, cutoff))).run();
  return Number((result as any)?.rowsAffected ?? (result as any)?.meta?.changes ?? 0);
}
