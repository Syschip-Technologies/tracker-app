/** T0053 payment gateway test (lib/domain/gatewayTest.ts): login-free token subscriptions on its own
 * Razorpay keys and plans, separate from web checkout. It records nothing in D1: its plans are used
 * for nothing else, so Razorpay (subscriptions per plan, their invoices and payments) is the whole
 * ledger, which scripts/gateway-test.mjs reads to refund and cancel. It grants no access.
 *
 * Invariants:
 * - Runs only on preview (billing environment 'staging') and local development, and only with every
 *   GATEWAY_TEST_* setting present; production refuses it here and at release (scripts/lib/release.mjs).
 * - Every request carries the signed, unexpired shared link (gatewayTestToken.ts); anything else
 *   answers 404, exactly like the feature being off. Testers identify themselves on the page.
 * - The charge is bounded at creation, not by cleanup: each plan must bill exactly GATEWAY_TEST_PRICES,
 *   once a month (GATEWAY_TEST_PLAN_*, 1 charge) or, for a tester who ticked the renewal box, once a
 *   week (GATEWAY_TEST_RENEWAL_PLAN_*, 2 charges, so the renewal comes 7 days later). The page states
 *   which before Pay; the renewal box shows only for currencies with a weekly plan.
 * - At most one subscription per tester (email, across every link) can be paid. Razorpay is the record
 *   (notes.tester, a keyed hash of the email): a start refuses once anything was paid, resumes the
 *   tester's unpaid attempt when nothing changed (currency, renewal, name, invite consent), and otherwise
 *   replaces it only after Razorpay confirms the cancel and a re-read shows no charge landed meanwhile.
 *   After creating, it re-lists every attempt of the tester (cancelled ones included) and backs out if
 *   any was paid. Concurrent starts converge: each creator keeps only the oldest live attempt,
 *   cancelling its own before its id ever reaches a browser. A charge still in flight on a cancelled
 *   attempt is not visible to these checks; it is caught and refunded by `finish`, like every charge.
 * - An unpaid attempt belongs to the browser that opened it (notes.session, a keyed hash of a random
 *   id the page keeps): another browser entering the same email cannot resume or cancel it, and is
 *   told to finish there or wait until its payment window closes.
 * - A link admits at most its cap of paying testers. The cap is soft: it counts testers who have paid
 *   or authorised, so starts already in flight when it fills can still pay (all refunded alike).
 * - "Paid" is shown only for a payment Razorpay signed for a subscription on a gateway-test plan
 *   started from this link. */
import { createError, type H3Event } from 'h3';
import { GATEWAY_TEST_PRICES, gatewayPlanMatches, type GatewayTestConfirmed, type GatewayTestOffer, type GatewayTestStart, type GatewayTestStarted } from '~~/lib/domain/gatewayTest';
import { razorpayContact, WEB_CURRENCY_CODES, webCurrenciesFor, type WebCurrencyCode } from '~~/lib/domain/webBilling';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { runtimeEnv } from '~~/server/utils/runtimeEnv';
import * as razorpay from './providers/razorpay';
import { gatewaySessionKey, gatewayTesterKey, readGatewayTestToken, type GatewayTestLink } from './gatewayTestToken';
import { connectionCountryRaw, requestCountry } from './visitorCountry';

/** How long a started test checkout can be paid (Razorpay refuses it afterwards). */
const CHECKOUT_TTL_SECONDS = 2 * 60 * 60;
const ALLOWED_ENVIRONMENTS = new Set(['staging', 'development', 'test']);

export interface GatewayTestConfig {
  linkSecret: string;
  razorpay: Parameters<typeof razorpay.createSubscription>[0];
  /** Monthly token plans (one charge). */
  plans: Partial<Record<WebCurrencyCode, string>>;
  /** Weekly token plans for testers who also test a renewal (two charges, 7 days apart). */
  renewalPlans: Partial<Record<WebCurrencyCode, string>>;
}

