// T0053 payment gateway test ledger (server/utils/billing/gatewayTest.ts). Razorpay is the record,
// read per gateway-test plan. Mutating commands are dry runs unless --apply.
//   link [--renewal] [--days 14] [--label NAME] [--base URL]   a signed invitation link for one tester
//   report                              every gateway-test subscription and payment, per currency
//   refund [--apply]                    refund every captured payment not yet fully refunded
//   finish [--apply] [--keep sub_a,…]   end the test: cancel every renewable subscription (except kept
//                                       ones), re-read payments to catch a renewal in flight, refund all
//   invites                             emails of payers who asked for a launch invite (CSV)
// Before `finish`, remove GATEWAY_TEST_LINK_SECRET from preview so no new attempt can start.
// Keys, plans and the link secret come from GATEWAY_TEST_* in the env file (default .env.local);
// their values are never printed.
import { readFileSync } from 'node:fs';
import { WEB_CURRENCY_CODES } from '../lib/domain/webBilling';
import { GATEWAY_TEST_PRICES } from '../lib/domain/gatewayTest';
import * as rz from '../server/utils/billing/providers/razorpay';
import { createGatewayTestToken } from '../server/utils/billing/gatewayTestToken';

const args = process.argv.slice(2);
const command = args.find(arg => !arg.startsWith('--') && !args[args.indexOf(arg) - 1]?.startsWith('--')) ?? 'report';
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string) => { const index = args.indexOf(`--${name}`); return index >= 0 ? args[index + 1] : undefined; };
const apply = flag('apply');

