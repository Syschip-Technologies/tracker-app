import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { expectedSchema, expectedTriggersAndIndexes } from '../lib/database/schemaDefinition';
import { runNativeD1Batch } from '../lib/database/d1Batch';
import * as schema from '../server/db/schema';
import { setDbClientForTesting, setD1BatchExecutorForTesting } from '../server/db/client';
import { addCadence, providerScheduleDate } from '../server/utils/billing/webCatalog';
import { deriveWebLedger, type LedgerPayment, type LedgerSubscription, type ProviderPayment, type ProviderSnapshot } from '../server/utils/billing/webLedger';
import { claimWebSync, commitWebSync, createCheckoutRow, getWebSubscription, listWebCustomerCleanups, listWebPayments, OpenWebSubscriptionExists } from '../server/db/repositories/webBilling';
import { closedMandatesSettled, processRcOutbox, setWebProviderGatewayForTesting, syncWebSubscription } from '../server/utils/billing/webSync';
import { setRevenueCatExternalFetchForTesting } from '../server/utils/billing/revenueCatExternal';
import { disputeOutcome, normalizePayments, verifyWebhook } from '../server/utils/billing/providers/cashfree';
import crypto from 'node:crypto';
import { cancelSubscription, fetchPaymentSubscription, normalizeInvoices, verifyRazorpayWebhook, verifyCheckoutSignature, setRazorpayFetchForTesting, planMatches, webhookRefs } from '../server/utils/billing/providers/razorpay';
import { formatWebMoney, razorpayContact, WEB_CURRENCY_CODES, WEB_PRICES as DOMAIN_PRICES, WEB_REGULAR_PRICES, webCurrenciesFor, webTaxNote } from '../lib/domain/webBilling';
import { requiredWorkerSecrets } from '../scripts/lib/release.mjs';
import { loadPhoneTools } from '../app/utils/phoneInput';
import { mandateFromRazorpayStatus } from '../server/utils/billing/webLedger';
import { EventEmitter } from 'node:events';
import { createEvent as createH3Event } from 'h3';
import payglocalWebhook from '../server/api/billing/webhooks/payglocal.post';
import { probePayglocalWebhook, resetPayglocalProbeForTesting } from '../server/utils/billing/providers/payglocalWebhookProbe';

const context = (now: string) => ({ now: new Date(now), amountMinor: 799, environment: 'sandbox' as const, productId: 'pro_monthly' });

function baseRow(overrides: Partial<LedgerSubscription> = {}): LedgerSubscription {
  return {
    id: 'sub-1', appUserId: 'app-1', cadence: 'monthly', currency: 'USD', state: 'checkout', mandateStatus: null,
    checkoutExpiresAt: '2026-01-01T02:30:00.000Z', firstChargeAt: null, paidThroughAt: null, graceEndsAt: null,
    retriesInCycle: 0, lastRetryAt: null, cancelRequestedAt: null, rcStatus: null, rcGivesAccess: null, rcAutoRenew: null,
    rcPeriodStartsAt: null, rcPeriodEndsAt: null, rcUpdatedAt: null, ...overrides
  };
}

const auth: ProviderPayment = { providerPaymentId: 'p-auth', kind: 'auth', status: 'success', amountMinor: 799, currency: 'USD',
  processedAt: '2026-01-01T00:10:00.000Z', scheduleAt: null };

function snapshot(status: string, payments: ProviderPayment[], mandate: ProviderSnapshot['mandate'] = 'active'): ProviderSnapshot {
  return { ref: 'cf-1', status, mandate, firstChargeAt: '2026-02-01T00:00:00.000Z', instrumentCountry: null, payments };
}

/** Folds a derive result into the next row/payments, as a commit would. */
function apply(row: LedgerSubscription, payments: LedgerPayment[], result: ReturnType<typeof deriveWebLedger>) {
  const next = { ...row, ...result.patch } as LedgerSubscription;
  const map = new Map(payments.map(payment => [`${payment.kind}:${payment.providerPaymentId}`, payment]));
  for (const payment of result.payments) map.set(`${payment.kind}:${payment.providerPaymentId}`, payment);
  return { row: next, payments: [...map.values()] };
}

test('calendar cadence clamps month ends and never overflows into the next month', () => {
  assert.equal(addCadence('2026-01-31T10:00:00.000Z', 'monthly'), '2026-02-28T10:00:00.000Z');
  assert.equal(addCadence('2028-01-31T10:00:00.000Z', 'monthly'), '2028-02-29T10:00:00.000Z');
  assert.equal(addCadence('2028-02-29T10:00:00.000Z', 'annual'), '2029-02-28T10:00:00.000Z');
});

test('charge dates are IST dates at least two days out', () => {
  const now = Date.parse('2026-01-10T16:00:00.000Z'); // 21:30 IST on the 10th
  assert.equal(providerScheduleDate(now, now), '2026-01-12');
  assert.equal(providerScheduleDate(Date.parse('2026-01-20T20:00:00.000Z'), now), '2026-01-21', 'IST date of the target');
});

test('checkout waits for a settled payment, then the authorisation pays the first period', () => {
  const pending = deriveWebLedger(baseRow(), [], snapshot('INITIALIZED', [], 'pending'), context('2026-01-01T00:05:00.000Z'));
  assert.equal(pending.patch.state, 'checkout');
  assert.equal(pending.commands.length, 0);

  const paid = deriveWebLedger(baseRow(), [], snapshot('ACTIVE', [auth]), context('2026-01-01T00:11:00.000Z'));
  assert.equal(paid.patch.state, 'active');
  assert.equal(paid.patch.paidThroughAt, '2026-02-01T00:10:00.000Z');
  assert.equal(paid.commands.length, 1);
  const purchase = paid.commands[0]!.payload.purchase!;
  assert.deepEqual([purchase.customer_id, purchase.source_subscription_identifier, purchase.current_period_starts_at,
    purchase.current_period_ends_at, purchase.gives_access, purchase.status, purchase.environment],
  ['app-1', 'sub-1', '2026-01-01T00:10:00.000Z', '2026-02-01T00:10:00.000Z', true, 'active', 'sandbox']);
  assert.deepEqual(paid.commands[0]!.payload.payment!.amount_in_local_currency, { gross: 7.99, currency: 'USD' });
  assert.equal(paid.payments[0]!.rcPosted, 1, 'queued payments are never queued twice');
  assert.deepEqual(paid.notices.map(notice => notice.template), ['billing.receipt']);
  assert.equal(paid.notices[0]!.data.first, true);
});

test('duplicate or regressing provider data produces no new commands', () => {
  const first = deriveWebLedger(baseRow(), [], snapshot('ACTIVE', [auth]), context('2026-01-01T00:11:00.000Z'));
  const state = apply(baseRow(), [], first);
  const again = deriveWebLedger(state.row, state.payments, snapshot('ACTIVE', [auth]), context('2026-01-01T00:20:00.000Z'));
  assert.equal(again.commands.length, 0);
  assert.equal(again.payments.length, 0);
  const regressed = deriveWebLedger(state.row, state.payments,
    snapshot('ACTIVE', [{ ...auth, status: 'pending' }]), context('2026-01-01T00:21:00.000Z'));
  assert.equal(regressed.patch.state, 'active', 'a settled payment never moves back');
});

test('we raise the renewal a day early; a failed renewal enters grace, retries and recovers on the same boundary', () => {
  let state = apply(baseRow(), [], deriveWebLedger(baseRow(), [], snapshot('ACTIVE', [auth]), context('2026-01-01T00:11:00.000Z')));
  assert.equal(state.row.paidThroughAt, '2026-02-01T00:10:00.000Z');
  const early = deriveWebLedger(state.row, state.payments, snapshot('ACTIVE', [auth]), context('2026-01-20T00:00:00.000Z'));
  assert.equal(early.actions.length, 0);
  assert.equal(early.patch.nextSyncAt, '2026-01-21T00:00:00.000Z', 'daily poll until the renewal is due');

  const due = deriveWebLedger(state.row, state.payments, snapshot('ACTIVE', [auth]), context('2026-01-28T01:00:00.000Z'));
  assert.deepEqual(due.actions, [{ kind: 'raise_charge', paymentId: 'sub-1-20260201', amountMinor: 799, scheduleDate: '2026-01-31' }]);

  const pending: ProviderPayment = { providerPaymentId: 'sub-1-20260201', kind: 'charge', status: 'pending', amountMinor: 799, currency: 'USD',
    processedAt: null, scheduleAt: '2026-01-31T03:30:00.000Z' };
  const inFlight = deriveWebLedger(state.row, state.payments, snapshot('ACTIVE', [auth, pending]), context('2026-01-29T00:00:00.000Z'));
  assert.equal(inFlight.actions.length, 0, 'never raise twice while a charge is in flight');
  state = apply(state.row, state.payments, inFlight);

  const failed: ProviderPayment = { ...pending, status: 'failed', processedAt: '2026-01-31T04:00:00.000Z' };
  const retry = deriveWebLedger(state.row, state.payments, snapshot('ACTIVE', [auth, failed]), context('2026-01-31T05:00:00.000Z'));
  assert.equal(retry.patch.state, 'active', 'still inside the paid period');
  assert.deepEqual(retry.actions.map(action => action.kind === 'raise_charge' && action.paymentId), ['sub-1-20260201-r1']);
  state = apply(state.row, state.payments, retry);

  const onHoldRetry = deriveWebLedger({ ...state.row, retriesInCycle: 0 }, state.payments.filter(item => item.providerPaymentId !== 'sub-1-20260201-r1'),
    snapshot('ON_HOLD', [auth, failed], 'on_hold'), context('2026-01-31T05:00:00.000Z'));
  assert.deepEqual(onHoldRetry.actions.map(action => action.kind), ['retry_charge'], 'ON_HOLD mandates retry the failed payment');

  const grace = deriveWebLedger(state.row, state.payments,
    snapshot('ACTIVE', [auth, failed, { ...pending, providerPaymentId: 'sub-1-20260201-r1' }]), context('2026-02-01T07:00:00.000Z'));
  assert.equal(grace.patch.state, 'grace');
  assert.equal(grace.patch.graceEndsAt, '2026-02-08T00:10:00.000Z');
  assert.equal(grace.commands[0]!.payload.purchase!.status, 'in_grace_period');
  assert.equal(grace.commands[0]!.payload.purchase!.current_period_starts_at, '2026-01-01T00:10:00.000Z', 'edit matches the stored start');
  state = apply(state.row, state.payments, grace);

  const recovered = deriveWebLedger(state.row, state.payments, snapshot('ACTIVE', [auth, failed,
    { ...pending, providerPaymentId: 'sub-1-20260201-r1', status: 'success', processedAt: '2026-02-02T04:00:00.000Z' }]), context('2026-02-02T05:00:00.000Z'));
  assert.equal(recovered.patch.state, 'active');
  assert.equal(recovered.patch.paidThroughAt, '2026-03-01T00:10:00.000Z', 'retried renewal keeps the original boundary');
  const period = recovered.commands.find(command => command.kind === 'period')!;
  assert.equal(period.payload.purchase!.current_period_starts_at, '2026-02-01T00:10:00.000Z');
  assert.equal(recovered.notices.length, 0, 'monthly renewals send no email');
  assert.deepEqual(grace.notices.map(notice => notice.template), ['billing.payment_failed']);
});

test('grace exhaustion suspends access, cancellation keeps access to period end, then expiry is posted explicitly', () => {
  let state = apply(baseRow(), [], deriveWebLedger(baseRow(), [], snapshot('ACTIVE', [auth]), context('2026-01-01T00:11:00.000Z')));
  const onHold = deriveWebLedger(state.row, state.payments, snapshot('ON_HOLD', [auth], 'on_hold'), context('2026-02-09T01:00:00.000Z'));
  assert.equal(onHold.patch.state, 'on_hold');
  assert.equal(onHold.commands[0]!.priority, 1, 'revocations jump the queue');
  assert.equal(onHold.commands[0]!.payload.purchase!.gives_access, false);

  state = apply(baseRow(), [], deriveWebLedger(baseRow(), [], snapshot('ACTIVE', [auth]), context('2026-01-01T00:11:00.000Z')));
  const cancelled = deriveWebLedger({ ...state.row, cancelRequestedAt: '2026-01-10T00:00:00.000Z' }, state.payments,
    snapshot('CANCELLED', [auth], 'dead'), context('2026-01-10T00:01:00.000Z'));
  assert.equal(cancelled.patch.state, 'active');
  assert.equal(cancelled.commands[0]!.payload.purchase!.auto_renewal_status, 'will_not_renew');
  assert.equal(cancelled.commands[0]!.payload.purchase!.gives_access, true);
  state = apply({ ...state.row, cancelRequestedAt: '2026-01-10T00:00:00.000Z' }, state.payments, cancelled);

  const expired = deriveWebLedger(state.row, state.payments, snapshot('CANCELLED', [auth], 'dead'), context('2026-02-01T00:30:00.000Z'));
  assert.equal(expired.patch.state, 'expired');
  const update = expired.commands[0]!.payload.purchase!;
  assert.deepEqual([update.status, update.gives_access, update.current_period_starts_at], ['expired', false, '2026-01-01T00:10:00.000Z']);
  assert.ok(Date.parse(String(update.updated_at)) > Date.parse(String(state.row.rcUpdatedAt)), 'updated_at strictly increases');
  assert.equal(expired.patch.nextSyncAt, null);
});

test('a refund recorded against the current period revokes access and reports a negative payment', () => {
  const state = apply(baseRow(), [], deriveWebLedger(baseRow(), [], snapshot('ACTIVE', [auth]), context('2026-01-01T00:11:00.000Z')));
  const refund: LedgerPayment = { providerPaymentId: 'r-1', kind: 'refund', status: 'success', amountMinor: 799, currency: 'USD',
    processedAt: '2026-01-05T00:00:00.000Z', scheduleAt: null, coversFrom: '2026-01-01T00:10:00.000Z', coversUntil: '2026-02-01T00:10:00.000Z', rcPosted: 0 };
  const result = deriveWebLedger(state.row, [...state.payments, refund], snapshot('CANCELLED', [auth], 'dead'), context('2026-01-05T00:01:00.000Z'));
  assert.equal(result.patch.state, 'expired');
  const payment = result.commands.find(command => command.kind === 'payment')!;
  assert.equal(payment.payload.payment!.amount_in_local_currency && (payment.payload.payment!.amount_in_local_currency as any).gross, -7.99);
  const revoke = result.commands.find(command => command.kind === 'update')!;
  assert.deepEqual([revoke.payload.purchase!.status, revoke.payload.purchase!.gives_access], ['expired', false]);
});