/** Every gateway-test plan id: the whole ledger the refund script and the per-tester checks read. */
export const gatewayPlanIds = (config: Pick<GatewayTestConfig, 'plans' | 'renewalPlans'>) =>
  [...new Set([...Object.values(config.plans), ...Object.values(config.renewalPlans)])] as string[];

export function getGatewayTestConfig(env: (name: string) => string = runtimeEnv, environment = getBillingConfig().environment): GatewayTestConfig | null {
  if (!ALLOWED_ENVIRONMENTS.has(environment)) return null;
  const keyId = env('GATEWAY_TEST_RAZORPAY_KEY_ID');
  const keySecret = env('GATEWAY_TEST_RAZORPAY_KEY_SECRET');
  const linkSecret = env('GATEWAY_TEST_LINK_SECRET');
  if (!/^rzp_(test|live)_/.test(keyId) || !keySecret || linkSecret.length < 32) return null;
  const plans: Partial<Record<WebCurrencyCode, string>> = {};
  const renewalPlans: Partial<Record<WebCurrencyCode, string>> = {};
  for (const currency of WEB_CURRENCY_CODES) {
    const plan = env(`GATEWAY_TEST_PLAN_${currency}`);
    if (plan) plans[currency] = plan;
    const renewalPlan = env(`GATEWAY_TEST_RENEWAL_PLAN_${currency}`);
    if (plan && renewalPlan) renewalPlans[currency] = renewalPlan;
  }
  if (!plans.USD) return null;
  const empty = { monthly: '', annual: '' };
  return {
    linkSecret,
    plans,
    renewalPlans,
    razorpay: {
      keyId, keySecret, webhookSecret: '', mode: keyId.startsWith('rzp_live_') ? 'live' : 'test',
      plans: { USD: empty, INR: empty, EUR: empty, GBP: empty, CAD: empty, AUD: empty }
    }
  };
}

/** The config and link for a valid token; 404 otherwise (410 for a genuine but expired one). */
export function requireGatewayTest(token: unknown, config = getGatewayTestConfig()): { config: GatewayTestConfig; link: GatewayTestLink } {
  const link = config ? readGatewayTestToken(config.linkSecret, token) : null;
  if (link === 'expired') throw createError({ statusCode: 410, statusMessage: 'This link has expired. Ask for a new one.' });
  if (!config || !link) throw createError({ statusCode: 404, statusMessage: 'Not found' });
  return { config, link };
}

/** Local currency first, then USD, among the currencies that have a gateway-test plan. */
export function gatewayTestCurrencies(event: H3Event, config: GatewayTestConfig) {
  return webCurrenciesFor(connectionCountryRaw(event), import.meta.dev === true).filter(currency => Boolean(config.plans[currency]));
}

const TERMINAL = new Set(['cancelled', 'completed', 'expired']);
/** A mandate was set up or a charge made: the tester has used their turn. */
const USED = new Set(['authenticated', 'active', 'pending', 'halted', 'paused']);
type Attempt = Awaited<ReturnType<typeof razorpay.listPlansSubscriptions>>[number];
const used = (attempt: Attempt) => attempt.paidCount > 0 || USED.has(attempt.status);

/** A Razorpay read, repeated after a rate limit (429), a 5xx or a network error: reads are safe to
 * repeat, and a tester should not see "could not start" for a moment's throttling. */
async function retryRead<T>(read: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await read();
    } catch (error) {
      if (!(error instanceof razorpay.RazorpayError) || !error.retryable || attempt >= 3) throw error;
      await new Promise(resolve => setTimeout(resolve, 500 * 3 ** (attempt - 1)));
    }
  }
}

