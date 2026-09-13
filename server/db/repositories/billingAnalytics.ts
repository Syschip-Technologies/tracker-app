import crypto from 'node:crypto';
import { and, asc, eq, lte, or, sql } from 'drizzle-orm';
import { getDb } from '../client';
import { billingAnalyticsOutbox } from '../schema';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { sanitizeAnalyticsProperties, type AnalyticsEventName, type AnalyticsProperties } from '~~/lib/domain/analytics';

const nowIso = () => new Date().toISOString();

export async function enqueueBillingAnalytics(
  userId: string,
  eventName: AnalyticsEventName,
  dedupeKey: string,
  properties: AnalyticsProperties = {}
) {
  const environment = getBillingConfig().environment;
  const now = nowIso();
  await getDb().insert(billingAnalyticsOutbox).values({
    id: crypto.randomUUID(), userId, environment, eventName, dedupeKey,
    propertiesJson: JSON.stringify(sanitizeAnalyticsProperties(eventName, properties)), status: 'pending', attempts: 0,
    nextAttemptAt: now, createdAt: now, updatedAt: now
  }).onConflictDoNothing({ target: [billingAnalyticsOutbox.environment, billingAnalyticsOutbox.dedupeKey] }).run();
}

export async function claimBillingAnalytics(limit = 25, leaseMs = 30_000) {
  const now = nowIso();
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
  const row = await getDb().select({ attempts: billingAnalyticsOutbox.attempts }).from(billingAnalyticsOutbox)
    .where(and(eq(billingAnalyticsOutbox.id, id), eq(billingAnalyticsOutbox.leaseToken, leaseToken))).get();
  const delayMs = Math.min(60 * 60_000, 30_000 * 2 ** Math.min(Math.max(0, (row?.attempts ?? 1) - 1), 6));
  await getDb().update(billingAnalyticsOutbox).set({
    status: delivered ? 'delivered' : 'failed', deliveredAt: delivered ? now : null,
    nextAttemptAt: delivered ? null : new Date(Date.now() + delayMs).toISOString(),
    leaseToken: null, leaseExpiresAt: null, diagnosticCode: delivered ? null : code ?? 'delivery_failed', updatedAt: now
  }).where(and(eq(billingAnalyticsOutbox.id, id), eq(billingAnalyticsOutbox.leaseToken, leaseToken))).run();
}