test('a requested refund changes nothing until the provider confirms it; an unknown refund fails after an hour', () => {
  const state = apply(baseRow(), [], deriveWebLedger(baseRow(), [], snapshot('ACTIVE', [auth]), context('2026-01-01T00:11:00.000Z')));
  const pending: LedgerPayment = { providerPaymentId: 'r-1', kind: 'refund', status: 'pending', amountMinor: 799, currency: 'USD',
    processedAt: '2026-01-05T00:00:00.000Z', scheduleAt: null, coversFrom: '2026-01-01T00:10:00.000Z', coversUntil: '2026-02-01T00:10:00.000Z', rcPosted: 0 };
  const waiting = deriveWebLedger(state.row, [...state.payments, pending],
    { ...snapshot('ACTIVE', [auth]), refunds: [{ providerPaymentId: 'r-1', status: 'pending' }] }, context('2026-01-05T00:01:00.000Z'));
  assert.equal(waiting.patch.state, 'active');
  assert.equal(waiting.commands.length, 0);
  assert.equal(waiting.notices.some(notice => notice.template === 'billing.refund'), false);
  assert.equal(waiting.patch.nextSyncAt, '2026-01-05T01:01:00.000Z', 'polls hourly while a refund is pending');

  const confirmed = deriveWebLedger(state.row, [...state.payments, pending],
    { ...snapshot('ACTIVE', [auth]), refunds: [{ providerPaymentId: 'r-1', status: 'success' }] }, context('2026-01-05T02:00:00.000Z'));
  assert.equal(confirmed.payments.find(payment => payment.kind === 'refund')?.status, 'success');
  assert.ok(confirmed.commands.some(command => command.kind === 'payment'));
  assert.ok(confirmed.notices.some(notice => notice.template === 'billing.refund'));

  const missing = { ...snapshot('ACTIVE', [auth]), refunds: [{ providerPaymentId: 'r-1', status: 'missing' as const }] };
  assert.equal(deriveWebLedger(state.row, [...state.payments, pending], missing, context('2026-01-05T00:30:00.000Z')).payments
    .some(payment => payment.kind === 'refund'), false, 'a young unknown refund may still be in flight');
  const failed = deriveWebLedger(state.row, [...state.payments, pending], missing, context('2026-01-05T01:30:00.000Z'));
  assert.equal(failed.payments.find(payment => payment.kind === 'refund')?.status, 'failed');
  assert.equal(failed.commands.length, 0);
});

test('replacing a failing card ends the grace subscription immediately and kills its mandate', () => {
  const state = apply(baseRow(), [], deriveWebLedger(baseRow(), [], snapshot('ACTIVE', [auth]), context('2026-01-01T00:11:00.000Z')));
  const graceRow = { ...state.row, state: 'grace' as const, rcStatus: 'in_grace_period', rcPeriodEndsAt: '2026-02-08T00:10:00.000Z' };
  const replaced = deriveWebLedger({ ...graceRow, cancelRequestedAt: '2026-02-03T00:00:00.000Z' }, state.payments,
    snapshot('ON_HOLD', [auth], 'on_hold'), context('2026-02-03T00:01:00.000Z'));
  assert.equal(replaced.patch.state, 'expired', 'no longer open, so a new checkout can start');
  assert.deepEqual(replaced.actions, [{ kind: 'cancel_mandate', reason: 'user_cancel' }]);
  assert.deepEqual([replaced.commands[0]!.priority, replaced.commands[0]!.payload.purchase!.gives_access], [1, false]);
  assert.ok(replaced.patch.nextSyncAt, 'keeps polling until the old mandate is confirmed dead');
});

test('a recorded cancellation keeps asking the provider until the mandate is dead', () => {
  const state = apply(baseRow(), [], deriveWebLedger(baseRow(), [], snapshot('ACTIVE', [auth]), context('2026-01-01T00:11:00.000Z')));
  const pending = deriveWebLedger({ ...state.row, cancelRequestedAt: '2026-01-02T00:00:00.000Z' }, state.payments,
    snapshot('ACTIVE', [auth]), context('2026-01-02T00:01:00.000Z'));
  assert.deepEqual(pending.actions, [{ kind: 'cancel_mandate', reason: 'user_cancel' }]);
  assert.equal(pending.commands[0]!.payload.purchase!.auto_renewal_status, 'will_not_renew');
  assert.deepEqual(pending.notices.map(notice => notice.template), ['billing.renewal_stopped']);
  const done = deriveWebLedger({ ...state.row, cancelRequestedAt: '2026-01-02T00:00:00.000Z' }, state.payments,
    snapshot('CANCELLED', [auth], 'dead'), context('2026-01-02T00:02:00.000Z'));
  assert.equal(done.actions.length, 0);
});

test('expired checkouts cancel their mandate before being abandoned; dead mandates never grant access', () => {
  const late = deriveWebLedger(baseRow(), [], snapshot('INITIALIZED', [], 'pending'), context('2026-01-01T03:00:00.000Z'));
  assert.equal(late.patch.state, 'checkout');
  assert.deepEqual(late.actions, [{ kind: 'cancel_mandate', reason: 'checkout_expired' }]);
  const confirmed = deriveWebLedger(baseRow(), [], snapshot('CANCELLED', [], 'dead'), context('2026-01-01T03:05:00.000Z'));
  assert.equal(confirmed.patch.state, 'abandoned');
  assert.equal(confirmed.patch.nextSyncAt, null);
  const dead = deriveWebLedger(baseRow(), [], snapshot('LINK_EXPIRED', [{ ...auth, status: 'failed' }], 'dead'), context('2026-01-01T00:30:00.000Z'));
  assert.equal(dead.patch.state, 'abandoned');
  assert.equal(dead.commands.length, 0);
});

test('cashfree payment normalisation and webhook signatures', () => {
  const payments = normalizePayments([
    { payment_type: 'AUTH', cf_payment_id: 11, payment_amount: 1999, payment_status: 'SUCCESS', payment_initiated_date: '2026-01-01T10:00:00+0530' },
    { payment_type: 'CHARGE', cf_payment_id: '12', payment_amount: 1999, payment_status: 'INITIALIZED', payment_schedule_date: '2027-01-01T12:00:00+05:30' },
    { payment_type: 'OTHER', cf_payment_id: '13' }
  ], 'INR');
  assert.equal(payments.length, 2);
  assert.deepEqual([payments[0]!.amountMinor, payments[0]!.processedAt, payments[0]!.currency], [199900, '2026-01-01T04:30:00.000Z', 'INR']);
  assert.equal(payments[1]!.status, 'pending');
  const body = '{"type":"SUBSCRIPTION_STATUS_CHANGED"}';
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = crypto.createHmac('sha256', 'secret').update(ts + body).digest('base64');
  assert.equal(verifyWebhook(body, ts, signature, 'secret'), true);
  assert.equal(verifyWebhook(body + ' ', ts, signature, 'secret'), false);
  assert.equal(verifyWebhook(body, String(Number(ts) - 600), signature, 'secret'), false);
});

test('only a closed dispute the merchant lost or accepted revokes', () => {
  const event = (type: string, status: string) => ({ type, data: { dispute: { dispute_id: 77, dispute_status: status, dispute_amount: 49.99 },
    order_details: { cf_payment_id: 885457437 } } });
  const lost = disputeOutcome(event('DISPUTE_CLOSED', 'CHARGEBACK_MERCHANT_LOST'));
  assert.deepEqual([lost.revoke, lost.disputeId, lost.paymentReference, lost.amountMinor], [true, '77', '885457437', 4999]);
  assert.equal(disputeOutcome(event('DISPUTE_CLOSED', 'CHARGEBACK_MERCHANT_ACCEPTED')).revoke, true);
  assert.equal(disputeOutcome(event('DISPUTE_CLOSED', 'CHARGEBACK_MERCHANT_WON')).revoke, false);
  assert.equal(disputeOutcome(event('DISPUTE_CREATED', 'CHARGEBACK_CREATED')).revoke, false, 'opening keeps access');
  assert.equal(normalizePayments([{ payment_type: 'AUTH', payment_id: 'p1', cf_payment_id: 9, payment_amount: 1, payment_status: 'SUCCESS' }], 'USD')[0]!.providerReference, '9');
});

test('billing config reads Worker env vars and secrets, not only process.env', async () => {
  const { getBillingConfig } = await import('../server/utils/billingConfig');
  const scope = globalThis as { __env__?: Record<string, unknown> };
  const previous = scope.__env__;
  scope.__env__ = { CASHFREE_CLIENT_ID: 'worker-id', CASHFREE_CLIENT_SECRET: 'worker-secret', REVENUECAT_EXTERNAL_SECRET_API_KEY: 'ext' };
  try {
    const config = getBillingConfig();
    assert.deepEqual([config.cashfree.clientId, config.cashfree.clientSecret, config.cashfree.webhookSecret, config.revenueCat.external.secretKey],
      ['worker-id', 'worker-secret', 'worker-secret', 'ext']);
  } finally {
    scope.__env__ = previous;
  }
});

async function setupDb() {
  const client = createClient({ url: ':memory:' });
  for (const table of Object.values(expectedSchema)) await client.execute(table.createSql);
  await client.execute('CREATE TABLE user_preferences (user_id TEXT PRIMARY KEY, prefs TEXT NOT NULL, updated_at TEXT NOT NULL)');
  for (const statement of expectedTriggersAndIndexes) await client.execute(statement);
  setDbClientForTesting(drizzle(client, { schema }) as any);
  const binding = {
    prepare(sql: string) { return { sql, args: [], bind: (...args: unknown[]) => ({ sql, args }) }; },
    async batch(statements: Array<{ sql: string; args: unknown[] }>) {
      const results = await client.batch(statements as any, 'write');
      return results.map(result => ({ success: true, results: result.rows }));
    }
  };
  setD1BatchExecutorForTesting(statements => runNativeD1Batch(binding, statements));
  const previousKey = process.env.REVENUECAT_EXTERNAL_SECRET_API_KEY;
  process.env.REVENUECAT_EXTERNAL_SECRET_API_KEY = 'test-external-key';
  return {
    client,
    close() {
      if (previousKey === undefined) delete process.env.REVENUECAT_EXTERNAL_SECRET_API_KEY;
      else process.env.REVENUECAT_EXTERNAL_SECRET_API_KEY = previousKey;
      setWebProviderGatewayForTesting(null);
      setRevenueCatExternalFetchForTesting(null);
      setDbClientForTesting(null);
      setD1BatchExecutorForTesting(null);
      client.close();
    }
  };
}

const checkout = (id: string, userId = 'user-1') => ({
  id, userId, environment: 'test', provider: 'cashfree', appUserId: `app-${userId}`, cadence: 'monthly' as const, currency: 'USD',
  amountMinor: 799, catalogVersion: 1, checkoutExpiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
  billingCountry: 'US', billingState: null, ipCountry: 'US', customerEmail: 'a@example.com'
});

test('one open web subscription per account; sync commits once and posts RevenueCat commands in order', async () => {
  const db = await setupDb();
  try {
    await createCheckoutRow(checkout('sub-a'));
    await assert.rejects(createCheckoutRow(checkout('sub-b')), OpenWebSubscriptionExists);

    const now = Date.now();
    const authPaid: ProviderPayment = { ...auth, processedAt: new Date(now - 60_000).toISOString() };
    setWebProviderGatewayForTesting({
      fetchSnapshot: async () => ({ ...snapshot('ACTIVE', [authPaid]), firstChargeAt: new Date(now + 30 * 86_400_000).toISOString() }),
      cancel: async () => undefined,
      charge: async () => undefined
    });
    const posted: any[] = [];
    let fail = true;
    setRevenueCatExternalFetchForTesting(async (_url, init) => {
      if (fail) { fail = false; return new Response('{}', { status: 503 }); }
      posted.push(JSON.parse(String(init!.body)));
      return new Response('{}', { status: 200 });
    });

    assert.equal(await syncWebSubscription('sub-a'), 'synced');
    let row = await getWebSubscription('sub-a');
    assert.equal(row!.state, 'active');
    assert.equal(row!.revision, 1);
    assert.equal((await listWebPayments('sub-a')).length, 1);
    const outbox = await db.client.execute('SELECT status, attempts FROM billing_rc_outbox');
    assert.deepEqual(outbox.rows.map(item => item.status), ['failed'], 'a RevenueCat outage keeps the command');

    await db.client.execute(`UPDATE billing_rc_outbox SET next_attempt_at='${new Date(0).toISOString()}'`);
    await processRcOutbox();
    assert.equal(posted.length, 1);
    assert.equal(posted[0].purchase.source_subscription_identifier, 'sub-a');
    const emails = await db.client.execute('SELECT template, to_email FROM email_outbox');
    assert.deepEqual(emails.rows.map(item => [item.template, item.to_email]), [['billing.receipt', 'a@example.com']]);

    assert.equal(await syncWebSubscription('sub-a'), 'synced');
    row = await getWebSubscription('sub-a');
    assert.equal(row!.revision, 2);
    assert.equal((await db.client.execute('SELECT count(*) AS n FROM billing_rc_outbox')).rows[0]!.n, 1, 'no duplicate commands');
  } finally {
    db.close();
  }
});

test('a stale sync worker cannot commit payments or commands after another worker won', async () => {
  const db = await setupDb();
  try {
    await createCheckoutRow(checkout('sub-fence'));
    const stale = await claimWebSync('sub-fence', -1); // lease already expired
    const fresh = await claimWebSync('sub-fence');
    assert.ok(stale && fresh);
    const result = (row: typeof stale) => deriveWebLedger({
      ...baseRow({ id: row!.id, appUserId: row!.appUserId, checkoutExpiresAt: row!.checkoutExpiresAt })
    }, [], snapshot('ACTIVE', [{ ...auth, processedAt: new Date(Date.now() - 60_000).toISOString() }]),
    { now: new Date(), amountMinor: 799, environment: 'sandbox', productId: 'pro_monthly' });
    assert.equal(await commitWebSync(fresh!, fresh!.syncLeaseToken!, result(fresh)), true);
    assert.equal(await commitWebSync(stale!, stale!.syncLeaseToken!, result(stale)), false);
    assert.equal((await db.client.execute('SELECT count(*) AS n FROM billing_web_payments')).rows[0]!.n, 1);
    assert.equal((await db.client.execute('SELECT count(*) AS n FROM billing_rc_outbox')).rows[0]!.n, 1);
    assert.equal((await getWebSubscription('sub-fence'))!.revision, 1);
  } finally {
    db.close();
  }
});

