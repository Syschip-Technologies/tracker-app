import crypto from 'node:crypto';
import { and, asc, desc, eq, lte, or, sql } from 'drizzle-orm';
import type { D1BatchStatement } from '~~/lib/database/d1Batch';
import { executeD1Batch, getDb } from '../client';
import { billingRcOutbox, billingWebPayments, billingWebSubscriptions } from '../schema';
import type { LedgerPayment, LedgerResult, RcCommand } from '~~/server/utils/billing/webLedger';

const nowIso = () => new Date().toISOString();
const OPEN_STATES = ['checkout', 'active', 'grace', 'on_hold'] as const;
const RC_BLOCK_AFTER_ATTEMPTS = 50;

export type WebSubscriptionRow = typeof billingWebSubscriptions.$inferSelect;
export type WebPaymentRow = typeof billingWebPayments.$inferSelect;

export class OpenWebSubscriptionExists extends Error {
  constructor() { super('open_web_subscription_exists'); }
}

export interface NewCheckout {
  id: string;
  userId: string;
  environment: string;
  provider: string;
  appUserId: string;
  customerEmail: string;
  cadence: 'monthly' | 'annual';
  currency: string;
  amountMinor: number;
  catalogVersion: number;
  checkoutExpiresAt: string;
  billingCountry: string;
  billingState: string | null;
  ipCountry: string | null;
}

/** Creates the ledger row before the provider subscription, so its id doubles as the provider
 * subscription id and checkout retries are idempotent. One open subscription per account and
 * environment is enforced by a partial unique index. An earlier checkout still holds the slot until
 * a sync confirms its mandate dead (never on its local TTL alone, which could free the slot while
 * the old checkout can still be paid). */
export async function createCheckoutRow(input: NewCheckout) {
  const now = nowIso();
  try {
    await executeD1Batch([
      {
        sql: `INSERT INTO billing_web_subscriptions (id,user_id,environment,provider,app_user_id,customer_email,cadence,currency,amount_minor,
          catalog_version,state,auto_renew,checkout_expires_at,next_sync_at,billing_country,billing_state,ip_country,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,'checkout',1,?,?,?,?,?,?,?)`,
        params: [input.id, input.userId, input.environment, input.provider, input.appUserId, input.customerEmail, input.cadence, input.currency,
          input.amountMinor, input.catalogVersion, input.checkoutExpiresAt, new Date(Date.now() + 5 * 60_000).toISOString(),
          input.billingCountry, input.billingState, input.ipCountry, now, now]
      }
    ]);
  } catch (error) {
    if (/UNIQUE constraint failed/i.test(String((error as Error)?.message ?? error))) throw new OpenWebSubscriptionExists();
    throw error;
  }
}

export async function setWebProviderRef(id: string, providerRef: string | null) {
  if (!providerRef) return;
  await getDb().update(billingWebSubscriptions).set({ providerRef, updatedAt: nowIso() })
    .where(and(eq(billingWebSubscriptions.id, id), sql`${billingWebSubscriptions.providerRef} IS NULL`)).run();
}

/** Drops a checkout whose provider subscription could not be created. */
export async function abandonCheckoutRow(id: string) {
  await getDb().update(billingWebSubscriptions).set({ state: 'abandoned', nextSyncAt: null, updatedAt: nowIso() })
    .where(and(eq(billingWebSubscriptions.id, id), eq(billingWebSubscriptions.state, 'checkout'))).run();
}

export async function getWebSubscription(id: string) {
  return await getDb().select().from(billingWebSubscriptions).where(eq(billingWebSubscriptions.id, id)).get() ?? null;
}

export async function getOpenWebSubscription(userId: string, environment: string) {
  return await getDb().select().from(billingWebSubscriptions).where(and(
    eq(billingWebSubscriptions.userId, userId), eq(billingWebSubscriptions.environment, environment),
    sql`${billingWebSubscriptions.state} IN ('checkout','active','grace','on_hold')`
  )).get() ?? null;
}

export async function listWebSubscriptionsForUser(userId: string, environment: string) {
  return await getDb().select().from(billingWebSubscriptions).where(and(
    eq(billingWebSubscriptions.userId, userId), eq(billingWebSubscriptions.environment, environment)
  )).orderBy(desc(billingWebSubscriptions.createdAt)).all();
}

export async function listWebPayments(subscriptionId: string) {
  return await getDb().select().from(billingWebPayments).where(eq(billingWebPayments.subscriptionId, subscriptionId))
    .orderBy(asc(billingWebPayments.processedAt)).all();
}

