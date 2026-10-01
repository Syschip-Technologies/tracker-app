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
  if (!Number.isFinite(Date.parse(occurredAt))) return false;
  const payload = JSON.stringify(sanitizeAnalyticsProperties(eventName, properties, analyticsPolicyFromRuntime(runtimeConfig)));
  // Check consent in the insertion statement so a revocation cannot interleave
  // between an application check and persistence. Delayed facts before opt-in
  // are unobserved; only the verified signup anchor has a bounded exception.
  await getDb().run(sql`INSERT INTO billing_analytics_outbox
    (id,user_id,environment,event_name,dedupe_key,properties_json,status,attempts,next_attempt_at,occurred_at,created_at,updated_at)
    SELECT ${crypto.randomUUID()},${userId},${environment},${eventName},${dedupeKey},${payload},'pending',0,${now},${occurredAt},${now},${now}
    WHERE EXISTS (
      SELECT 1 FROM analytics_consent consent
      JOIN account_lifecycle lifecycle ON lifecycle.user_id=consent.user_id
      LEFT JOIN account_analytics_measurement measurement ON measurement.user_id=consent.user_id
      WHERE consent.user_id=${userId} AND consent.state='allowed' AND lifecycle.state='active'
        AND (${occurredAt}>=COALESCE(measurement.observed_from_at,consent.decided_at)
          OR (${eventName}='signup_completed' AND consent.source='anonymous'
            AND measurement.cohort_eligible=1 AND measurement.verified_signup_at=${occurredAt}))
    ) ON CONFLICT(environment,dedupe_key) DO NOTHING`);
  return true;
}

export async function claimBillingAnalytics(limit = 25, leaseMs = 30_000) {
  const now = nowIso();
  const expiry = new Date(Date.parse(now) - 7 * 24 * 60 * 60_000).toISOString();
  await getDb().run(sql`UPDATE billing_analytics_outbox SET status='discarded',properties_json='{}',
    next_attempt_at=NULL,lease_token=NULL,lease_expires_at=NULL,diagnostic_code='delivery_expired',updated_at=${now}
    WHERE environment=${getBillingConfig().environment} AND status IN ('pending','failed','processing')
      AND (status!='processing' OR lease_expires_at<=${now})
      AND (created_at<=${expiry} OR attempts>=${MAX_DELIVERY_ATTEMPTS})`);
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
      .where(and(eq(billingAnalyticsOutbox.id, item.id),
        sql`${billingAnalyticsOutbox.attempts}<${MAX_DELIVERY_ATTEMPTS} AND ${billingAnalyticsOutbox.createdAt}>${expiry}`, or(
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
  // Keep the minimal account-owned dedupe tombstone: durable sources may replay
  // after payload retention expires. Account erasure removes these rows.
  const result = await getDb().update(billingAnalyticsOutbox).set({ propertiesJson: '{}', diagnosticCode: null })
    .where(and(sql`${billingAnalyticsOutbox.status} IN ('delivered','suppressed','discarded')`,
      lte(billingAnalyticsOutbox.updatedAt, cutoff), sql`(${billingAnalyticsOutbox.propertiesJson}!='{}' OR ${billingAnalyticsOutbox.diagnosticCode} IS NOT NULL)`)).run();
  return Number((result as any)?.rowsAffected ?? (result as any)?.meta?.changes ?? 0);
}