test('deferred RevenueCat cleanup waits for the subscription to end and RevenueCat to have every update', async () => {
  const db = await setupDb();
  try {
    await createCheckoutRow(checkout('sub-del'));
    await db.client.execute(`UPDATE billing_web_subscriptions SET state='active', rc_customer_cleanup=1, user_id='deleted:app-user-1' WHERE id='sub-del'`);
    assert.deepEqual(await listWebCustomerCleanups('test'), [], 'still open');
    await db.client.execute(`UPDATE billing_web_subscriptions SET state='expired', mandate_status='ACTIVE' WHERE id='sub-del'`);
    assert.deepEqual(await listWebCustomerCleanups('test'), [], 'mandate not yet confirmed dead');
    await db.client.execute(`UPDATE billing_web_subscriptions SET mandate_status='CANCELLED' WHERE id='sub-del'`);
    await db.client.execute(`INSERT INTO billing_rc_outbox (id,subscription_id,environment,sequence,priority,kind,payload_json,status,attempts,created_at,updated_at)
      VALUES ('o1','sub-del','test',1,1,'update','{}','pending',0,'2026-01-01','2026-01-01')`);
    assert.deepEqual(await listWebCustomerCleanups('test'), [], 'expiry not yet posted');
    await db.client.execute(`UPDATE billing_rc_outbox SET status='sent'`);
    assert.deepEqual(await listWebCustomerCleanups('test'), ['app-user-1']);
  } finally {
    db.close();
  }
});

test('migrations create the same web billing contract as the reset schema', async () => {
  const client = createClient({ url: ':memory:' });
  try {
    const migrations = resolve(process.cwd(), 'server/db/migrations');
    for (const file of readdirSync(migrations).filter(file => file.endsWith('.sql')).sort()) {
      await client.executeMultiple(readFileSync(resolve(migrations, file), 'utf8'));
    }
    for (const table of ['billing_web_subscriptions', 'billing_web_payments', 'billing_rc_outbox'] as const) {
      const columns = await client.execute(`PRAGMA table_info(${table})`);
      assert.deepEqual(columns.rows.map(row => row.name).sort(), [...expectedSchema[table].columns].sort(), table);
    }
  } finally {
    client.close();
  }
});

// ---------------------------------------------------------------------------------------------
// Razorpay (T0053): provider-billed ledger, adapter normalisation, signatures and sync.
// ---------------------------------------------------------------------------------------------

const rzContext = (now: string) => ({ ...context(now), billing: 'provider' as const, provider: 'razorpay' });
// Razorpay cycles end at IST midnight (18:30 UTC), not paid_at + 1 month.
const rzFirst: ProviderPayment = { providerPaymentId: 'pay_first', kind: 'auth', status: 'success', amountMinor: 799, currency: 'USD',
  processedAt: '2026-01-01T13:56:00.000Z', scheduleAt: '2026-01-01T13:55:00.000Z',
  coversFrom: '2026-01-01T13:55:00.000Z', coversUntil: '2026-01-31T18:30:00.000Z' };
const rzRenewal: ProviderPayment = { providerPaymentId: 'pay_second', kind: 'charge', status: 'success', amountMinor: 799, currency: 'USD',
  processedAt: '2026-01-31T19:02:00.000Z', scheduleAt: '2026-01-31T18:30:00.000Z',
  coversFrom: '2026-01-31T18:30:00.000Z', coversUntil: '2026-02-28T18:30:00.000Z' };
const rzSnapshot = (status: string, payments: ProviderPayment[], renewalFailing = false): ProviderSnapshot => ({
  ref: 'sub_X', status, mandate: mandateFromRazorpayStatus(status), firstChargeAt: null, instrumentCountry: null, payments, renewalFailing
});

test('razorpay: the invoice interval is the paid period, renewals extend it, and replays add nothing', () => {
  const first = deriveWebLedger(baseRow(), [], rzSnapshot('active', [rzFirst]), rzContext('2026-01-01T14:00:00.000Z'));
  assert.equal(first.patch.state, 'active');
  assert.equal(first.patch.paidThroughAt, '2026-01-31T18:30:00.000Z', 'Razorpay billing_end, not paid_at + 1 month');
  assert.equal(first.commands[0]!.payload.purchase!.current_period_starts_at, '2026-01-01T13:55:00.000Z');
  assert.equal(first.actions.length, 0);
  let state = apply(baseRow(), [], first);

  const renewed = deriveWebLedger(state.row, state.payments, rzSnapshot('active', [rzFirst, rzRenewal]), rzContext('2026-01-31T19:05:00.000Z'));
  assert.equal(renewed.patch.paidThroughAt, '2026-02-28T18:30:00.000Z');
  assert.equal(renewed.commands.filter(command => command.kind === 'period').length, 1);
  assert.deepEqual(renewed.notices, [], 'monthly renewals stay silent');
  state = apply(state.row, state.payments, renewed);

  const replay = deriveWebLedger(state.row, state.payments, rzSnapshot('active', [rzFirst, rzRenewal]), rzContext('2026-01-31T19:10:00.000Z'));
  assert.equal(replay.commands.length, 0);
  assert.equal(replay.payments.length, 0);
});

test('razorpay: grace at paid-through is silent until Razorpay reports a failure; we never raise charges', () => {
  const state = apply(baseRow(), [], deriveWebLedger(baseRow(), [], rzSnapshot('active', [rzFirst]), rzContext('2026-01-01T14:00:00.000Z')));
  const processing = deriveWebLedger(state.row, state.payments, rzSnapshot('active', [rzFirst]), rzContext('2026-01-31T18:45:00.000Z'));
  assert.equal(processing.patch.state, 'grace', 'access continues while Razorpay charges');
  assert.equal(processing.commands.at(-1)!.payload.purchase!.status, 'in_grace_period');
  assert.deepEqual(processing.notices, []);
  assert.deepEqual(processing.actions, []);
  const graced = apply(state.row, state.payments, processing);

  const failing = deriveWebLedger(graced.row, graced.payments, rzSnapshot('pending', [rzFirst], true), rzContext('2026-02-01T10:00:00.000Z'));
  assert.deepEqual(failing.notices.map(notice => notice.template), ['billing.payment_failed']);
  assert.equal(failing.notices[0]!.key, 'web:sub-1:failed:sub-1-20260131', 'one email per renewal period (outbox key)');
  assert.deepEqual(failing.actions, []);

  const halted = deriveWebLedger(graced.row, graced.payments, rzSnapshot('halted', [rzFirst], true), rzContext('2026-02-05T10:00:00.000Z'));
  assert.equal(halted.patch.state, 'grace', 'the promised 7-day grace holds after halted');
  const lapsed = deriveWebLedger(graced.row, graced.payments, rzSnapshot('halted', [rzFirst], true), rzContext('2026-02-08T10:00:00.000Z'));
  assert.equal(lapsed.patch.state, 'on_hold');
  const expired = deriveWebLedger(graced.row, graced.payments, rzSnapshot('halted', [rzFirst], true), rzContext('2026-03-03T10:00:00.000Z'));
  assert.equal(expired.patch.state, 'expired');
  assert.deepEqual(expired.actions, [{ kind: 'cancel_mandate', reason: 'renewal_abandoned' }]);
});

test('razorpay: access never spans an unpaid gap, and a re-classified payment is not posted twice', () => {
  // Halted for February (never collected); March paid after a card update.
  const march: ProviderPayment = { ...rzRenewal, providerPaymentId: 'pay_march', processedAt: '2026-02-28T19:00:00.000Z',
    scheduleAt: '2026-02-28T18:30:00.000Z', coversFrom: '2026-02-28T18:30:00.000Z', coversUntil: '2026-03-31T18:30:00.000Z' };
  const inGap = deriveWebLedger(baseRow(), [], rzSnapshot('active', [rzFirst, march]), rzContext('2026-02-10T00:00:00.000Z'));
  assert.equal(inGap.patch.paidThroughAt, '2026-01-31T18:30:00.000Z', 'the block before the gap, not March');
  assert.equal(inGap.patch.state, 'on_hold');
  for (const command of inGap.commands.filter(item => item.payload.purchase)) {
    const { current_period_starts_at: start, current_period_ends_at: end } = command.payload.purchase!;
    assert.ok(Date.parse(end) > Date.parse(start), `${command.kind} keeps its end (${end}) after its start (${start})`);
  }
  assert.equal(inGap.commands.at(-1)!.payload.purchase!.current_period_ends_at, '2026-03-31T18:30:00.000Z', 'the end of the period RevenueCat holds');
  const inMarch = deriveWebLedger(baseRow(), [], rzSnapshot('active', [rzFirst, march]), rzContext('2026-03-02T00:00:00.000Z'));
  assert.equal(inMarch.patch.state, 'active');
  assert.equal(inMarch.patch.paidThroughAt, '2026-03-31T18:30:00.000Z');

  const state = apply(baseRow(), [], deriveWebLedger(baseRow(), [], rzSnapshot('active', [rzFirst]), rzContext('2026-01-01T14:00:00.000Z')));
  const reclassified = deriveWebLedger(state.row, state.payments, rzSnapshot('active', [{ ...rzFirst, kind: 'charge' }]), rzContext('2026-01-02T00:00:00.000Z'));
  assert.equal(reclassified.payments.length, 0);
  assert.equal(reclassified.commands.length, 0);
});

test('an abandoned row is final: a mandate still alive on it is cancelled, never reopened as a checkout', () => {
  const legacy = baseRow({ state: 'abandoned', mandateStatus: 'created' });
  const result = deriveWebLedger(legacy, [], rzSnapshot('authenticated', []), rzContext('2026-01-02T00:00:00.000Z'));
  assert.equal(result.patch.state, 'abandoned');
  assert.deepEqual(result.actions, [{ kind: 'cancel_mandate', reason: 'checkout_expired' }]);
});

test('razorpay: stored raw statuses re-map without a snapshot (pending renewal keeps the mandate alive)', () => {
  const state = apply(baseRow(), [], deriveWebLedger(baseRow(), [], rzSnapshot('active', [rzFirst]), rzContext('2026-01-01T14:00:00.000Z')));
  const row = { ...state.row, mandateStatus: 'pending' };
  const offline = deriveWebLedger(row, state.payments, null, rzContext('2026-01-31T20:00:00.000Z'));
  assert.equal(offline.patch.state, 'grace');
  assert.equal(offline.patch.autoRenew, 1);
  assert.deepEqual(['active', 'pending', 'halted', 'created', 'authenticated', 'cancelled', 'completed', 'expired'].map(mandateFromRazorpayStatus),
    ['active', 'active', 'on_hold', 'pending', 'pending', 'dead', 'dead', 'dead']);
});

test('razorpay: invoices normalise to payments with stable kinds; inconsistent invoices grant nothing', () => {
  const invoices = [
    { id: 'inv_2', status: 'paid', payment_id: 'pay_2', amount: 799, amount_paid: 799, currency: 'USD', billing_start: 1800000000, billing_end: 1802592000, paid_at: 1800000100 },
    { id: 'inv_1', status: 'paid', payment_id: 'pay_1', amount: 799, amount_paid: 799, currency: 'USD', billing_start: 1797400000, billing_end: 1800000000, paid_at: 1797400050 },
    { id: 'inv_3', status: 'issued', payment_id: null, amount: 799, amount_paid: 0, currency: 'USD', billing_start: 1802592000, billing_end: 1805184000 },
    { id: 'inv_4', status: 'paid', payment_id: 'pay_4', amount: 500, amount_paid: 500, currency: 'USD', billing_start: 1802592000, billing_end: 1805184000, paid_at: 1802592100 }
  ];
  const payments = normalizeInvoices(invoices, 1797400000, { currency: 'USD', amountMinor: 799 });
  assert.deepEqual(payments.map(item => [item.providerPaymentId, item.kind, Boolean(item.coversFrom)]),
    [['pay_1', 'auth', true], ['pay_2', 'charge', true], ['pay_4', 'charge', false]]);
  assert.equal(payments[0]!.coversUntil, new Date(1800000000 * 1000).toISOString());
  assert.equal(payments[0]!.providerReference, 'inv_1');
  assert.equal(planMatches({ id: 'plan_1', currency: 'INR', amountMinor: 29900, period: 'monthly', interval: 1 }, 'INR', 'monthly', 29900), true);
  assert.equal(planMatches({ id: 'plan_1', currency: 'INR', amountMinor: 29900, period: 'monthly', interval: 3 }, 'INR', 'monthly', 29900), false);
  assert.equal(planMatches({ id: 'plan_1', currency: 'INR', amountMinor: 199900, period: 'yearly', interval: 1 }, 'INR', 'annual', 199900), true);
});

test('razorpay: webhook and checkout signatures, webhook routing refs and checkout contacts', () => {
  const body = JSON.stringify({ event: 'subscription.charged', payload: { subscription: { entity: { id: 'sub_A', notes: { amd_id: 'amd_1' } } } } });
  const signature = crypto.createHmac('sha256', 'whsec').update(body).digest('hex');
  assert.equal(verifyRazorpayWebhook(body, signature, 'whsec'), true);
  assert.equal(verifyRazorpayWebhook(body + ' ', signature, 'whsec'), false);
  assert.equal(verifyRazorpayWebhook(body, signature, ''), false);
  assert.equal(verifyRazorpayWebhook(body, 'not-hex', 'whsec'), false);
  const checkoutSig = crypto.createHmac('sha256', 'key_secret').update('pay_1|sub_A').digest('hex');
  assert.equal(verifyCheckoutSignature('pay_1', 'sub_A', checkoutSig, 'key_secret'), true);
  assert.equal(verifyCheckoutSignature('pay_1', 'sub_B', checkoutSig, 'key_secret'), false, 'bound to the stored subscription');
  assert.deepEqual(webhookRefs(JSON.parse(body)), { event: 'subscription.charged', subscriptionRef: 'sub_A', amdId: 'amd_1', paymentId: null, dispute: null });
  const dispute = webhookRefs({ event: 'payment.dispute.lost', payload: { dispute: { entity: { id: 'disp_1', payment_id: 'pay_9', amount: 799, status: 'lost' } } } });
  assert.deepEqual([dispute.paymentId, dispute.dispute], ['pay_9', { id: 'disp_1', amountMinor: 799, status: 'lost' }]);

  assert.equal(razorpayContact('INR', '98765 43210'), '+919876543210');
  assert.equal(razorpayContact('INR', '+44 7700 900123'), null, 'INR needs an Indian mobile');
  assert.equal(razorpayContact('USD', '+1 (415) 555-0100'), '+14155550100');
  assert.equal(razorpayContact('USD', '4155550100'), null, 'international numbers need a country code');
});