export async function listDueWebSyncs(environment: string, limit = 10) {
  const now = nowIso();
  return await getDb().select({ id: billingWebSubscriptions.id }).from(billingWebSubscriptions).where(and(
    eq(billingWebSubscriptions.environment, environment), lte(billingWebSubscriptions.nextSyncAt, now),
    or(sql`${billingWebSubscriptions.syncLeaseExpiresAt} IS NULL`, lte(billingWebSubscriptions.syncLeaseExpiresAt, now))
  )).orderBy(asc(billingWebSubscriptions.nextSyncAt)).limit(Math.max(1, Math.min(50, limit))).all();
}

/** Records the user's cancellation intent; the sync turns it into a provider cancel and keeps
 * retrying until the mandate is dead. Access continues to the paid-through date. `expectedId`
 * limits it to the row the caller already checked, so a row opened since then is never cancelled. */
export async function requestWebCancel(userId: string, environment: string, expectedId?: string) {
  const now = nowIso();
  const open = await getOpenWebSubscription(userId, environment);
  if (!open || open.state === 'checkout' || (expectedId && open.id !== expectedId)) return null;
  await getDb().update(billingWebSubscriptions).set({ cancelRequestedAt: now, nextSyncAt: now, updatedAt: now })
    .where(and(eq(billingWebSubscriptions.id, open.id), sql`${billingWebSubscriptions.cancelRequestedAt} IS NULL`)).run();
  return open.id;
}

export async function requestWebSync(id: string) {
  await getDb().update(billingWebSubscriptions).set({ nextSyncAt: nowIso() })
    .where(eq(billingWebSubscriptions.id, id)).run();
}

/** Leases one subscription for a sync. Syncs also fence on `revision`, so a lost lease cannot commit. */
export async function claimWebSync(id: string, leaseMs = 60_000) {
  const now = nowIso();
  const token = crypto.randomUUID();
  await getDb().update(billingWebSubscriptions).set({ syncLeaseToken: token, syncLeaseExpiresAt: new Date(Date.now() + leaseMs).toISOString() })
    .where(and(eq(billingWebSubscriptions.id, id),
      or(sql`${billingWebSubscriptions.syncLeaseExpiresAt} IS NULL`, lte(billingWebSubscriptions.syncLeaseExpiresAt, now)))).run();
  return await getDb().select().from(billingWebSubscriptions)
    .where(and(eq(billingWebSubscriptions.id, id), eq(billingWebSubscriptions.syncLeaseToken, token))).get() ?? null;
}

export async function releaseWebSync(id: string, leaseToken: string, retryAt?: string) {
  await getDb().update(billingWebSubscriptions).set({
    syncLeaseToken: null, syncLeaseExpiresAt: null, ...(retryAt ? { nextSyncAt: retryAt } : {})
  }).where(and(eq(billingWebSubscriptions.id, id), eq(billingWebSubscriptions.syncLeaseToken, leaseToken))).run();
}

const ledgerKey = (payment: Pick<LedgerPayment, 'kind' | 'providerPaymentId'>) => `${payment.kind}:${payment.providerPaymentId}`;

/** Commits one sync atomically: subscription state, payment upserts and ordered RevenueCat
 * commands. Every statement after the first is guarded on the new revision, so a stale or
 * concurrent sync writes nothing. Returns false when another writer won. */
