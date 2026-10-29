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
import { processRcOutbox, setWebProviderGatewayForTesting, syncWebSubscription } from '../server/utils/billing/webSync';
import { setRevenueCatExternalFetchForTesting } from '../server/utils/billing/revenueCatExternal';
import { disputeOutcome, normalizePayments, verifyWebhook } from '../server/utils/billing/providers/cashfree';
import crypto from 'node:crypto';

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