test('razorpay sync: an unbound attempt is recovered by notes.amd_id, then synced to active once', async () => {
  const db = await setupDb();
  const env = { RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: 'secret', RAZORPAY_PLAN_USD_MONTHLY: 'plan_usd_m' } as Record<string, string>;
  const previous = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  try {
    await createCheckoutRow({ ...checkout('amd_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), provider: 'razorpay' });
    const startAt = Math.floor(Date.now() / 1000) - 120;
    const calls: string[] = [];
    setRazorpayFetchForTesting(async (url) => {
      const path = String(url).replace('https://api.razorpay.com/v1', '');
      calls.push(path.split('?')[0]!);
      const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200 });
      if (path.startsWith('/subscriptions?')) {
        return json({ items: [{ id: 'sub_other', notes: { amd_id: 'amd_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' } }, { id: 'sub_mine', notes: { amd_id: 'amd_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' } }] });
      }
      if (path === '/subscriptions/sub_mine') return json({ id: 'sub_mine', status: 'active', start_at: startAt, paid_count: 1 });
      if (path.startsWith('/invoices?')) {
        return json({ items: [{ id: 'inv_1', status: 'paid', payment_id: 'pay_1', amount: 799, amount_paid: 799, currency: 'USD',
          billing_start: startAt, billing_end: startAt + 30 * 86400, paid_at: startAt + 30 }] });
      }
      if (path === '/payments/pay_1') return json({ id: 'pay_1', international: true });
      return new Response(JSON.stringify({ error: { code: 'BAD_REQUEST_ERROR', description: 'not stubbed' } }), { status: 400 });
    });
    setRevenueCatExternalFetchForTesting(async () => new Response('{}', { status: 200 }));

    assert.equal(await syncWebSubscription('amd_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), 'synced');
    const row = await getWebSubscription('amd_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    assert.equal(row!.providerRef, 'sub_mine', 'bound to the only subscription naming this attempt');
    assert.equal(row!.state, 'active');
    assert.equal(row!.mandateStatus, 'active');
    assert.equal(row!.instrumentCountry, 'INTL');
    assert.equal(row!.paidThroughAt, new Date((startAt + 30 * 86400) * 1000).toISOString());
    const payments = await listWebPayments(row!.id);
    assert.deepEqual(payments.map(item => [item.providerPaymentId, item.kind, item.provider]), [['pay_1', 'auth', 'razorpay']]);
    assert.ok(calls.includes('/payments/pay_1'), 'instrument read once while unknown');

    calls.length = 0;
    assert.equal(await syncWebSubscription(row!.id), 'synced');
    assert.ok(!calls.includes('/subscriptions'), 'a bound row is not looked up again');
    assert.ok(!calls.includes('/payments/pay_1'), 'the instrument is not re-read once known');
    assert.equal((await db.client.execute('SELECT count(*) AS n FROM billing_rc_outbox')).rows[0]!.n, 1, 'no duplicate commands');
  } finally {
    setRazorpayFetchForTesting(null);
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) Reflect.deleteProperty(process.env, key);
      else process.env[key] = value;
    }
    db.close();
  }
});

test('razorpay: renewing access is bridged across the cycle boundary; a cancelled one is not', () => {
  const lastPeriod = (result: ReturnType<typeof deriveWebLedger>) => result.commands.at(-1)!.payload.purchase!;
  let state = apply(baseRow(), [], deriveWebLedger(baseRow(), [], rzSnapshot('active', [rzFirst]), rzContext('2026-01-01T14:00:00.000Z')));
  const before = deriveWebLedger(state.row, state.payments, rzSnapshot('active', [rzFirst]), rzContext('2026-01-31T15:00:00.000Z'));
  assert.deepEqual(before.commands, [], 'no edit before the bridge window');
  assert.equal(before.patch.nextSyncAt, '2026-01-31T17:30:00.000Z', 'wakes an hour before paid-through');

  const bridged = deriveWebLedger(state.row, state.payments, rzSnapshot('active', [rzFirst]), rzContext('2026-01-31T17:45:00.000Z'));
  assert.equal(bridged.patch.state, 'active');
  assert.equal(lastPeriod(bridged).current_period_ends_at, '2026-02-01T18:30:00.000Z', 'RevenueCat access outlives the boundary');
  assert.equal(lastPeriod(bridged).current_period_starts_at, '2026-01-01T13:55:00.000Z', 'same period, end moved');
  assert.equal(bridged.patch.nextSyncAt, '2026-01-31T18:31:00.000Z', 'settles right after paid-through');
  state = apply(state.row, state.payments, bridged);

  const cancelled = deriveWebLedger({ ...state.row, cancelRequestedAt: '2026-01-31T17:50:00.000Z' }, state.payments, rzSnapshot('active', [rzFirst]), rzContext('2026-01-31T17:55:00.000Z'));
  assert.equal(lastPeriod(cancelled).current_period_ends_at, '2026-01-31T18:30:00.000Z', 'a cancelled subscription keeps only what was paid');
  assert.equal(lastPeriod(cancelled).auto_renewal_status, 'will_not_renew');

  const late = deriveWebLedger(state.row, state.payments, rzSnapshot('active', [rzFirst]), rzContext('2026-01-31T18:31:00.000Z'));
  assert.equal(late.patch.state, 'grace');
  assert.equal(lastPeriod(late).status, 'in_grace_period');
  const renewed = deriveWebLedger(state.row, state.payments, rzSnapshot('active', [rzFirst, rzRenewal]), rzContext('2026-01-31T19:05:00.000Z'));
  assert.equal(renewed.patch.paidThroughAt, '2026-02-28T18:30:00.000Z');
  assert.equal(lastPeriod(renewed).current_period_ends_at, '2026-02-28T18:30:00.000Z', 'the paid period replaces the bridge');
});

test('razorpay adapter: a refused cancel counts only once Razorpay shows it ended; payments and refunds route to their subscription', async () => {
  const config = { keyId: 'rzp_test_x', keySecret: 'secret', webhookSecret: '', mode: 'test',
    plans: { USD: { monthly: '', annual: '' }, INR: { monthly: '', annual: '' } } } as Parameters<typeof cancelSubscription>[0];
  let status = 'active';
  const json = (value: unknown, code = 200) => new Response(JSON.stringify(value), { status: code });
  setRazorpayFetchForTesting(async (url) => {
    const path = String(url).replace('https://api.razorpay.com/v1', '');
    if (path === '/subscriptions/sub_1/cancel') return json({ error: { code: 'BAD_REQUEST_ERROR', description: 'Subscription is not cancellable' } }, 400);
    if (path === '/subscriptions/sub_1') return json({ id: 'sub_1', status, notes: { amd_id: 'amd_1' } });
    if (path === '/payments/pay_lost_invoice') return json({ id: 'pay_lost_invoice', invoice_id: 'inv_gone' });
    if (path === '/invoices/inv_gone') return json({ error: { code: 'BAD_REQUEST_ERROR', description: 'The id provided does not exist' } }, 400);
    if (path === '/payments/pay_sub') return json({ id: 'pay_sub', invoice_id: 'inv_1' });
    if (path === '/invoices/inv_1') return json({ id: 'inv_1', subscription_id: 'sub_1' });
    if (path === '/payments/pay_oneoff') return json({ id: 'pay_oneoff', invoice_id: null });
    return json({ error: { code: 'BAD_REQUEST_ERROR', description: 'The id provided does not exist' } }, 400);
  });
  try {
    await assert.rejects(cancelSubscription(config, 'sub_1'), (error: { code?: string }) => error.code === 'razorpay_cancel_unconfirmed',
      'a still-active subscription is never treated as cancelled');
    status = 'cancelled';
    await cancelSubscription(config, 'sub_1');
    assert.deepEqual(await fetchPaymentSubscription(config, 'pay_sub'), { ref: 'sub_1', amdId: 'amd_1' }, 'names the attempt even before it is bound');
    assert.equal(await fetchPaymentSubscription(config, 'pay_oneoff'), null, 'not a subscription payment');
    assert.equal(await fetchPaymentSubscription(config, 'pay_unknown'), null, 'unknown to these keys');
    await assert.rejects(fetchPaymentSubscription(config, 'pay_lost_invoice'), 'a known payment whose invoice cannot be read is unresolved, not unrelated');
  } finally {
    setRazorpayFetchForTesting(null);
  }
  const refund = webhookRefs({ event: 'refund.processed', payload: { refund: { entity: { id: 'rfnd_1', payment_id: 'pay_sub' } } } });
  assert.deepEqual([refund.event, refund.subscriptionRef, refund.paymentId], ['refund.processed', null, 'pay_sub']);
});

test('a new mandate waits until every closed subscription is confirmed ended at the provider', async () => {
  const db = await setupDb();
  try {
    await createCheckoutRow(checkout('sub-linger'));
    const paidAt = new Date(Date.now() - 40 * 86_400_000).toISOString();
    await db.client.execute({ sql: `UPDATE billing_web_subscriptions SET state='expired', provider_ref='cf-linger', mandate_status='ACTIVE',
      cancel_requested_at=?, auto_renew=0 WHERE id='sub-linger'`, args: [paidAt] });
    let providerStatus = 'ACTIVE';
    let cancels = 0;
    setWebProviderGatewayForTesting({
      fetchSnapshot: async () => snapshot(providerStatus, [{ ...auth, processedAt: paidAt }], providerStatus === 'ACTIVE' ? 'active' : 'dead'),
      cancel: async () => { cancels++; },
      charge: async () => undefined,
      retryCharge: async () => undefined
    });
    setRevenueCatExternalFetchForTesting(async () => new Response('{}', { status: 200 }));
    assert.equal(await closedMandatesSettled('user-1', 'test'), false, 'locally expired but still renewable at the provider');
    assert.ok(cancels >= 1, 'the provider is asked again to cancel');
    providerStatus = 'CANCELLED';
    assert.equal(await closedMandatesSettled('user-1', 'test'), true);

    // An older release abandoned checkouts on their TTL alone; such a row can still be paid.
    await createCheckoutRow(checkout('sub-legacy'));
    await db.client.execute(`UPDATE billing_web_subscriptions SET state='abandoned', provider_ref='cf-legacy', mandate_status='ACTIVE' WHERE id='sub-legacy'`);
    providerStatus = 'ACTIVE';
    setWebProviderGatewayForTesting({
      fetchSnapshot: async (id) => snapshot(id === 'sub-legacy' ? providerStatus : 'CANCELLED',
        id === 'sub-legacy' ? [] : [{ ...auth, processedAt: paidAt }], id === 'sub-legacy' && providerStatus === 'ACTIVE' ? 'active' : 'dead'),
      cancel: async () => { cancels++; },
      charge: async () => undefined,
      retryCharge: async () => undefined
    });
    assert.equal(await closedMandatesSettled('user-1', 'test'), false, 'a legacy abandoned row with a live mandate blocks a new one');
    assert.equal((await getWebSubscription('sub-legacy'))!.state, 'abandoned', 'and is not reopened');
    providerStatus = 'CANCELLED';
    assert.equal(await closedMandatesSettled('user-1', 'test'), true);

    // A replacement's cancellation intent is pinned to the row that was verified.
    await createCheckoutRow(checkout('sub-new'));
    await db.client.execute(`UPDATE billing_web_subscriptions SET state='active' WHERE id='sub-new'`);
    const { requestWebCancel } = await import('../server/db/repositories/webBilling');
    assert.equal(await requestWebCancel('user-1', 'test', 'sub-linger'), null, 'a slow replacement never cancels the newer subscription');
    assert.equal((await getWebSubscription('sub-new'))!.cancelRequestedAt, null);
    assert.equal(await requestWebCancel('user-1', 'test', 'sub-new'), 'sub-new');
  } finally {
    setWebProviderGatewayForTesting(null);
    db.close();
  }
});

test('a wake-up recorded while a sync is running survives that sync\'s commit', async () => {
  const db = await setupDb();
  try {
    await createCheckoutRow(checkout('sub-wake'));
    const now = Date.now();
    const { requestWebSync } = await import('../server/db/repositories/webBilling');
    setWebProviderGatewayForTesting({
      fetchSnapshot: async () => {
        await requestWebSync('sub-wake'); // a webhook lands mid-sync
        return { ...snapshot('ACTIVE', [{ ...auth, processedAt: new Date(now - 60_000).toISOString() }]) };
      },
      cancel: async () => undefined,
      charge: async () => undefined,
      retryCharge: async () => undefined
    });
    setRevenueCatExternalFetchForTesting(async () => new Response('{}', { status: 200 }));
    assert.equal(await syncWebSubscription('sub-wake'), 'synced');
    const row = await getWebSubscription('sub-wake');
    assert.ok(Date.parse(row!.nextSyncAt!) <= Date.now(), 'still due now, not pushed to the derived poll time');
  } finally {
    db.close();
  }
});

// T0052 Phase 1: PayGlocal webhook observer.
const CANARY = 'canary7Q9zX';
const rsaKey = () => crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicPem = (pair: crypto.KeyPairKeyObjectResult) => pair.publicKey.export({ type: 'spki', format: 'pem' }).toString();
const b64url = (value: string | Buffer) => Buffer.from(value).toString('base64url');
function signJws(pair: crypto.KeyPairKeyObjectResult, payload: string, header: Record<string, unknown> = { alg: 'RS256', kid: CANARY }) {
  const input = `${b64url(JSON.stringify(header))}.${b64url(payload)}`;
  return `${input}.${b64url(crypto.sign('sha256', Buffer.from(input), pair.privateKey))}`;
}

function payglocalEvent(body: string | Uint8Array, headers: Record<string, string> = {}) {
  const request = new EventEmitter() as any;
  Object.assign(request, { method: 'POST', url: '/api/billing/webhooks/payglocal', headers });
  const event = createH3Event(request, new EventEmitter() as any);
  (event as any)._requestBody = typeof body === 'string' ? new TextEncoder().encode(body) : body;
  return event;
}

async function observe(event: ReturnType<typeof payglocalEvent>, concurrent: Array<ReturnType<typeof payglocalEvent>> = []) {
  const logs: unknown[][] = [];
  const original = { info: console.info, warn: console.warn };
  console.info = (...args: unknown[]) => { logs.push(args); };
  console.warn = (...args: unknown[]) => { logs.push(args); };
  try {
    const [result] = await Promise.all([event, ...concurrent].map(item => payglocalWebhook(item).then(value => ({ value }), error => ({ error }))));
    return { ...result, logs } as { value?: unknown; error?: any; logs: unknown[][] };
  } finally {
    Object.assign(console, original);
  }
}

async function withPayglocalEnv(env: Record<string, string | undefined>, run: () => Promise<void>) {
  const names = ['NUXT_PAYGLOCAL_WEBHOOK_OBSERVE', 'NUXT_PAYGLOCAL_PUBLIC_KEY_COMMON', 'NUXT_PAYGLOCAL_PUBLIC_KEY_WEBHOOK'];
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));
  const subtle = globalThis.crypto.subtle as any;
  const importKey = subtle.importKey;
  let imports = 0;
  subtle.importKey = function (...args: unknown[]) { imports++; return importKey.apply(this, args); };
  resetPayglocalProbeForTesting();
  for (const name of names) { if (env[name] === undefined) Reflect.deleteProperty(process.env, name); else process.env[name] = env[name]; }
  try {
    (globalThis as any).payglocalImports = () => imports;
    await run();
  } finally {
    delete subtle.importKey;
    for (const name of names) { if (previous[name] === undefined) Reflect.deleteProperty(process.env, name); else process.env[name] = previous[name]; }
  }
}
const importCount = () => (globalThis as any).payglocalImports() as number;