export async function commitWebSync(row: WebSubscriptionRow, leaseToken: string, result: LedgerResult) {
  const now = nowIso();
  const next = row.revision + 1;
  // A unique commit token (left in sync_lease_token with no expiry) fences every statement of this
  // batch: a stale worker whose first UPDATE fails can never satisfy a later guard.
  const commitToken = `commit:${crypto.randomUUID()}`;
  const guard = `EXISTS (SELECT 1 FROM billing_web_subscriptions WHERE id=? AND revision=? AND sync_lease_token=?)`;
  const patch = result.patch;
  const statements: D1BatchStatement[] = [{
    sql: `UPDATE billing_web_subscriptions SET state=?, auto_renew=?, mandate_status=?, first_charge_at=?, paid_through_at=?,
      grace_ends_at=?, retries_in_cycle=?, last_retry_at=?, rc_status=?, rc_gives_access=?, rc_auto_renew=?, rc_period_starts_at=?,
      rc_period_ends_at=?, rc_updated_at=?,
      next_sync_at=CASE WHEN next_sync_at IS NOT NULL AND next_sync_at IS NOT ? AND (? IS NULL OR next_sync_at < ?) THEN next_sync_at ELSE ? END,
      instrument_country=COALESCE(?, instrument_country),
      revision=?, sync_lease_token=?, sync_lease_expires_at=NULL, updated_at=?
      WHERE id=? AND revision=? AND sync_lease_token=?`,
    params: [patch.state, patch.autoRenew, patch.mandateStatus ?? null, patch.firstChargeAt ?? null, patch.paidThroughAt ?? null,
      patch.graceEndsAt ?? null, patch.retriesInCycle ?? 0, patch.lastRetryAt ?? null, patch.rcStatus ?? null,
      patch.rcGivesAccess ?? null, patch.rcAutoRenew ?? null, patch.rcPeriodStartsAt ?? null, patch.rcPeriodEndsAt ?? null,
      patch.rcUpdatedAt ?? null,
      // A wake-up (webhook, cancel) recorded after this sync claimed the row moved next_sync_at
      // away from the claimed value; keep the earlier of it and the derived time so it is not lost.
      row.nextSyncAt ?? null, patch.nextSyncAt, patch.nextSyncAt, patch.nextSyncAt,
      patch.instrumentCountry ?? null, next, commitToken, now, row.id, row.revision, leaseToken]
  }];
  for (const payment of result.payments) {
    statements.push({
      sql: `INSERT INTO billing_web_payments (id,subscription_id,user_id,environment,provider,provider_payment_id,provider_reference,kind,status,
        amount_minor,currency,processed_at,schedule_at,covers_from,covers_until,rc_posted,created_at,updated_at)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${guard}
        ON CONFLICT(environment,provider,provider_payment_id,kind) DO UPDATE SET status=excluded.status,
          processed_at=COALESCE(billing_web_payments.processed_at, excluded.processed_at),
          provider_reference=COALESCE(billing_web_payments.provider_reference, excluded.provider_reference),
          schedule_at=COALESCE(billing_web_payments.schedule_at, excluded.schedule_at),
          covers_from=COALESCE(billing_web_payments.covers_from, excluded.covers_from),
          covers_until=COALESCE(billing_web_payments.covers_until, excluded.covers_until),
          rc_posted=MAX(billing_web_payments.rc_posted, excluded.rc_posted),
          updated_at=excluded.updated_at`,
      params: [crypto.randomUUID(), row.id, row.userId, row.environment, row.provider, payment.providerPaymentId, payment.providerReference ?? null, payment.kind,
        payment.status, payment.amountMinor, payment.currency, payment.processedAt, payment.scheduleAt, payment.coversFrom,
        payment.coversUntil, payment.rcPosted, now, now, row.id, next, commitToken]
    });
  }
  result.commands.forEach((command: RcCommand, index) => {
    statements.push({
      sql: `INSERT INTO billing_rc_outbox (id,subscription_id,environment,sequence,priority,kind,payload_json,status,attempts,
        next_attempt_at,created_at,updated_at)
        SELECT ?,?,?,COALESCE((SELECT MAX(sequence) FROM billing_rc_outbox WHERE subscription_id=?),0)+1,?,?,?,'pending',0,?,?,?
        WHERE ${guard}`,
      params: [crypto.randomUUID(), row.id, row.environment, row.id, command.priority, command.kind,
        JSON.stringify({ payload: command.payload, paymentKeys: command.paymentKeys, order: index }), now, now, now, row.id, next, commitToken]
    });
  });
  // Customer notices ride the same fenced batch, so a notice exists exactly when its state change does.
  if (row.customerEmail && !row.userId.startsWith('deleted:')) {
    for (const notice of result.notices) {
      statements.push({
        sql: `INSERT INTO email_outbox (id,user_id,category,template,idempotency_key,to_email,data_json,status,attempts,
          next_attempt_at,created_at,updated_at)
          SELECT ?,?,'billing',?,?,?,?,'pending',0,?,?,? WHERE ${guard}
          ON CONFLICT(idempotency_key) DO NOTHING`,
        params: [crypto.randomUUID(), row.userId, notice.template, notice.key, row.customerEmail, JSON.stringify(notice.data),
          now, now, now, row.id, next, commitToken]
      });
    }
  }
  await executeD1Batch(statements);
  const after = await getDb().select({ token: billingWebSubscriptions.syncLeaseToken }).from(billingWebSubscriptions)
    .where(eq(billingWebSubscriptions.id, row.id)).get();
  return after?.token === commitToken;
}

export type RcCommandRow = typeof billingRcOutbox.$inferSelect;

/** Claims the next RevenueCat command per subscription: strictly in sequence, revocations first
 * across subscriptions. A blocked command holds its subscription's later commands until resolved. */