/** Every gateway-test subscription across the gateway-test plans, oldest first. */
async function gatewayAttempts(config: GatewayTestConfig): Promise<Attempt[]> {
  const attempts = await retryRead(() => razorpay.listPlansSubscriptions(config.razorpay, gatewayPlanIds(config)));
  return attempts.filter(attempt => attempt.notes.purpose === 'gateway-test')
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

/** Testers who have paid (or authorised a mandate) on this link. */
const payingTesters = (attempts: Attempt[], link: GatewayTestLink) =>
  new Set(attempts.filter(attempt => attempt.notes.link === link.id && used(attempt)).map(attempt => attempt.notes.tester)).size;

export async function gatewayTestOffer(event: H3Event, config: GatewayTestConfig, link: GatewayTestLink): Promise<GatewayTestOffer> {
  const currencies = gatewayTestCurrencies(event, config);
  const full = await gatewayAttempts(config).then(attempts => payingTesters(attempts, link) >= link.cap).catch(() => false);
  return {
    currencies,
    suggestedCountry: requestCountry(event),
    prices: Object.fromEntries(currencies.map(currency => [currency, GATEWAY_TEST_PRICES[currency]])),
    renewalCurrencies: currencies.filter(currency => Boolean(config.renewalPlans[currency])),
    full
  };
}

const alreadyUsed = () => createError({ statusCode: 409, statusMessage: 'This email has already been used to pay. Thank you! If something looks wrong, contact the person who sent you the link.' });
const testFull = () => createError({ statusCode: 409, statusMessage: 'This test is full. Thank you for helping!' });
const openElsewhere = () => createError({ statusCode: 409, statusMessage: 'A payment for this email is already open in another browser. Finish it there, or try again in two hours.' });
const otherTab = () => createError({ statusCode: 409, statusMessage: 'This payment is already open in another tab or window. Finish there, or close it and try again in a few minutes.' });

export async function startGatewayTest(event: H3Event, config: GatewayTestConfig, link: GatewayTestLink, input: GatewayTestStart): Promise<GatewayTestStarted> {
  if (!gatewayTestCurrencies(event, config).includes(input.currency)) {
    throw createError({ statusCode: 400, statusMessage: 'That currency is not offered where you are. Refresh and choose again.' });
  }
  const contact = razorpayContact(input.currency, input.phone);
  if (!contact) {
    throw createError({ statusCode: 400, statusMessage: input.currency === 'INR' ? 'Enter an Indian mobile number.' : 'Enter a valid mobile number with its country code.' });
  }
  const planId = (input.renewal ? config.renewalPlans : config.plans)[input.currency];
  if (!planId) throw createError({ statusCode: 400, statusMessage: 'The renewal test is not offered in this currency. Untick it or choose another currency.' });
  const tester = gatewayTesterKey(config.linkSecret, input.email);
  const session = gatewaySessionKey(config.linkSecret, input.session);
  const cohort = input.renewal ? 'renewal' : 'single';
  const invite = input.invite ? 'yes' : 'no';
  // Everything written at creation: any change replaces the attempt, so the ledger and invite export match what was paid.
  const sameTerms = (attempt: Attempt) => attempt.planId === planId && attempt.notes.link === link.id && attempt.notes.cohort === cohort
    && attempt.notes.name === input.name && attempt.notes.invite === invite;
  /** Cancels an unpaid attempt, then re-reads it: a charge that landed meanwhile means the tester has paid. */
  const endUnpaid = async (id: string) => {
    await razorpay.cancelSubscription(config.razorpay, id);
    const facts = await razorpay.fetchSubscriptionFacts(config.razorpay, id);
    if (!facts) throw Object.assign(new Error('gateway_attempt_unreadable'), { code: 'gateway_attempt_unreadable' });
    if (facts.paidCount > 0) throw alreadyUsed();
    const charged = new Set(['authorized', 'captured', 'refunded']);
    if ((await razorpay.listSubscriptionPayments(config.razorpay, id)).some(payment => charged.has(payment.status))) throw alreadyUsed();
  };
  const started = (subscriptionId: string): GatewayTestStarted => ({ keyId: config.razorpay.keyId, subscriptionId, prefill: { email: input.email, contact } });
  try {
    const plan = await retryRead(() => razorpay.fetchPlan(config.razorpay, planId));
    if (!gatewayPlanMatches(plan, input.currency, input.renewal)) {
      console.error('[gateway-test] plan_mismatch', { currency: input.currency });
      throw createError({ statusCode: 503, statusMessage: 'This test is not available right now.' });
    }
    const attempts = await gatewayAttempts(config);
    const mine = attempts.filter(attempt => attempt.notes.tester === tester);
    if (mine.some(used)) throw alreadyUsed();
    if (payingTesters(attempts, link) >= link.cap) throw testFull();
    const unpaid = mine.filter(attempt => attempt.status === 'created');
    // Resume only while comfortably inside its payment window (Razorpay refuses it after expire_by).
    const fresh = (createdAt: number) => createdAt + CHECKOUT_TTL_SECONDS - 10 * 60 > Date.now() / 1000;
    if (unpaid.some(attempt => attempt.notes.session !== session && fresh(attempt.createdAt))) throw openElsewhere();
    const resumable = unpaid.find(attempt => sameTerms(attempt) && fresh(attempt.createdAt));
    if (resumable) return started(resumable.id);
    // Anything else of this tester's that is unpaid ends first (this browser's, or past its window).
    for (const attempt of unpaid) await endUnpaid(attempt.id);
    const created = await razorpay.createSubscription(config.razorpay, {
      planId,
      cadence: 'monthly',
      totalCount: input.renewal ? 2 : 1,
      expireBy: Math.floor(Date.now() / 1000) + CHECKOUT_TTL_SECONDS,
      environment: 'gateway-test',
      notes: { purpose: 'gateway-test', link: link.id, tester, session, name: input.name, cohort, invite }
    });
    const after = (await gatewayAttempts(config)).filter(attempt => attempt.notes.tester === tester);
    if (after.some(attempt => attempt.id !== created.providerRef && used(attempt))) {
      await razorpay.cancelSubscription(config.razorpay, created.providerRef);
      throw alreadyUsed();
    }
    const oldest = after.filter(attempt => !TERMINAL.has(attempt.status))[0];
    if (oldest && oldest.id !== created.providerRef) {
      await razorpay.cancelSubscription(config.razorpay, created.providerRef);
      if (oldest.notes.session !== session) throw openElsewhere();
      if (!sameTerms(oldest)) throw otherTab();
      return started(oldest.id);
    }
    console.info('[gateway-test] started', { currency: input.currency, cohort });
    return started(created.providerRef);
  } catch (error) {
    if ((error as { statusCode?: number })?.statusCode) throw error;
    console.error('[gateway-test] start_failed', { code: (error as { code?: string })?.code ?? 'unknown' });
    throw createError({ statusCode: 502, statusMessage: 'The payment could not start. Try again in a minute.' });
  }
}

/** Checks the checkout's signature (Razorpay's proof this payment is for this subscription), that the
 * subscription is a gateway-test one from this link on a configured plan, and whether the charge is captured yet.
 * Informational for the tester only: nothing is granted or stored. */
export async function confirmGatewayTest(config: GatewayTestConfig, link: GatewayTestLink, input: { subscriptionId: string; paymentId: string; signature: string }): Promise<GatewayTestConfirmed> {
  if (!razorpay.verifyCheckoutSignature(input.paymentId, input.subscriptionId, input.signature, config.razorpay.keySecret)) {
    throw createError({ statusCode: 400, statusMessage: 'This payment could not be verified.' });
  }
  const unverified = () => createError({ statusCode: 400, statusMessage: 'This payment could not be verified.' });
  try {
    const facts = await razorpay.fetchSubscriptionFacts(config.razorpay, input.subscriptionId);
    if (!facts || facts.notes.purpose !== 'gateway-test' || facts.notes.link !== link.id || !gatewayPlanIds(config).includes(facts.planId)) throw unverified();
    const payment = await razorpay.fetchPaymentStatus(config.razorpay, input.paymentId);
    const status = payment === 'captured' || payment === 'refunded' ? 'paid' : payment === 'failed' ? 'failed' : 'pending';
    console.info('[gateway-test] confirmed', { status, payment });
    return { status };
  } catch (error) {
    if ((error as { statusCode?: number })?.statusCode) throw error;
    // Razorpay unreachable: the signature proves Razorpay accepted the payment; capture is unconfirmed.
    return { status: 'pending' };
  }
}