const probeLine = (facts: Record<string, unknown>) => [['[billing] payglocal_webhook_probe', {
  size: 0, kind: 'unparseable', contentType: 'none', glHeader: false, tokenHeader: false, tokenField: false,
  gid: false, gidHash: null, status: null, tokens: [], extraTokens: false, ...facts
}]];

test('payglocal observer: flag off is a 404 before the body, keys or logs', async () => {
  for (const flag of [undefined, 'false', '1']) {
    await withPayglocalEnv({ NUXT_PAYGLOCAL_WEBHOOK_OBSERVE: flag, NUXT_PAYGLOCAL_PUBLIC_KEY_COMMON: publicPem(rsaKey()) }, async () => {
      const event = payglocalEvent('{}');
      let bodyReads = 0;
      Object.defineProperty(event, '_requestBody', { get() { bodyReads++; return new Uint8Array(); } });
      const { error, logs } = await observe(event);
      assert.equal(error?.statusCode, 404);
      assert.deepEqual([bodyReads, importCount(), logs.length], [0, 0, 0]);
    });
  }
});

test('payglocal observer: body cap, invalid length and malformed bodies', async () => {
  await withPayglocalEnv({ NUXT_PAYGLOCAL_WEBHOOK_OBSERVE: 'true' }, async () => {
    const atCap = await observe(payglocalEvent('a'.repeat(128 * 1024)));
    assert.deepEqual(atCap.value, { received: true });
    assert.deepEqual(atCap.logs, probeLine({ size: 128 * 1024 }));
    const overCap = await observe(payglocalEvent('a'.repeat(128 * 1024 + 1)));
    assert.equal(overCap.error?.statusCode, 413);
    assert.deepEqual(overCap.logs, [['[billing] payglocal_webhook_rejected', { reason: 'too_large' }]]);
    const declared = await observe(payglocalEvent('', { 'content-length': String(128 * 1024 + 1) }));
    assert.equal(declared.error?.statusCode, 413);
    const invalid = await observe(payglocalEvent('{}', { 'content-length': 'nope' }));
    assert.equal(invalid.error?.statusCode, 400);
    const garbage = await observe(payglocalEvent(new Uint8Array([0xff, 0xfe, 0x00, 0x7b]), { 'content-type': `${CANARY}/x` }));
    assert.deepEqual(garbage.value, { received: true });
    assert.deepEqual(garbage.logs, probeLine({ size: 4, contentType: 'other' }));
    const brokenJson = await observe(payglocalEvent(`{"gid":"${CANARY}"`, { 'content-type': 'application/json; charset=utf-8' }));
    assert.deepEqual(brokenJson.logs, probeLine({ size: `{"gid":"${CANARY}"`.length, contentType: 'application/json' }));
  });
});

test('payglocal observer: JSON and form facts are fixed and carry no request text', async () => {
  await withPayglocalEnv({ NUXT_PAYGLOCAL_WEBHOOK_OBSERVE: 'true' }, async () => {
    const gid = 'gl_o-962a1d4c4e9b0a2b0eKX0w1R2';
    const gidHash = crypto.createHash('sha256').update(gid).digest('hex').slice(0, 12);
    const json = JSON.stringify({ gid, status: 'SENT_FOR_CAPTURE', merchantTxnId: CANARY, [CANARY]: CANARY, signature: CANARY });
    const jsonRun = await observe(payglocalEvent(json, { 'content-type': 'application/json', 'x-gl-token': CANARY, [`x-gl-${CANARY}`]: '1' }));
    assert.deepEqual(jsonRun.logs, probeLine({ size: json.length, kind: 'json', contentType: 'application/json', glHeader: true,
      tokenHeader: true, tokenField: true, gid: true, gidHash, status: 'SENT_FOR_CAPTURE' }));

    const form = `gid=${CANARY}&gid=${gid}&status=${CANARY}&x-gl-token=${CANARY}`;
    const formRun = await observe(payglocalEvent(form, { 'content-type': 'application/x-www-form-urlencoded' }));
    assert.deepEqual(formRun.logs, probeLine({ size: form.length, kind: 'form', contentType: 'application/x-www-form-urlencoded',
      tokenField: true, gid: true, status: 'other' }), 'the first duplicate wins; a malformed GID is not hashed');
    assert.equal(JSON.stringify([jsonRun.logs, formRun.logs]).includes(CANARY), false);
  });
});

test('payglocal observer: RS256 verification, key attribution and body binding', async () => {
  const webhookKey = rsaKey(), commonKey = rsaKey(), strangerKey = rsaKey();
  await withPayglocalEnv({ NUXT_PAYGLOCAL_WEBHOOK_OBSERVE: 'true', NUXT_PAYGLOCAL_PUBLIC_KEY_COMMON: publicPem(commonKey),
    NUXT_PAYGLOCAL_PUBLIC_KEY_WEBHOOK: publicPem(webhookKey) }, async () => {
    const body = JSON.stringify({ gid: 'gl_o-123456789abc', status: 'CAPTURED' });
    const digest = crypto.createHash('sha256').update(body).digest('base64');
    const token = signJws(webhookKey, JSON.stringify({ digest, kId: CANARY }));
    const header = (tokens: unknown[]) => ({ size: body.length, kind: 'json', contentType: 'application/json', glHeader: true, tokenHeader: true,
      gid: true, gidHash: crypto.createHash('sha256').update('gl_o-123456789abc').digest('hex').slice(0, 12), status: 'CAPTURED', tokens });

    const bound = await observe(payglocalEvent(body, { 'content-type': 'application/json', 'x-gl-token': token }));
    assert.deepEqual(bound.logs, probeLine(header([{ source: 'header', alg: 'RS256', key: 'webhook', signature: 'verified', binding: 'verified' }])));

    const altered = body.replace('CAPTURED', 'REFUNDED');
    const alteredRun = await observe(payglocalEvent(altered, { 'content-type': 'application/json', 'x-gl-token': token }));
    assert.deepEqual((alteredRun.logs[0]![1] as any).tokens, [{ source: 'header', alg: 'RS256', key: 'webhook', signature: 'verified', binding: 'failed' }]);

    const unbound = await observe(payglocalEvent(body, { 'content-type': 'application/json', 'x-gl-token': signJws(commonKey, '{"exp":1}') }));
    assert.deepEqual((unbound.logs[0]![1] as any).tokens, [{ source: 'header', alg: 'RS256', key: 'common', signature: 'verified', binding: 'unknown' }]);

    const stranger = await observe(payglocalEvent(body, { 'content-type': 'application/json', 'x-gl-token': signJws(strangerKey, JSON.stringify({ digest })) }));
    assert.deepEqual((stranger.logs[0]![1] as any).tokens, [{ source: 'header', alg: 'RS256', key: 'none', signature: 'invalid_signature', binding: 'unknown' }]);

    const hmac = await observe(payglocalEvent(body, { 'x-gl-token': signJws(webhookKey, '{}', { alg: 'HS256' }) }));
    assert.deepEqual((hmac.logs[0]![1] as any).tokens, [{ source: 'header', alg: 'HS256', key: 'none', signature: 'unsupported', binding: 'unknown' }]);

    const [h, p, sig] = signJws(webhookKey, body).split('.');
    const detached = await observe(payglocalEvent(body, { 'x-gl-token': `${h}..${sig}` }));
    assert.deepEqual((detached.logs[0]![1] as any).tokens, [{ source: 'header', alg: 'RS256', key: 'webhook', signature: 'verified', binding: 'verified' }]);
    const payloadIsBody = await observe(payglocalEvent(body, { 'x-gl-token': `${h}.${p}.${sig}` }));
    assert.equal((payloadIsBody.logs[0]![1] as any).tokens[0].binding, 'verified');

    const jwsBody = signJws(webhookKey, body);
    const jwsRun = await observe(payglocalEvent(jwsBody, { 'content-type': 'application/jose' }));
    assert.deepEqual(jwsRun.logs, probeLine({ ...header([{ source: 'body', alg: 'RS256', key: 'webhook', signature: 'verified', binding: 'verified' }]),
      size: jwsBody.length, kind: 'jws', contentType: 'application/jose', glHeader: false, tokenHeader: false }));

    const many = await observe(payglocalEvent(body, { 'x-gl-token': token, 'x-signature': token, 'x-token': token }));
    assert.equal((many.logs[0]![1] as any).tokens.length, 2);
    assert.equal((many.logs[0]![1] as any).extraTokens, true);
    assert.equal(importCount(), 2, 'each configured key is imported once');
    assert.equal(JSON.stringify([bound, alteredRun, unbound, stranger, hmac, jwsRun, many].map(run => run.logs)).includes(CANARY), false);
  });
});

test('payglocal observer: missing and malformed keys, cached imports and the verify budget', async () => {
  const signer = rsaKey();
  const token = signJws(signer, '{}');
  await withPayglocalEnv({ NUXT_PAYGLOCAL_WEBHOOK_OBSERVE: 'true' }, async () => {
    const run = await observe(payglocalEvent('{}', { 'x-gl-token': token }));
    assert.deepEqual((run.logs[0]![1] as any).tokens, [{ source: 'header', alg: 'RS256', key: 'none', signature: 'missing_key', binding: 'unknown' }]);
  });
  await withPayglocalEnv({ NUXT_PAYGLOCAL_WEBHOOK_OBSERVE: 'true', NUXT_PAYGLOCAL_PUBLIC_KEY_COMMON: '-----BEGIN PUBLIC KEY-----\nAAAA\n-----END PUBLIC KEY-----' }, async () => {
    // Concurrent deliveries share one console capture; each logs one line.
    const { logs } = await observe(payglocalEvent('{}', { 'x-gl-token': token }), [1, 2].map(() => payglocalEvent('{}', { 'x-gl-token': token })));
    assert.deepEqual(logs.map(line => (line[1] as any).tokens[0].signature), ['invalid_key', 'invalid_key', 'invalid_key']);
    assert.equal(importCount(), 1, 'a failed import is cached, including for concurrent requests');
  });
  await withPayglocalEnv({}, async () => {
    const keys = { common: publicPem(rsaKey()), webhook: publicPem(signer) };
    const outcomes: string[] = [];
    for (let index = 0; index < 21; index++) {
      outcomes.push((await probePayglocalWebhook(new TextEncoder().encode('{}'), { 'x-gl-token': token }, keys)).tokens[0]!.signature);
    }
    assert.deepEqual([outcomes.slice(0, 20).every(outcome => outcome === 'verified'), outcomes[20]], [true, 'budget_skipped']);
  });
});

test('each visitor is offered their local currency first, then USD; deployed environments never fail open', () => {
  assert.deepEqual(webCurrenciesFor('IN', false), ['INR'], 'India: INR only (an Indian card cannot pay a foreign-currency subscription)');
  assert.deepEqual(webCurrenciesFor('de', false), ['EUR', 'USD']);
  assert.deepEqual(webCurrenciesFor('RE', false), ['EUR', 'USD'], 'French overseas regions use the euro');
  assert.deepEqual(webCurrenciesFor('GB', false), ['GBP', 'USD']);
  assert.deepEqual(webCurrenciesFor('JE', false), ['GBP', 'USD']);
  assert.deepEqual(webCurrenciesFor('CA', false), ['CAD', 'USD']);
  assert.deepEqual(webCurrenciesFor('AU', false), ['AUD', 'USD']);
  assert.deepEqual(webCurrenciesFor('US', false), ['USD']);
  assert.deepEqual(webCurrenciesFor('CH', false), ['USD'], 'no local price: USD only');
  assert.deepEqual(webCurrenciesFor('T1', false), ['USD'], 'Tor exits get USD');
  assert.deepEqual(webCurrenciesFor('XX', true), ['USD'], 'a known non-local signal wins even in local dev');
  assert.deepEqual(webCurrenciesFor(undefined, false), ['USD'], 'no country on a deployed Worker (preview pilot or production): USD only');
  assert.deepEqual(webCurrenciesFor('', false), ['USD']);
  assert.deepEqual(webCurrenciesFor(undefined, true), [...WEB_CURRENCY_CODES], 'local development has no Cloudflare metadata');
});