export async function claimRcCommands(environment: string, limit = 20, leaseMs = 60_000) {
  const now = nowIso();
  const due = await getDb().all<{ id: string }>(sql`SELECT o.id FROM billing_rc_outbox o
    WHERE o.environment=${environment}
      AND ((o.status IN ('pending','failed') AND (o.next_attempt_at IS NULL OR o.next_attempt_at<=${now}))
        OR (o.status='processing' AND o.lease_expires_at<=${now}))
      AND NOT EXISTS (SELECT 1 FROM billing_rc_outbox earlier WHERE earlier.subscription_id=o.subscription_id
        AND earlier.sequence<o.sequence AND earlier.status!='sent')
    ORDER BY o.priority DESC, o.created_at ASC LIMIT ${Math.max(1, Math.min(50, limit))}`);
  const claimed: RcCommandRow[] = [];
  for (const item of due) {
    const token = crypto.randomUUID();
    await getDb().update(billingRcOutbox).set({ status: 'processing', leaseToken: token,
      leaseExpiresAt: new Date(Date.now() + leaseMs).toISOString(), attempts: sql`${billingRcOutbox.attempts} + 1`, updatedAt: now })
      .where(and(eq(billingRcOutbox.id, item.id), or(
        sql`${billingRcOutbox.status} IN ('pending','failed')`,
        and(eq(billingRcOutbox.status, 'processing'), lte(billingRcOutbox.leaseExpiresAt, now))
      ))).run();
    const row = await getDb().select().from(billingRcOutbox)
      .where(and(eq(billingRcOutbox.id, item.id), eq(billingRcOutbox.leaseToken, token))).get();
    if (row) claimed.push(row);
  }
  return claimed;
}

export async function finishRcCommand(row: RcCommandRow, leaseToken: string, outcome: { kind: 'sent' } | { kind: 'retry' | 'blocked'; code: string }) {
  const now = nowIso();
  if (outcome.kind === 'sent') {
    await getDb().update(billingRcOutbox).set({ status: 'sent', sentAt: now, leaseToken: null, leaseExpiresAt: null,
      diagnosticCode: null, nextAttemptAt: null, updatedAt: now })
      .where(and(eq(billingRcOutbox.id, row.id), eq(billingRcOutbox.leaseToken, leaseToken))).run();
    return;
  }
  const blocked = outcome.kind === 'blocked' || row.attempts >= RC_BLOCK_AFTER_ATTEMPTS;
  const delayMs = Math.min(6 * 60 * 60_000, 30_000 * 2 ** Math.min(Math.max(0, row.attempts - 1), 10));
  await getDb().update(billingRcOutbox).set({
    status: blocked ? 'blocked' : 'failed', diagnosticCode: outcome.code, leaseToken: null, leaseExpiresAt: null,
    nextAttemptAt: blocked ? null : new Date(Date.now() + delayMs).toISOString(), updatedAt: now
  }).where(and(eq(billingRcOutbox.id, row.id), eq(billingRcOutbox.leaseToken, leaseToken))).run();
}

/** RevenueCat customers whose deletion was deferred by account deletion and are now safe to delete:
 * no open web subscription and no unsent RevenueCat command remain for that billing id. */
export async function listWebCustomerCleanups(environment: string, limit = 10) {
  const rows = await getDb().all<{ app_user_id: string }>(sql`SELECT DISTINCT s.app_user_id FROM billing_web_subscriptions s
    WHERE s.environment=${environment} AND s.rc_customer_cleanup=1
      AND NOT EXISTS (SELECT 1 FROM billing_web_subscriptions open_row WHERE open_row.app_user_id=s.app_user_id
        AND (open_row.state IN ('checkout','active','grace','on_hold')
          OR COALESCE(open_row.mandate_status, 'INITIALIZED') IN ('ACTIVE','ON_HOLD','PAUSED','CUSTOMER_PAUSED','INITIALIZED','BANK_APPROVAL_PENDING')))
      AND NOT EXISTS (SELECT 1 FROM billing_rc_outbox q JOIN billing_web_subscriptions x ON x.id=q.subscription_id
        WHERE x.app_user_id=s.app_user_id AND q.status!='sent')
    LIMIT ${Math.max(1, Math.min(50, limit))}`);
  return rows.map(row => row.app_user_id);
}

export async function markWebCustomerCleaned(appUserId: string) {
  await getDb().update(billingWebSubscriptions).set({ rcCustomerCleanup: 0, updatedAt: nowIso() })
    .where(eq(billingWebSubscriptions.appUserId, appUserId)).run();
}

