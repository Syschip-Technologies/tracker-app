// T0053 payment gateway test ledger (server/utils/billing/gatewayTest.ts). Razorpay is the record,
// read per gateway-test plan. Mutating commands are dry runs unless --apply.
//   link [--days 14] [--cap 20] [--base URL]   the one short signed link every tester opens
//   report                              every gateway-test subscription (tester name, renewal or not) and payment
//   refund [--apply]                    refund every captured payment not yet fully refunded
//   finish [--apply] [--keep sub_a,…] [--force]   end the test: cancel every renewable subscription (except
//                                       kept ones, and renewal testers still inside their renewal window
//                                       unless --force), re-read payments to catch a renewal in flight, refund all
//   invites                             emails of payers who asked for a launch invite (CSV)
// Before `finish`, remove GATEWAY_TEST_LINK_SECRET from preview so no new attempt can start.
// Keys, plans and the link secret come from GATEWAY_TEST_* in the env file (default .env.local);
// their values are never printed.
import { readFileSync } from 'node:fs';
import { WEB_CURRENCY_CODES } from '../lib/domain/webBilling';
import { gatewayPlanMatches } from '../lib/domain/gatewayTest';
import * as rz from '../server/utils/billing/providers/razorpay';
import { createGatewayTestToken, readGatewayTestToken } from '../server/utils/billing/gatewayTestToken';
import { refundStanding, renewalDueUntil } from '../server/utils/billing/gatewayTestLedger';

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
  const token = createGatewayTestToken(secret, { expiresAt: Date.now() / 1000 + days * 86400, cap: Number(option('cap') ?? 20) });
  const link = readGatewayTestToken(secret, token);
  if (link && link !== 'expired') console.error(`link ${link.id} (notes.link), up to ${link.cap} testers, expires ${new Date(link.expiresAt * 1000).toISOString().slice(0, 16)}Z`);
  console.log(`${(option('base') ?? 'https://preview.allmydays.co').replace(/\/$/, '')}/pay-test#${token}`);
  process.exit(0);
}

const keyId = env.GATEWAY_TEST_RAZORPAY_KEY_ID ?? '';
const keySecret = env.GATEWAY_TEST_RAZORPAY_KEY_SECRET ?? '';
if (!/^rzp_(test|live)_/.test(keyId) || !keySecret) throw new Error(`GATEWAY_TEST_RAZORPAY_KEY_ID/SECRET missing in ${envFile}`);
const empty = { monthly: '', annual: '' };
const config = { keyId, keySecret, webhookSecret: '', mode: keyId.startsWith('rzp_live_') ? 'live' : 'test',
  plans: { USD: empty, INR: empty, EUR: empty, GBP: empty, CAD: empty, AUD: empty } } as Parameters<typeof rz.fetchPlan>[0];
// Monthly plans (one charge) and weekly renewal plans (two charges, 7 days apart).
const plans = WEB_CURRENCY_CODES.flatMap(currency => [false, true].flatMap((renewal) => {
  const planId = env[`GATEWAY_TEST_${renewal ? 'RENEWAL_' : ''}PLAN_${currency}`];
  return planId ? [{ currency, renewal, planId }] : [];
}));
if (!plans.length) throw new Error(`No GATEWAY_TEST_PLAN_<CURRENCY> in ${envFile}`);
// stderr, so `invites > file.csv` holds only the CSV.
console.error(`Razorpay ${config.mode.toUpperCase()} mode, ${plans.length} gateway-test plans${['refund', 'finish'].includes(command) ? `, ${apply ? 'APPLYING' : 'dry run'}` : ''}`);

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

let failures = 0;

// Each configured plan is checked against its slot; a wrong entry is reported (and fails the run) but
// never stops cleanup of the plans that did verify, e.g. a weekly slot pointing at a monthly plan.
const verified = new Map<string, string>();
for (const { currency, renewal, planId } of plans) {
  const plan = await withRetry(() => rz.fetchPlan(config, planId));
  if (gatewayPlanMatches(plan, currency, renewal)) verified.set(planId, currency);
  else { failures += 1; console.error(`GATEWAY_TEST_${renewal ? 'RENEWAL_' : ''}PLAN_${currency} does not bill the token price ${renewal ? 'weekly' : 'monthly'}; its subscriptions are only cleaned up if another slot verifies the same plan`); }
}
const planIds = new Set(verified.keys());