const envFile = option('env-file') ?? '.env.local';
const env = Object.fromEntries(readFileSync(envFile, 'utf8').split('\n')
  .map(line => /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())).filter((m): m is RegExpExecArray => Boolean(m))
  .map(m => [m[1]!, m[2]!.replace(/^["']|["']$/g, '')]));

if (command === 'link') {
  const secret = env.GATEWAY_TEST_LINK_SECRET ?? '';
  if (secret.length < 32) throw new Error(`GATEWAY_TEST_LINK_SECRET (32+ characters) missing in ${envFile}`);
  const days = Number(option('days') ?? 14);
  if (!(days > 0 && days <= 60)) throw new Error('--days must be between 1 and 60');
  const token = createGatewayTestToken(secret, {
    cohort: flag('renewal') ? 'renewal' : 'single', expiresAt: Date.now() / 1000 + days * 86400, label: option('label') ?? ''
  });
  console.log(`${(option('base') ?? 'https://preview.allmydays.co').replace(/\/$/, '')}/pay-test#t=${token}`);
  process.exit(0);
}

const keyId = env.GATEWAY_TEST_RAZORPAY_KEY_ID ?? '';
const keySecret = env.GATEWAY_TEST_RAZORPAY_KEY_SECRET ?? '';
if (!/^rzp_(test|live)_/.test(keyId) || !keySecret) throw new Error(`GATEWAY_TEST_RAZORPAY_KEY_ID/SECRET missing in ${envFile}`);
const empty = { monthly: '', annual: '' };
const config = { keyId, keySecret, webhookSecret: '', mode: keyId.startsWith('rzp_live_') ? 'live' : 'test',
  plans: { USD: empty, INR: empty, EUR: empty, GBP: empty, CAD: empty, AUD: empty } } as Parameters<typeof rz.fetchPlan>[0];
const plans = WEB_CURRENCY_CODES.flatMap(currency => env[`GATEWAY_TEST_PLAN_${currency}`] ? [{ currency, planId: env[`GATEWAY_TEST_PLAN_${currency}`]! }] : []);
if (!plans.length) throw new Error(`No GATEWAY_TEST_PLAN_<CURRENCY> in ${envFile}`);
const planIds = new Set(plans.map(plan => plan.planId));
console.log(`Razorpay ${config.mode.toUpperCase()} mode, ${plans.length} gateway-test plans${['refund', 'finish'].includes(command) ? `, ${apply ? 'APPLYING' : 'dry run'}` : ''}`);

const TERMINAL = new Set(['cancelled', 'completed', 'expired']);

/** Razorpay rate-limits bursts (429) and has brief outages: retry retryable errors with backoff. */
async function withRetry<T>(call: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try { return await call(); }
    catch (error) {
      if (!(error as { retryable?: boolean }).retryable || attempt >= 6) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
    }
  }
}
const settled = (payment: rz.SubscriptionPayment) => payment.status === 'captured' || payment.status === 'refunded';

async function inventory() {
  const seen = new Set<string>();
  const rows = [];
  for (const { currency, planId } of plans) {
    const plan = await withRetry(() => rz.fetchPlan(config, planId));
    if (!rz.planMatches(plan, currency, 'monthly', GATEWAY_TEST_PRICES[currency])) throw new Error(`Plan for ${currency} does not bill ${GATEWAY_TEST_PRICES[currency]} monthly`);
    for (const subscription of await withRetry(() => rz.listPlanSubscriptions(config, planId))) {
      if (subscription.notes.purpose !== 'gateway-test' || seen.has(subscription.id)) continue;
      seen.add(subscription.id);
      rows.push({ currency, subscription, payments: await withRetry(() => rz.listSubscriptionPayments(config, subscription.id)) });
    }
  }
  return rows;
}

/** Re-reads the subscription right before changing it: it must still be a gateway-test one on our plans. */
async function stillOurs(id: string) {
  const facts = await withRetry(() => rz.fetchSubscriptionFacts(config, id));
  return facts && facts.notes.purpose === 'gateway-test' && planIds.has(facts.planId) ? facts : null;
}

let failures = 0;
async function refundAll(rows: Awaited<ReturnType<typeof inventory>>) {
  for (const { subscription, payments } of rows) {
    for (const payment of payments) {
      const due = payment.amountMinor - payment.refundedMinor;
      if (payment.status !== 'captured' || due <= 0) continue;
      console.log(`${apply ? 'refund' : 'would refund'} ${payment.id} (${subscription.id}) ${due} ${payment.currency}`);
      if (!apply) continue;
      if (!await stillOurs(subscription.id)) { failures += 1; console.error('  skipped: not a gateway-test subscription on these plans'); continue; }
      // One refund id per payment: a re-run, or a retry after an unclear answer, can never refund twice.
      try { await withRetry(() => rz.refundRazorpayPayment(config, { providerPaymentId: payment.id, refundId: `gwt-${payment.id}`, amountMinor: due })); }
      catch (error) { failures += 1; console.error(`  failed: ${(error as { code?: string }).code ?? error}`); }
    }
  }
}

const rows = await inventory();
if (command === 'report') {
  for (const { currency, subscription, payments } of rows) {
    console.log([subscription.id, currency, subscription.status, subscription.notes.cohort ?? '?', subscription.notes.label || '-',
      `invite=${subscription.notes.invite ?? 'no'}`,
      ...payments.filter(settled).map(p => `${p.id}:${p.method}:${p.amountMinor}${p.refundedMinor ? `(refunded ${p.refundedMinor})` : ''}`)].join('  '));
  }
  const payments = rows.flatMap(row => row.payments).filter(settled);
  const open = rows.filter(row => !TERMINAL.has(row.subscription.status)).length;
  console.log(`${rows.length} subscriptions (${open} not ended), ${payments.length} payments, ${payments.filter(p => p.refundedMinor < p.amountMinor).length} not fully refunded`);
} else if (command === 'refund') {
  await refundAll(rows);
} else if (command === 'finish') {
  const keep = new Set((option('keep') ?? '').split(',').map(id => id.trim()).filter(Boolean));
  for (const { subscription } of rows) {
    if (TERMINAL.has(subscription.status) || keep.has(subscription.id)) continue;
    console.log(`${apply ? 'cancel' : 'would cancel'} ${subscription.id} (${subscription.status})`);
    if (!apply) continue;
    if (!await stillOurs(subscription.id)) { failures += 1; console.error('  skipped: not a gateway-test subscription on these plans'); continue; }
    try { await withRetry(() => rz.cancelSubscription(config, subscription.id)); }
    catch (error) { failures += 1; console.error(`  failed: ${(error as { code?: string }).code ?? error}`); }
  }
  // A renewal may have been charged while cancelling: read the payments again before refunding.
  await refundAll(apply ? await inventory() : rows);
  if (apply) {
    const after = await inventory();
    const open = after.filter(row => !TERMINAL.has(row.subscription.status) && !keep.has(row.subscription.id));
    const unrefunded = after.flatMap(row => row.payments).filter(p => p.status === 'captured' && p.refundedMinor < p.amountMinor);
    console.log(`After: ${open.length} renewable subscriptions left, ${unrefunded.length} payments not fully refunded (refunds may still be processing)`);
    if (open.length) failures += 1;
  }
} else if (command === 'invites') {
  const emails = new Set(rows.filter(row => row.subscription.notes.invite === 'yes')
    .flatMap(row => row.payments.filter(settled).map(p => p.email))
    .filter((email): email is string => Boolean(email)));
  console.log(['email', ...[...emails].sort()].join('\n'));
} else {
  throw new Error(`Unknown command ${command}`);
}
if (failures) { console.error(`${failures} problems; re-run to retry (refunds are idempotent).`); process.exit(1); }