/** Records an operator refund or chargeback against one settled payment. `revoke` ties it to the
 * payment's covered period, which ends access for that period once the reversal is `success`, and
 * stops renewal now. Refunds start `pending` until the provider confirms them (web sync);
 * chargebacks are recorded as the provider reports them. Idempotent per provider refund id. */
export async function recordWebReversal(input: {
  subscription: WebSubscriptionRow; payment: WebPaymentRow; providerRefundId: string;
  kind: 'refund' | 'chargeback'; amountMinor: number; revoke: boolean; status: 'pending' | 'success';
}) {
  const now = nowIso();
  const { subscription, payment } = input;
  await executeD1Batch([
    {
      sql: `INSERT INTO billing_web_payments (id,subscription_id,user_id,environment,provider,provider_payment_id,kind,status,
        amount_minor,currency,processed_at,schedule_at,covers_from,covers_until,rc_posted,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,NULL,?,?,0,?,?)
        ON CONFLICT(environment,provider,provider_payment_id,kind) DO NOTHING`,
      params: [crypto.randomUUID(), subscription.id, subscription.userId, subscription.environment, subscription.provider,
        input.providerRefundId, input.kind, input.status, input.amountMinor, payment.currency, now,
        input.revoke ? payment.coversFrom : null, input.revoke ? payment.coversUntil : null, now, now]
    },
    {
      sql: `UPDATE billing_web_subscriptions SET cancel_requested_at=CASE WHEN ? THEN COALESCE(cancel_requested_at, ?) ELSE cancel_requested_at END,
        next_sync_at=?, updated_at=? WHERE id=?`,
      params: [input.revoke ? 1 : 0, now, now, now, subscription.id]
    }
  ]);
}

/** The provider rejected a refund request outright: it will never settle. */
export async function markWebRefundFailed(subscription: WebSubscriptionRow, providerRefundId: string) {
  await getDb().update(billingWebPayments).set({ status: 'failed', updatedAt: nowIso() }).where(and(
    eq(billingWebPayments.environment, subscription.environment), eq(billingWebPayments.provider, subscription.provider),
    eq(billingWebPayments.providerPaymentId, providerRefundId), eq(billingWebPayments.kind, 'refund'),
    eq(billingWebPayments.status, 'pending')
  )).run();
}

export async function findWebPaymentByReference(environment: string, provider: string, providerReference: string) {
  return await getDb().select().from(billingWebPayments).where(and(
    eq(billingWebPayments.environment, environment), eq(billingWebPayments.provider, provider),
    eq(billingWebPayments.providerReference, providerReference),
    sql`${billingWebPayments.kind} IN ('auth','charge')`
  )).get() ?? null;
}

/** The account's web payments for Settings → Plan billing history (newest first). */
export async function listWebBillingHistory(userId: string, environment: string, limit = 50) {
  return await getDb().select({
    id: billingWebPayments.id, kind: billingWebPayments.kind, status: billingWebPayments.status,
    amountMinor: billingWebPayments.amountMinor, currency: billingWebPayments.currency,
    processedAt: billingWebPayments.processedAt, coversUntil: billingWebPayments.coversUntil
  }).from(billingWebPayments).where(and(
    eq(billingWebPayments.userId, userId), eq(billingWebPayments.environment, environment),
    sql`${billingWebPayments.status} IN ('success','failed')`, sql`${billingWebPayments.processedAt} IS NOT NULL`
  )).orderBy(desc(billingWebPayments.processedAt)).limit(limit).all();
}

export function webSubscriptionIsOpen(state: string) {
  return (OPEN_STATES as readonly string[]).includes(state);
}

export { ledgerKey };

/** A settled first-period or renewal payment by the provider's payment id (Razorpay `pay_…`). */
export async function findWebPaymentByProviderId(environment: string, provider: string, providerPaymentId: string) {
  return await getDb().select().from(billingWebPayments).where(and(
    eq(billingWebPayments.environment, environment), eq(billingWebPayments.provider, provider),
    eq(billingWebPayments.providerPaymentId, providerPaymentId),
    sql`${billingWebPayments.kind} IN ('auth','charge')`
  )).get() ?? null;
}

/** The ledger row bound to a provider subscription (Razorpay `sub_…`). */
export async function findWebSubscriptionByProviderRef(environment: string, provider: string, providerRef: string) {
  return await getDb().select().from(billingWebSubscriptions).where(and(
    eq(billingWebSubscriptions.environment, environment), eq(billingWebSubscriptions.provider, provider),
    eq(billingWebSubscriptions.providerRef, providerRef)
  )).get() ?? null;
}