test('every web currency has a launch and a regular price, a plan secret per cadence, and one money format', () => {
  for (const currency of WEB_CURRENCY_CODES) {
    for (const cadence of ['monthly', 'annual'] as const) {
      assert.ok(DOMAIN_PRICES[currency][cadence] > 0 && WEB_REGULAR_PRICES[currency][cadence] > DOMAIN_PRICES[currency][cadence], `${currency} ${cadence}`);
    }
    assert.ok(DOMAIN_PRICES[currency].annual < DOMAIN_PRICES[currency].monthly * 12, `${currency} annual saves on monthly`);
  }
  const secrets = requiredWorkerSecrets('production', { NUXT_BILLING_WEB_ENABLED: 'true' });
  for (const currency of WEB_CURRENCY_CODES) {
    assert.ok(secrets.includes(`RAZORPAY_PLAN_${currency}_MONTHLY`) && secrets.includes(`RAZORPAY_PLAN_${currency}_ANNUAL`), `release requires ${currency} plans`);
  }
  assert.deepEqual(['USD', 'INR', 'EUR', 'GBP', 'CAD', 'AUD'].map(currency => formatWebMoney(DOMAIN_PRICES[currency as 'USD'].monthly, currency)),
    ['$7.99', '₹299', '€8.99', '£7.99', 'CA$10.99', 'A$12.99']);
  assert.deepEqual(WEB_CURRENCY_CODES.map(webTaxNote), [null, 'Price includes GST.', 'Price includes VAT.', 'Price includes VAT.', null, null]);
  assert.equal(planMatches({ id: 'plan_eur', currency: 'EUR', amountMinor: 5499, period: 'yearly', interval: 1 }, 'EUR', 'annual', 5499), true);
  assert.equal(planMatches({ id: 'plan_eur', currency: 'EUR', amountMinor: 4999, period: 'yearly', interval: 1 }, 'EUR', 'annual', 5499), false, 'a plan billing the wrong amount blocks checkout');
});

test('phones typed the local way become the international form checkout needs', async () => {
  const phone = await loadPhoneTools();
  const e164 = (input: string, country: string | null) => phone.parse(input, country)?.e164 ?? null;
  assert.equal(e164('07400 123456', 'GB'), '+447400123456', 'UK trunk 0 dropped, +44 added');
  assert.equal(e164('0151 23456789', 'DE'), '+4915123456789');
  assert.equal(e164('98765 43210', 'IN'), '+919876543210');
  assert.equal(e164('(415) 555-0132', 'US'), '+14155550132');
  assert.equal(e164('0412 345 678', 'AU'), '+61412345678');
  assert.equal(e164('123', 'GB'), null, 'invalid numbers are refused, never guessed');
  assert.equal(e164('07400 123456', null), null, 'without a country, a local number cannot be read');
  assert.deepEqual(phone.parse('+1 415 555 0132', 'GB'), { e164: '+14155550132', country: 'US', national: '415 555 0132' },
    'a typed +code wins over the picker and names the country it moves to');
  assert.equal(phone.parse('07400123456', 'GB')?.national, '7400 123456', 'shown back without the code the picker already shows');
  assert.equal(phone.callingCode('GB'), '+44');
  assert.equal(phone.callingCode('ZZ'), null);
  assert.equal(phone.example('GB')?.startsWith('7'), true, 'placeholder without the trunk 0 or the code');
  const gb = phone.countries.find(item => item.code === 'GB');
  assert.deepEqual(gb, { code: 'GB', name: 'United Kingdom', dialCode: '+44' });
  assert.ok(phone.countries.length > 200 && phone.countries[0]!.name < phone.countries[1]!.name, 'every country, sorted by name');
  assert.equal(razorpayContact('INR', e164('98765 43210', 'IN')), '+919876543210', 'the server accepts what the paywall sends');
  assert.equal(razorpayContact('GBP', e164('07400 123456', 'GB')), '+447400123456');
  // Review r20261123125001-4xr F1: a foreign number on a rupee plan is refused, however it is typed.
  assert.equal(e164('0065 9123 4567', 'IN'), '+6591234567', 'the 00 international prefix is read as a country code');
  assert.equal(razorpayContact('INR', e164('0065 9123 4567', 'IN')), null);
  assert.equal(razorpayContact('INR', '+65 9123 4567'), null);
  assert.equal(razorpayContact('INR', '+91 98765 43210'), '+919876543210');
  assert.equal(razorpayContact('INR', '98765 43210'), '+919876543210');
});

test('the checkout number is saved on the account and a stale preference push never clears it', async () => {
  const db = await setupDb();
  try {
    const { upsertUserPreferences, saveBillingPhone, fetchUserPreferences, preferencesForClient } = await import('../server/db/repositories/userPreferences');
    const saved = async () => (await fetchUserPreferences('user-phone')).prefs.billingPhone;
    await saveBillingPhone('user-phone', '+447700900123');
    await upsertUserPreferences('user-phone', { weekStartsOn: 1, billingPhone: null });
    assert.equal(await saved(), '+447700900123', 'a settings push of null never clears it');
    await saveBillingPhone('user-phone', '+4915123456789');
    assert.equal(await saved(), '+4915123456789', 'the next checkout replaces it');
    // Review r20261123125001-4xr F2: a device holding the older number cannot restore it.
    await upsertUserPreferences('user-phone', { weekStartsOn: 0, billingPhone: '+447700900123' });
    assert.equal(await saved(), '+4915123456789', 'settings sync never writes the checkout number');
    assert.equal((await fetchUserPreferences('user-phone')).prefs.weekStartsOn, 0, 'the rest of that push still applies');
    assert.equal(preferencesForClient(await fetchUserPreferences('user-phone')).prefs.billingPhone, null, 'the settings API never returns it');
    await assert.rejects(saveBillingPhone('user-phone', '07700 900123'), 'only the international form is stored');
  } finally {
    db.close();
  }
});

test('a plan id configured for two offers passes only for the one it bills, in any order and concurrently', async () => {
  const { razorpayPlanFor, resetRazorpayPlanCacheForTesting } = await import('../server/utils/billing/webPlans');
  const shared = { monthly: 'plan_m', annual: 'plan_usd_annual' };
  const config = { razorpay: { keyId: 'rzp_test_x', keySecret: 's', webhookSecret: '', mode: 'test',
    plans: { USD: shared, GBP: shared } } } as any;
  let fetches = 0;
  setRazorpayFetchForTesting(async () => {
    fetches++;
    return new Response(JSON.stringify({ id: 'plan_usd_annual', period: 'yearly', interval: 1, item: { amount: 4999, currency: 'USD' } }), { status: 200 });
  });
  try {
    for (const order of [['USD', 'GBP'], ['GBP', 'USD']] as const) {
      resetRazorpayPlanCacheForTesting();
      const results = [];
      for (const currency of order) results.push(await razorpayPlanFor(config, currency, 'annual'));
      assert.deepEqual(Object.fromEntries(order.map((currency, i) => [currency, results[i]])), { USD: 'plan_usd_annual', GBP: null });
    }
    resetRazorpayPlanCacheForTesting();
    fetches = 0;
    const [usd, gbp] = await Promise.all([razorpayPlanFor(config, 'USD', 'annual'), razorpayPlanFor(config, 'GBP', 'annual')]);
    assert.deepEqual([usd, gbp], ['plan_usd_annual', null]);
    assert.equal(fetches, 1, 'one fetch serves both checks');
  } finally {
    setRazorpayFetchForTesting(null);
  }
});

test('a missing local plan falls back to USD and never switches off web checkout', async () => {
  const { billableCurrencies } = await import('../server/utils/billing/webPlans');
  const { isWebBillingConfigured } = await import('../server/utils/billingConfig');
  const pair = (id: string) => ({ monthly: `${id}_m`, annual: `${id}_a` });
  const plans = { USD: pair('usd'), INR: pair('inr'), EUR: pair('eur'), GBP: { monthly: 'gbp_m', annual: '' }, CAD: pair('cad'), AUD: pair('aud') };
  const config = { webProvider: 'razorpay', razorpay: { keyId: 'k', keySecret: 's', webhookSecret: 'w', plans }, cashfree: {},
    revenueCat: { external: { secretKey: 'x' }, secretKey: 'y', projectId: 'p' } } as any;
  assert.equal(isWebBillingConfigured(config), true, 'GBP annual missing: checkout stays on');
  assert.deepEqual(billableCurrencies(config, webCurrenciesFor('GB', false)), ['USD'], 'UK visitors buy in USD meanwhile');
  assert.deepEqual(billableCurrencies(config, webCurrenciesFor('DE', false)), ['EUR', 'USD']);
  assert.deepEqual(billableCurrencies(config, webCurrenciesFor('BG', false)), ['EUR', 'USD'], 'Bulgaria uses the euro since 2026');
  assert.equal(isWebBillingConfigured({ ...config, razorpay: { ...config.razorpay, plans: { ...plans, USD: { monthly: 'usd_m', annual: '' } } } }), false, 'USD is required');
  assert.deepEqual(billableCurrencies({ ...config, webProvider: 'cashfree' }, webCurrenciesFor('DE', false)), ['USD'], 'Cashfree bills USD and INR only');
  assert.equal(formatWebMoney(1050, 'INR'), '₹10.50', 'partial rupees (refunds) stay exact');
  assert.equal(formatWebMoney(29900, 'INR'), '₹299');
});

// ---------------------------------------------------------------------------------------------
// T0053 payment gateway test: one signed shared link, one payment per email, a cap, preview-only config, bounded charges, Razorpay as ledger.
// ---------------------------------------------------------------------------------------------

function gatewayEvent(country: string) {
  const request = new EventEmitter() as any;
  Object.assign(request, { method: 'POST', url: '/api/gateway-test/start', headers: { 'cf-ipcountry': country } });
  return createH3Event(request, new EventEmitter() as any);
}
const GATEWAY_SECRET = 'x'.repeat(40);
const gatewayEnv = (overrides: Record<string, string> = {}) => (name: string) => ({
  GATEWAY_TEST_RAZORPAY_KEY_ID: 'rzp_test_gw', GATEWAY_TEST_RAZORPAY_KEY_SECRET: 'gw-secret', GATEWAY_TEST_LINK_SECRET: GATEWAY_SECRET,
  GATEWAY_TEST_PLAN_USD: 'plan_gw_usd', GATEWAY_TEST_PLAN_INR: 'plan_gw_inr', GATEWAY_TEST_PLAN_GBP: 'plan_gw_gbp',
  GATEWAY_TEST_RENEWAL_PLAN_INR: 'plan_gw_inr_wk', GATEWAY_TEST_RENEWAL_PLAN_GBP: 'plan_gw_gbp_wk', ...overrides
} as Record<string, string>)[name] ?? '';

test('the gateway test link is short, signed, expiring, carries its cap, and testers are keyed by email', async () => {
  const { createGatewayTestToken, readGatewayTestToken, gatewayTesterKey } = await import('../server/utils/billing/gatewayTestToken');
  const now = 1_800_000_000;
  const token = createGatewayTestToken(GATEWAY_SECRET, { id: 'campaign', expiresAt: now + 60, cap: 20 });
  assert.match(token, /^[A-Za-z0-9_-]{31}$/, 'short enough to share in a chat');
  assert.deepEqual(readGatewayTestToken(GATEWAY_SECRET, token, now), { id: 'campaign', expiresAt: now + 60, cap: 20 });
  const a = readGatewayTestToken(GATEWAY_SECRET, createGatewayTestToken(GATEWAY_SECRET, { expiresAt: now + 60, cap: 5 }), now);
  const b = readGatewayTestToken(GATEWAY_SECRET, createGatewayTestToken(GATEWAY_SECRET, { expiresAt: now + 60, cap: 5 }), now);
  assert.ok(a && b && a !== 'expired' && b !== 'expired' && a.id !== b.id, 'every link has its own id');
  const legacy = Buffer.from(JSON.stringify({ i: 'campaign-00001', e: now + 60, n: 20, l: '' })).toString('base64url');
  const legacySig = crypto.createHmac('sha256', GATEWAY_SECRET).update(`gwt2.${legacy}`).digest('base64url');
  assert.equal(readGatewayTestToken(GATEWAY_SECRET, `${legacy}.${legacySig}`, now), null, 'the earlier long links no longer work');
  assert.equal(readGatewayTestToken(GATEWAY_SECRET, token, now + 60), 'expired');
  assert.equal(readGatewayTestToken('y'.repeat(40), token, now), null, 'another secret');
  const bytes = Buffer.from(token, 'base64url');
  const raised = Buffer.from(bytes); raised.writeUInt8(200, 10);
  assert.equal(readGatewayTestToken(GATEWAY_SECRET, raised.toString('base64url'), now), null, 'a raised cap fails the signature');
  const extended = Buffer.from(bytes); extended.writeUInt32BE(now + 86400 * 365, 6);
  assert.equal(readGatewayTestToken(GATEWAY_SECRET, extended.toString('base64url'), now), null, 'a later expiry fails the signature');
  const respelled = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'].map(c => token.slice(0, -1) + c)
    .find(other => other !== token && Buffer.from(other, 'base64url').equals(bytes));
  assert.ok(respelled);
  assert.equal(readGatewayTestToken(GATEWAY_SECRET, respelled, now), null, 'one spelling per token');
  assert.equal(readGatewayTestToken(GATEWAY_SECRET, `${token}A`, now), null);
  assert.equal(readGatewayTestToken(GATEWAY_SECRET, undefined, now), null);
  assert.throws(() => createGatewayTestToken(GATEWAY_SECRET, { id: 'too-long-id', expiresAt: now, cap: 5 }));
  assert.throws(() => createGatewayTestToken(GATEWAY_SECRET, { expiresAt: now, cap: 0 }));
  assert.throws(() => createGatewayTestToken(GATEWAY_SECRET, { expiresAt: now, cap: 1.5 }));
  assert.throws(() => createGatewayTestToken(GATEWAY_SECRET, { expiresAt: now, cap: 201 }));
  assert.equal(gatewayTesterKey(GATEWAY_SECRET, ' Ben@Example.com '), gatewayTesterKey(GATEWAY_SECRET, 'ben@example.com'), 'case and spaces do not make a new tester');
  assert.notEqual(gatewayTesterKey(GATEWAY_SECRET, 'ben@example.com'), gatewayTesterKey(GATEWAY_SECRET, 'asha@example.com'));
  assert.ok(!gatewayTesterKey(GATEWAY_SECRET, 'ben@example.com').includes('ben'), 'the email is not readable in Razorpay notes');
});