async function inventory() {
  const seen = new Set<string>();
  const rows = [];
  for (const [planId, currency] of verified) {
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

const standing = async (payment: rz.SubscriptionPayment) => refundStanding(payment, await withRetry(() => rz.listPaymentRefunds(config, payment.id)));

async function refundAll(rows: Awaited<ReturnType<typeof inventory>>) {
  for (const { subscription, payments } of rows) {
    for (const payment of payments) {
      const position = await standing(payment);
      if (position.state !== 'owed') continue;
      console.log(`${apply ? 'refund' : 'would refund'} ${payment.id} (${subscription.id}) ${position.dueMinor} ${payment.currency}`);
      if (!apply) continue;
      if (!await stillOurs(subscription.id)) { failures += 1; console.error('  skipped: not a gateway-test subscription on these plans'); continue; }
      try { await withRetry(() => rz.refundRazorpayPayment(config, { providerPaymentId: payment.id, refundId: position.refundKey, amountMinor: position.dueMinor })); }
      catch (error) { failures += 1; console.error(`  failed: ${(error as { code?: string }).code ?? error}`); }
    }
  }
}

/** Whether the test owes nothing: no renewable subscription, no capturable payment and every
 * captured amount covered by processed refunds. Prints what is outstanding. */
async function settledUp(rows: Awaited<ReturnType<typeof inventory>>, keep: Set<string>) {
  const counts = { renewable: 0, capturable: 0, processing: 0, owed: 0 };
  for (const { subscription, payments } of rows) {
    if (!TERMINAL.has(subscription.status) && !keep.has(subscription.id)) counts.renewable += 1;
    for (const payment of payments) {
      const { state } = await standing(payment);
      if (state === 'capturable' || state === 'processing' || state === 'owed') counts[state] += 1;
    }
  }
  console.log(`Outstanding: ${counts.renewable} renewable subscriptions, ${counts.capturable} payments still capturable, ${counts.processing} refunds processing, ${counts.owed} payments owed a refund`);
  return Object.values(counts).every(count => count === 0);
}

const rows = await inventory();
if (command === 'report') {
  for (const { currency, subscription, payments } of rows) {
    console.log([subscription.id, currency, subscription.status, subscription.notes.name || subscription.notes.label || '-', subscription.notes.cohort ?? '?',
      `invite=${subscription.notes.invite ?? 'no'}`,
      ...payments.map(p => `${p.id}:${p.method}:${p.status}:${p.amountMinor}${p.refundedMinor ? `(refunded ${p.refundedMinor})` : ''}`)].join('  '));
  }
  console.log(`${rows.length} subscriptions, ${rows.flatMap(row => row.payments).length} payments`);
  await settledUp(rows, new Set());
} else if (command === 'refund') {
  await refundAll(rows);
} else if (command === 'finish') {
  const keep = new Set((option('keep') ?? '').split(',').map(id => id.trim()).filter(Boolean));
  for (const { subscription } of rows) {
    if (TERMINAL.has(subscription.status) || keep.has(subscription.id)) continue;
    const due = flag('force') ? null : renewalDueUntil(subscription);
    if (due) {
      console.log(`wait ${subscription.id} (${subscription.notes.name || '-'}): renewal test runs until ${new Date(due * 1000).toISOString().slice(0, 16)}Z; re-run after that, or --force`);
      continue;
    }
    console.log(`${apply ? 'cancel' : 'would cancel'} ${subscription.id} (${subscription.status})`);
    if (!apply) continue;
    if (!await stillOurs(subscription.id)) { failures += 1; console.error('  skipped: not a gateway-test subscription on these plans'); continue; }
    try { await withRetry(() => rz.cancelSubscription(config, subscription.id)); }
    catch (error) { failures += 1; console.error(`  failed: ${(error as { code?: string }).code ?? error}`); }
  }
  // A renewal may have been charged while cancelling: read the payments again before refunding.
  await refundAll(apply ? await inventory() : rows);
  if (apply && !await settledUp(await inventory(), keep)) {
    console.error('Not finished: re-run `finish --apply` later (pending refunds settle in a few days; a capturable payment settles or is auto-refunded).');
    failures += 1;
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