test('the gateway test runs only on preview or local, fully configured, and answers 404 without a valid link', async () => {
  const { getGatewayTestConfig, requireGatewayTest } = await import('../server/utils/billing/gatewayTest');
  const { createGatewayTestToken } = await import('../server/utils/billing/gatewayTestToken');
  assert.equal(getGatewayTestConfig(gatewayEnv(), 'production'), null, 'never on production');
  assert.ok(getGatewayTestConfig(gatewayEnv(), 'staging'));
  assert.equal(getGatewayTestConfig(gatewayEnv({ GATEWAY_TEST_LINK_SECRET: 'short' }), 'staging'), null);
  assert.equal(getGatewayTestConfig(gatewayEnv({ GATEWAY_TEST_PLAN_USD: '' }), 'staging'), null, 'USD is the fallback every visitor can pay in');
  assert.equal(getGatewayTestConfig(gatewayEnv({ GATEWAY_TEST_RAZORPAY_KEY_ID: 'key_x' }), 'staging'), null);
  const config = getGatewayTestConfig(gatewayEnv(), 'staging')!;
  const link = (expiresAt: number) => createGatewayTestToken(GATEWAY_SECRET, { expiresAt, cap: 20 });
  const status = (fn: () => unknown) => { try { fn(); return 200; } catch (error) { return (error as { statusCode?: number }).statusCode; } };
  assert.equal(status(() => requireGatewayTest('nope', config)), 404);
  assert.equal(status(() => requireGatewayTest(link(Date.now() / 1000 + 60), null)), 404, 'off looks the same as a bad link');
  assert.equal(status(() => requireGatewayTest(link(Date.now() / 1000 - 1), config)), 410);
  assert.equal(status(() => requireGatewayTest(link(Date.now() / 1000 + 60), config)), 200);
});

/** A tiny Razorpay for the gateway test: plans, subscriptions (created/listed/cancelled) and payments. */
function fakeRazorpay(extra: (url: URL, init?: RequestInit) => Response | null = () => null, usdAmount = 100) {
  const plans: Record<string, [string, number, string]> = {
    plan_gw_gbp: ['GBP', 100, 'monthly'], plan_gw_inr: ['INR', 1000, 'monthly'], plan_gw_usd: ['USD', usdAmount, 'monthly'],
    plan_gw_gbp_wk: ['GBP', 100, 'weekly'], plan_gw_inr_wk: ['INR', 1000, 'weekly']
  };
  const subscriptions: Array<Record<string, any>> = [];
  const creates: Array<Record<string, any>> = [];
  const cancels: string[] = [];
  let clock = 1_800_000_000;
  setRazorpayFetchForTesting(async (url, init) => {
    const parsed = new URL(String(url));
    const custom = extra(parsed, init);
    if (custom) return custom;
    const planMatch = /\/plans\/(plan_\w+)$/.exec(parsed.pathname);
    if (planMatch) { const [currency, amount, period] = plans[planMatch[1]!]!; return new Response(JSON.stringify({ id: planMatch[1], period, interval: 1, item: { amount, currency } })); }
    if (parsed.pathname.endsWith('/subscriptions') && init?.method === 'POST') {
      const body = JSON.parse(String(init.body));
      creates.push(body);
      const subscription = { id: `sub_gw${creates.length}xxxxx`, plan_id: body.plan_id, status: 'created', paid_count: 0, created_at: clock++, notes: body.notes };
      subscriptions.push(subscription);
      return new Response(JSON.stringify(subscription));
    }
    if (parsed.pathname.endsWith('/subscriptions')) {
      const planId = parsed.searchParams.get('plan_id');
      return new Response(JSON.stringify({ items: subscriptions.filter(item => !planId || item.plan_id === planId) }));
    }
    const cancel = /\/subscriptions\/(sub_\w+)\/cancel$/.exec(parsed.pathname);
    if (cancel) { cancels.push(cancel[1]!); subscriptions.find(item => item.id === cancel[1])!.status = 'cancelled'; return new Response('{}'); }
    const one = /\/subscriptions\/(sub_\w+)$/.exec(parsed.pathname);
    if (one) { const found = subscriptions.find(item => item.id === one[1]); return found ? new Response(JSON.stringify(found)) : new Response('{}', { status: 404 }); }
    if (parsed.pathname.endsWith('/invoices')) return new Response(JSON.stringify({ items: [] }));
    return new Response('{}', { status: 404 });
  });
  return { subscriptions, creates, cancels, setClock: (value: number) => { clock = value; } };
}

const gatewayLink = (overrides: Partial<{ id: string; cap: number }> = {}) => ({ id: 'campaign-00001', expiresAt: 0, cap: 20, ...overrides });
const gatewayStart = (overrides: Record<string, unknown> = {}) => ({
  token: 't', session: 'browser-session-0001', currency: 'GBP' as const, name: 'Ben', email: 'ben@example.com', phone: '+447400123456', renewal: false, invite: false, ...overrides
}) as any;
const gatewayStatus = async (fn: () => Promise<unknown>) => { try { await fn(); return 200; } catch (error) { return (error as { statusCode?: number }).statusCode; } };

test('a gateway test start reads every plan in one Razorpay request and rides out a rate limit', async () => {
  const { getGatewayTestConfig, startGatewayTest } = await import('../server/utils/billing/gatewayTest');
  const { gatewayTesterKey } = await import('../server/utils/billing/gatewayTestToken');
  const config = getGatewayTestConfig(gatewayEnv(), 'staging')!;
  const reads: URLSearchParams[] = [];
  let throttled = 1;
  const razorpay = fakeRazorpay((url, init) => {
    if (!url.pathname.endsWith('/subscriptions') || init?.method === 'POST') return null;
    reads.push(url.searchParams);
    return throttled-- > 0 ? new Response(JSON.stringify({ error: { code: 'BAD_REQUEST_ERROR', description: 'Too many requests' } }), { status: 429 }) : null;
  });
  razorpay.setClock(Math.floor(Date.now() / 1000));
  // A paid subscription on a plan outside the test: listed account-wide, but not part of the ledger.
  razorpay.subscriptions.push({ id: 'sub_elsewhere01', plan_id: 'plan_other', status: 'active', paid_count: 1, created_at: 1,
    notes: { purpose: 'gateway-test', link: 'campaign-00001', tester: gatewayTesterKey(GATEWAY_SECRET, 'ben@example.com') } });
  try {
    const started = await startGatewayTest(gatewayEvent('GB'), config, gatewayLink(), gatewayStart());
    assert.equal(started.subscriptionId, 'sub_gw1xxxxx', 'a 429 is retried, and other plans do not count as paid');
    assert.equal(reads.length, 3, 'one read before creating (throttled once, then repeated) and one after, not one per plan');
    assert.ok(reads.every(params => !params.has('plan_id') && params.get('count') === '100'));
  } finally {
    setRazorpayFetchForTesting(null);
  }
});

test('a gateway test subscription is capped at 1 charge, or 2 when the tester chose a renewal, and notes who started it', async () => {
  const { getGatewayTestConfig, startGatewayTest, gatewayTestOffer } = await import('../server/utils/billing/gatewayTest');
  const { gatewayTesterKey } = await import('../server/utils/billing/gatewayTestToken');
  const config = getGatewayTestConfig(gatewayEnv(), 'staging')!;
  const razorpay = fakeRazorpay(undefined, 799);
  razorpay.setClock(Math.floor(Date.now() / 1000));
  try {
    const link = gatewayLink();
    const offer = await gatewayTestOffer(gatewayEvent('GB'), config, link);
    assert.deepEqual([offer.currencies, offer.prices, offer.renewalCurrencies, offer.full], [['GBP', 'USD'], { GBP: 100, USD: 100 }, ['GBP'], false], 'a renewal only where a weekly plan exists');
    const started = await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart({ invite: true }));
    assert.deepEqual(started, { keyId: 'rzp_test_gw', subscriptionId: 'sub_gw1xxxxx', prefill: { email: 'ben@example.com', contact: '+447400123456' } });
    await startGatewayTest(gatewayEvent('IN'), config, link, gatewayStart({ currency: 'INR', name: 'Asha', email: 'asha@example.com', phone: '98765 43210', renewal: true }));
    assert.deepEqual(razorpay.creates.map(body => [body.plan_id, body.total_count]), [['plan_gw_gbp', 1], ['plan_gw_inr_wk', 2]], 'one charge on the monthly plan, or two on the weekly one (renewal 7 days later)');
    const notes = razorpay.creates[0]!.notes;
    assert.deepEqual([notes.purpose, notes.link, notes.tester, notes.name, notes.cohort, notes.invite],
      ['gateway-test', 'campaign-00001', gatewayTesterKey(GATEWAY_SECRET, 'ben@example.com'), 'Ben', 'single', 'yes']);
    assert.equal(razorpay.creates[1]!.notes.cohort, 'renewal');
    assert.ok(razorpay.creates.every(body => !('amd_id' in body.notes)), 'webhooks never mistake it for a checkout');
    const someone = { name: 'Cleo', email: 'cleo@example.com' };
    assert.equal(await gatewayStatus(() => startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart({ ...someone, currency: 'INR', phone: '98765 43210' }))), 400, 'INR is not offered in the UK');
    assert.equal(await gatewayStatus(() => startGatewayTest(gatewayEvent('IN'), config, link, gatewayStart({ ...someone, currency: 'INR', phone: '+65 9123 4567' }))), 400, 'INR needs an Indian mobile');
    assert.equal(await gatewayStatus(() => startGatewayTest(gatewayEvent('US'), config, link, gatewayStart({ ...someone, currency: 'USD', phone: '+14155550132' }))), 503, 'a plan billing the wrong amount is refused');
    assert.equal(await gatewayStatus(() => startGatewayTest(gatewayEvent('US'), config, link, gatewayStart({ ...someone, currency: 'USD', phone: '+14155550132', renewal: true }))), 400, 'no weekly USD plan, no renewal in USD');
    const misconfigured = getGatewayTestConfig(gatewayEnv({ GATEWAY_TEST_RENEWAL_PLAN_GBP: 'plan_gw_gbp' }), 'staging')!;
    assert.equal(await gatewayStatus(() => startGatewayTest(gatewayEvent('GB'), misconfigured, link, gatewayStart({ ...someone, renewal: true }))), 503, 'a renewal plan that is not weekly is refused');
    assert.equal(razorpay.creates.length, 2, 'refusals create nothing');
  } finally {
    setRazorpayFetchForTesting(null);
  }
});

test('each email can pay at most once across links: retries resume, changed terms replace, a paid email is refused, concurrent starts converge', async () => {
  const { getGatewayTestConfig, startGatewayTest } = await import('../server/utils/billing/gatewayTest');
  const { gatewayTesterKey, gatewaySessionKey } = await import('../server/utils/billing/gatewayTestToken');
  const config = getGatewayTestConfig(gatewayEnv(), 'staging')!;
  const link = gatewayLink();
  let razorpay = fakeRazorpay();
  razorpay.setClock(Math.floor(Date.now() / 1000));
  try {
    const first = await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart());
    const again = await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart({ email: 'BEN@example.com ' }));
    assert.equal(again.subscriptionId, first.subscriptionId, 'the same email (any case) resumes the unpaid attempt');
    assert.equal(razorpay.creates.length, 1);
    const renewing = await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart({ renewal: true }));
    assert.deepEqual(razorpay.cancels, [first.subscriptionId], 'changing the renewal choice ends the unpaid attempt first');
    const usd = await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart({ currency: 'USD', phone: '+14155550132' }));
    assert.deepEqual(razorpay.cancels, [first.subscriptionId, renewing.subscriptionId], 'so does switching currency');
    razorpay.subscriptions.find(item => item.id === usd.subscriptionId)!.status = 'active';
    razorpay.subscriptions.find(item => item.id === usd.subscriptionId)!.paid_count = 1;
    assert.equal(await gatewayStatus(() => startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart())), 409, 'a paid email cannot pay again');
    assert.equal(await gatewayStatus(() => startGatewayTest(gatewayEvent('GB'), config, gatewayLink({ id: 'campaign-00002' }), gatewayStart())), 409, 'not on another link either');
    razorpay.subscriptions.find(item => item.id === usd.subscriptionId)!.status = 'cancelled';
    assert.equal(await gatewayStatus(() => startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart())), 409, 'still refused after the test cancels it');
    assert.equal(razorpay.subscriptions.length, 3, 'nothing new was created for a paid email');
    const other = await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart({ name: 'Asha', email: 'asha@example.com' }));
    assert.equal(other.subscriptionId, 'sub_gw4xxxxx', 'another email on the same link pays normally');

    // Two tabs: an older attempt appears between our listing and our create; ours is cancelled and the older one returned.
    setRazorpayFetchForTesting(null);
    let injected = false;
    const tester = gatewayTesterKey(GATEWAY_SECRET, 'race@example.com');
    const session = gatewaySessionKey(GATEWAY_SECRET, 'browser-session-0001');
    razorpay = fakeRazorpay((url, init) => {
      if (!injected && url.pathname.endsWith('/subscriptions') && init?.method === 'POST') {
        injected = true;
        razorpay.subscriptions.push({ id: 'sub_othertab01', plan_id: 'plan_gw_gbp', status: 'created', paid_count: 0, created_at: 1, notes: { purpose: 'gateway-test', link: link.id, tester, session, name: 'Ben', cohort: 'single', invite: 'no' } });
      }
      return null;
    });
    razorpay.setClock(Math.floor(Date.now() / 1000));
    const race = await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart({ email: 'race@example.com' }));
    assert.equal(race.subscriptionId, 'sub_othertab01', 'both tabs converge on the oldest attempt');
    assert.deepEqual(razorpay.cancels, ['sub_gw1xxxxx'], 'our own newer attempt is cancelled before its id leaves the server');

    // An unpaid attempt past its payment window is not resumed; it is ended and replaced.
    setRazorpayFetchForTesting(null);
    razorpay = fakeRazorpay();
    razorpay.subscriptions.push({ id: 'sub_oldattempt', plan_id: 'plan_gw_gbp', status: 'created', paid_count: 0, created_at: Math.floor(Date.now() / 1000) - 3 * 3600,
      notes: { purpose: 'gateway-test', link: link.id, tester: gatewayTesterKey(GATEWAY_SECRET, 'late@example.com'), cohort: 'single' } });
    razorpay.setClock(Math.floor(Date.now() / 1000));
    const late = await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart({ email: 'late@example.com' }));
    assert.deepEqual([late.subscriptionId, razorpay.cancels], ['sub_gw1xxxxx', ['sub_oldattempt']]);
  } finally {
    setRazorpayFetchForTesting(null);
  }
});

test('replacing a gateway test attempt never hands out a second checkout once a charge landed, and stale terms are never paid', async () => {
  const { getGatewayTestConfig, startGatewayTest } = await import('../server/utils/billing/gatewayTest');
  const config = getGatewayTestConfig(gatewayEnv(), 'staging')!;
  const link = gatewayLink();
  // The tester pays the first attempt while their retry (another currency) is cancelling it.
  let chargeOnCancel = true;
  const razorpay = fakeRazorpay((url) => {
    const cancel = /\/subscriptions\/(sub_\w+)\/cancel$/.exec(url.pathname);
    if (cancel && chargeOnCancel) {
      const item = razorpay.subscriptions.find(entry => entry.id === cancel[1])!;
      Object.assign(item, { status: 'cancelled', paid_count: 1 });
      razorpay.cancels.push(item.id);
      return new Response('{}');
    }
    return null;
  });
  razorpay.setClock(Math.floor(Date.now() / 1000));
  try {
    await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart());
    assert.equal(await gatewayStatus(() => startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart({ currency: 'USD', phone: '+14155550132' }))), 409);
    assert.equal(razorpay.creates.length, 1, 'no second checkout is created');

    // A paid attempt that is already cancelled still counts after our create (the post-create check sees terminal ones too).
    chargeOnCancel = false;
    const fresh = { email: 'late-charge@example.com' };
    const first = await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart(fresh));
    let injected = false;
    setRazorpayFetchForTesting(null);
    const replay = fakeRazorpay((url, init) => {
      if (!injected && url.pathname.endsWith('/subscriptions') && init?.method === 'POST') {
        injected = true;
        replay.subscriptions.push({ ...razorpay.subscriptions.find(entry => entry.id === first.subscriptionId)!, id: 'sub_paidgone01', status: 'cancelled', paid_count: 1 });
      }
      return null;
    });
    replay.setClock(Math.floor(Date.now() / 1000));
    assert.equal(await gatewayStatus(() => startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart(fresh))), 409);
    assert.deepEqual(replay.cancels, ['sub_gw1xxxxx'], 'our new attempt is cancelled before its id leaves the server');
    setRazorpayFetchForTesting(null);

    // Correcting the name or withdrawing invite consent replaces the attempt, so the ledger matches what was paid.
    const terms = fakeRazorpay();
    terms.setClock(Math.floor(Date.now() / 1000));
    const opted = await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart({ name: 'Bne', invite: true }));
    const corrected = await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart({ name: 'Ben', invite: false }));
    assert.notEqual(corrected.subscriptionId, opted.subscriptionId);
    assert.deepEqual(terms.cancels, [opted.subscriptionId]);
    assert.deepEqual([terms.creates[1]!.notes.name, terms.creates[1]!.notes.invite], ['Ben', 'no']);
  } finally {
    setRazorpayFetchForTesting(null);
  }
});

test('another browser with the shared link cannot resume or cancel a tester\'s open checkout', async () => {
  const { getGatewayTestConfig, startGatewayTest } = await import('../server/utils/billing/gatewayTest');
  const config = getGatewayTestConfig(gatewayEnv(), 'staging')!;
  const link = gatewayLink();
  const razorpay = fakeRazorpay();
  razorpay.setClock(Math.floor(Date.now() / 1000));
  try {
    const mine = await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart());
    for (const change of [{}, { renewal: true }, { currency: 'USD', phone: '+14155550132' }]) {
      assert.equal(await gatewayStatus(() => startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart({ session: 'someone-else-00001', ...change }))), 409);
    }
    assert.deepEqual([razorpay.creates.length, razorpay.cancels], [1, []], 'the first browser\'s checkout is untouched');
    assert.equal((await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart())).subscriptionId, mine.subscriptionId, 'its own browser still resumes it');
  } finally {
    setRazorpayFetchForTesting(null);
  }
});

test('a link admits at most its cap of paying testers; unpaid attempts and other links do not count', async () => {
  const { getGatewayTestConfig, startGatewayTest, gatewayTestOffer } = await import('../server/utils/billing/gatewayTest');
  const config = getGatewayTestConfig(gatewayEnv(), 'staging')!;
  const link = gatewayLink({ cap: 2 });
  const razorpay = fakeRazorpay();
  razorpay.setClock(Math.floor(Date.now() / 1000));
  const pay = (id: string) => { const item = razorpay.subscriptions.find(entry => entry.id === id)!; item.status = 'active'; item.paid_count = 1; };
  try {
    const a = await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart({ email: 'a@example.com' }));
    const b = await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart({ email: 'b@example.com' }));
    await startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart({ email: 'c@example.com' }));
    pay(a.subscriptionId);
    const elsewhere = await startGatewayTest(gatewayEvent('GB'), config, gatewayLink({ id: 'campaign-00002' }), gatewayStart({ email: 'd@example.com' }));
    pay(elsewhere.subscriptionId);
    assert.equal((await gatewayTestOffer(gatewayEvent('GB'), config, link)).full, false, 'one paid here; unpaid and other-link payments do not count');
    pay(b.subscriptionId);
    assert.equal((await gatewayTestOffer(gatewayEvent('GB'), config, link)).full, true);
    const created = razorpay.creates.length;
    assert.equal(await gatewayStatus(() => startGatewayTest(gatewayEvent('GB'), config, link, gatewayStart({ email: 'e@example.com' }))), 409, 'a new tester is turned away');
    assert.equal(razorpay.creates.length, created, 'nothing is created once full');
  } finally {
    setRazorpayFetchForTesting(null);
  }
});

test('gateway test refunds settle only on processed refunds; failed refunds retry under a new key, unclear ones under the same', async () => {
  const { refundStanding } = await import('../server/utils/billing/gatewayTestLedger');
  const payment = { id: 'pay_gw1', status: 'captured', amountMinor: 100 };
  assert.deepEqual(refundStanding(payment, []), { state: 'owed', dueMinor: 100, refundKey: 'gwt-pay_gw1-0' });
  assert.deepEqual(refundStanding(payment, [{ id: 'rfnd_1', amountMinor: 100, status: 'pending' }]), { state: 'processing', pendingMinor: 100 }, 'pending is not finished');
  assert.deepEqual(refundStanding(payment, [{ id: 'rfnd_1', amountMinor: 100, status: 'failed' }]), { state: 'owed', dueMinor: 100, refundKey: 'gwt-pay_gw1-1' }, 'a failed refund is retried under a new key');
  assert.deepEqual(refundStanding({ ...payment, status: 'refunded' }, [{ id: 'rfnd_1', amountMinor: 100, status: 'processed' }]), { state: 'settled' });
  assert.deepEqual(refundStanding({ ...payment, status: 'authorized' }, []), { state: 'capturable' }, 'a late capture keeps cleanup open');
  assert.deepEqual(refundStanding({ ...payment, status: 'failed' }, []), { state: 'not_charged' });
  assert.deepEqual(refundStanding(payment, [{ id: 'rfnd_1', amountMinor: 40, status: 'processed' }]), { state: 'owed', dueMinor: 60, refundKey: 'gwt-pay_gw1-0' });
});

test('finish leaves a renewal tester running until the weekly renewal and its retries are over', async () => {
  const { renewalDueUntil, GATEWAY_RENEWAL_WINDOW_SECONDS } = await import('../server/utils/billing/gatewayTestLedger');
  const day = 86400;
  const joined = 1_800_000_000;
  const renewing = { status: 'active', paidCount: 1, createdAt: joined, notes: { cohort: 'renewal' } };
  assert.equal(renewalDueUntil(renewing, joined + 7 * day), joined + GATEWAY_RENEWAL_WINDOW_SECONDS, 'a day-8 signup is still waiting at the day-15 renewal');
  assert.equal(renewalDueUntil({ ...renewing, status: 'pending' }, joined + 9 * day), joined + GATEWAY_RENEWAL_WINDOW_SECONDS, 'a failed renewal is being retried');
  assert.equal(renewalDueUntil(renewing, joined + 12 * day), null, 'retries are over');
  assert.equal(renewalDueUntil({ ...renewing, paidCount: 2 }, joined + day), null, 'already renewed');
  assert.equal(renewalDueUntil({ ...renewing, notes: { cohort: 'single' } }, joined + day), null);
  assert.equal(renewalDueUntil({ ...renewing, status: 'created', paidCount: 0 }, joined + day), null, 'never paid: cancel it');
  assert.equal(renewalDueUntil({ ...renewing, status: 'completed' }, joined + day), null);
});

test('replacing a failing web mandate is refused before any change when the refresh failed or Pro comes from elsewhere', async () => {
  const { replacementRefusal } = await import('../server/utils/billing/webPlans');
  const startedAt = Date.parse('2026-11-23T12:00:00.000Z');
  const web = { isActive: true, source: 'web' };
  const fresh = '2026-11-23T12:00:01.000Z';
  assert.equal(replacementRefusal({ lastVerifiedAt: fresh, subscriptions: [web] }, startedAt), null);
  assert.equal(replacementRefusal({ lastVerifiedAt: '2026-11-23T11:00:00.000Z', subscriptions: [web] }, startedAt)?.statusCode, 503, 'a failed refresh returns cached state');
  assert.equal(replacementRefusal({ lastVerifiedAt: null, subscriptions: [web] }, startedAt)?.statusCode, 503);
  assert.equal(replacementRefusal({ lastVerifiedAt: fresh, subscriptions: [web, { isActive: true, source: 'promotional' }] }, startedAt)?.statusCode, 409, 'granted Pro');
  assert.equal(replacementRefusal({ lastVerifiedAt: fresh, subscriptions: [web, { isActive: true, source: 'apple' }] }, startedAt)?.statusCode, 409);
  assert.equal(replacementRefusal({ lastVerifiedAt: fresh, subscriptions: [web, { isActive: false, source: 'promotional' }] }, startedAt), null, 'an ended grant does not block');
});

test('the gateway test shows "paid" only for a signed payment on its own plans', async () => {
  const { getGatewayTestConfig, confirmGatewayTest } = await import('../server/utils/billing/gatewayTest');
  const config = getGatewayTestConfig(gatewayEnv(), 'staging')!;
  const sign = (pay: string, sub: string) => crypto.createHmac('sha256', 'gw-secret').update(`${pay}|${sub}`).digest('hex');
  const link = gatewayLink();
  let subscription: Record<string, unknown> = { status: 'active', plan_id: 'plan_gw_usd', notes: { purpose: 'gateway-test', link: link.id } };
  let payment = 'captured';
  setRazorpayFetchForTesting(async (url) => new Response(JSON.stringify(String(url).includes('/payments/') ? { status: payment } : subscription)));
  try {
    const input = { subscriptionId: 'sub_gwtest01', paymentId: 'pay_gwtest01', signature: sign('pay_gwtest01', 'sub_gwtest01') };
    assert.deepEqual(await confirmGatewayTest(config, link, input), { status: 'paid' });
    payment = 'authorized';
    assert.deepEqual(await confirmGatewayTest(config, link, input), { status: 'pending' });
    payment = 'failed';
    assert.deepEqual(await confirmGatewayTest(config, link, input), { status: 'failed' });
    await assert.rejects(confirmGatewayTest(config, link, { ...input, signature: sign('pay_other', 'sub_gwtest01') }), 'a signature for another payment');
    await assert.rejects(confirmGatewayTest(config, gatewayLink({ id: 'campaign-00002' }), input), 'another link\'s subscription');
    subscription = { status: 'active', plan_id: 'plan_usd_live_checkout', notes: { purpose: 'gateway-test', link: link.id } };
    await assert.rejects(confirmGatewayTest(config, link, input), 'a subscription on another plan');
    subscription = { status: 'active', plan_id: 'plan_gw_usd', notes: {} };
    await assert.rejects(confirmGatewayTest(config, link, input), 'a subscription this server did not create');
  } finally {
    setRazorpayFetchForTesting(null);
  }
});

test('the gateway test ledger lists every subscription on a plan across pages, and each payment with its refund state', async () => {
  const { listPlanSubscriptions, listSubscriptionPayments } = await import('../server/utils/billing/providers/razorpay');
  const config = { keyId: 'rzp_test_gw', keySecret: 's', webhookSecret: '', mode: 'test', plans: {} } as any;
  const skips: number[] = [];
  let troubled = 0;
  setRazorpayFetchForTesting(async (url) => {
    const parsed = new URL(String(url));
    if (parsed.pathname.endsWith('/subscriptions')) {
      const skip = Number(parsed.searchParams.get('skip'));
      skips.push(skip);
      // The second page is throttled once, then its body drops mid-read once.
      if (skip === 100 && troubled < 2) {
        troubled += 1;
        return troubled === 1
          ? new Response(JSON.stringify({ error: { description: 'Too many requests' } }), { status: 429 })
          : new Response(new ReadableStream({ start: controller => controller.error(new Error('connection reset')) }));
      }
      const size = skip === 0 ? 100 : 1;
      return new Response(JSON.stringify({ items: Array.from({ length: size }, (_, i) => ({ id: `sub_${skip + i}x`, plan_id: i === 0 && skip === 100 ? 'plan_other' : 'plan_gw', status: 'active', notes: { purpose: 'gateway-test' } })) }));
    }
    if (parsed.pathname.endsWith('/invoices')) return new Response(JSON.stringify({ items: [{ payment_id: 'pay_a' }, { payment_id: 'pay_a' }, { payment_id: null }] }));
    return new Response(JSON.stringify({ status: 'captured', amount: 100, amount_refunded: 40, currency: 'usd', method: 'card', email: 'a@example.com' }));
  });
  try {
    const subscriptions = await listPlanSubscriptions(config, 'plan_gw');
    assert.deepEqual(skips, [0, 100, 100, 100], 'pages until a short page; a throttled or cut-off page is retried where it failed');
    assert.equal(subscriptions.length, 100, 'another plan\'s subscription is dropped');
    assert.deepEqual(await listSubscriptionPayments(config, 'sub_1x'), [{ id: 'pay_a', status: 'captured', amountMinor: 100, refundedMinor: 40, currency: 'USD', method: 'card', email: 'a@example.com' }]);
  } finally {
    setRazorpayFetchForTesting(null);
  }
});
