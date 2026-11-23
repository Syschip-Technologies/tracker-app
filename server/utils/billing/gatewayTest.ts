/** T0053 payment gateway test (lib/domain/gatewayTest.ts): login-free token subscriptions on its own
 * Razorpay keys and plans, separate from web checkout. It records nothing in D1: its plans are used
 * for nothing else, so Razorpay (subscriptions per plan, their invoices and payments) is the whole
 * ledger, which scripts/gateway-test.mjs reads to refund and cancel. It grants no access.
 *
 * Invariants:
 * - Runs only on preview (billing environment 'staging') and local development, and only with every
 *   GATEWAY_TEST_* setting present; production refuses it here and at release (scripts/lib/release.mjs).
 * - Every request carries a signed, unexpired per-tester invitation (gatewayTestToken.ts); anything
 *   else answers 404, exactly like the feature being off.
 * - The charge is bounded at creation, not by cleanup: each plan must bill exactly
 *   GATEWAY_TEST_PRICES once a month, and the subscription allows 1 charge (2 for the renewal cohort).
 * - At most one subscription per invitation can be paid. Razorpay is the record (notes.invitation):
 *   a start resumes the invitation's unpaid attempt, refuses once anything was paid, and replaces
 *   an unpaid attempt in another currency only after Razorpay confirms it cancelled. Concurrent
 *   starts converge: each creator re-lists and keeps only the oldest live attempt, cancelling its
 *   own before its id ever reaches a browser.
 * - "Paid" is shown only for a payment Razorpay signed for a subscription on a gateway-test plan
 *   created by this server. */
import { createError, type H3Event } from 'h3';
import { GATEWAY_TEST_PRICES, type GatewayTestConfirmed, type GatewayTestOffer, type GatewayTestStart, type GatewayTestStarted } from '~~/lib/domain/gatewayTest';
import { razorpayContact, WEB_CURRENCY_CODES, webCurrenciesFor, type WebCurrencyCode } from '~~/lib/domain/webBilling';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { runtimeEnv } from '~~/server/utils/runtimeEnv';
import * as razorpay from './providers/razorpay';
import { readGatewayTestToken, type GatewayTestInvite } from './gatewayTestToken';
import { connectionCountryRaw, requestCountry } from './visitorCountry';

/** How long a started test checkout can be paid (Razorpay refuses it afterwards). */
const CHECKOUT_TTL_SECONDS = 2 * 60 * 60;
const ALLOWED_ENVIRONMENTS = new Set(['staging', 'development', 'test']);

export interface GatewayTestConfig {
  linkSecret: string;
  razorpay: Parameters<typeof razorpay.createSubscription>[0];
  plans: Partial<Record<WebCurrencyCode, string>>;
}

export function getGatewayTestConfig(env: (name: string) => string = runtimeEnv, environment = getBillingConfig().environment): GatewayTestConfig | null {
  if (!ALLOWED_ENVIRONMENTS.has(environment)) return null;
  const keyId = env('GATEWAY_TEST_RAZORPAY_KEY_ID');
  const keySecret = env('GATEWAY_TEST_RAZORPAY_KEY_SECRET');
  const linkSecret = env('GATEWAY_TEST_LINK_SECRET');
  if (!/^rzp_(test|live)_/.test(keyId) || !keySecret || linkSecret.length < 32) return null;
  const plans: Partial<Record<WebCurrencyCode, string>> = {};
  for (const currency of WEB_CURRENCY_CODES) {
    const plan = env(`GATEWAY_TEST_PLAN_${currency}`);
    if (plan) plans[currency] = plan;
  }
  if (!plans.USD) return null;
  const empty = { monthly: '', annual: '' };
  return {
    linkSecret,
    plans,
    razorpay: {
      keyId, keySecret, webhookSecret: '', mode: keyId.startsWith('rzp_live_') ? 'live' : 'test',
      plans: { USD: empty, INR: empty, EUR: empty, GBP: empty, CAD: empty, AUD: empty }
    }
  };
}

/** The config and invitation for a valid token; 404 otherwise (410 for a genuine but expired one). */
export function requireGatewayTest(token: unknown, config = getGatewayTestConfig()): { config: GatewayTestConfig; invite: GatewayTestInvite } {
  const invite = config ? readGatewayTestToken(config.linkSecret, token) : null;
  if (invite === 'expired') throw createError({ statusCode: 410, statusMessage: 'This link has expired. Ask for a new one.' });
  if (!config || !invite) throw createError({ statusCode: 404, statusMessage: 'Not found' });
  return { config, invite };
}

/** Local currency first, then USD, among the currencies that have a gateway-test plan. */
export function gatewayTestCurrencies(event: H3Event, config: GatewayTestConfig) {
  return webCurrenciesFor(connectionCountryRaw(event), import.meta.dev === true).filter(currency => Boolean(config.plans[currency]));
}

const chargesFor = (invite: GatewayTestInvite) => invite.cohort === 'renewal' ? 2 : 1;

export function gatewayTestOffer(event: H3Event, config: GatewayTestConfig, invite: GatewayTestInvite): GatewayTestOffer {
  const currencies = gatewayTestCurrencies(event, config);
  return {
    currencies,
    suggestedCountry: requestCountry(event),
    prices: Object.fromEntries(currencies.map(currency => [currency, GATEWAY_TEST_PRICES[currency]])),
    charges: chargesFor(invite)
  };
}

const TERMINAL = new Set(['cancelled', 'completed', 'expired']);
/** A mandate was set up or a charge made: the invitation has been used. */
const USED = new Set(['authenticated', 'active', 'pending', 'halted', 'paused']);

/** The invitation's attempts across every gateway-test plan, oldest first. */
async function invitationAttempts(config: GatewayTestConfig, invitationId: string) {
  const attempts = [];
  for (const planId of new Set(Object.values(config.plans))) {
    for (const subscription of await razorpay.listPlanSubscriptions(config.razorpay, planId!)) {
      if (subscription.notes.purpose === 'gateway-test' && subscription.notes.invitation === invitationId) attempts.push({ ...subscription, planId: planId! });
    }
  }
  return attempts.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

const alreadyUsed = () => createError({ statusCode: 409, statusMessage: 'This link has already been used to pay. Thank you! If something looks wrong, contact the person who sent it.' });

export async function startGatewayTest(event: H3Event, config: GatewayTestConfig, invite: GatewayTestInvite, input: GatewayTestStart): Promise<GatewayTestStarted> {
  if (!gatewayTestCurrencies(event, config).includes(input.currency)) {
    throw createError({ statusCode: 400, statusMessage: 'That currency is not offered where you are. Refresh and choose again.' });
  }
  const contact = razorpayContact(input.currency, input.phone);
  if (!contact) {
    throw createError({ statusCode: 400, statusMessage: input.currency === 'INR' ? 'Enter an Indian mobile number.' : 'Enter a valid mobile number with its country code.' });
  }
  const planId = config.plans[input.currency]!;
  const started = (subscriptionId: string): GatewayTestStarted => ({ keyId: config.razorpay.keyId, subscriptionId, prefill: { email: input.email, contact } });
  try {
    const plan = await razorpay.fetchPlan(config.razorpay, planId);
    if (!razorpay.planMatches(plan, input.currency, 'monthly', GATEWAY_TEST_PRICES[input.currency])) {
      console.error('[gateway-test] plan_mismatch', { currency: input.currency });
      throw createError({ statusCode: 503, statusMessage: 'This test is not available right now.' });
    }
    const attempts = await invitationAttempts(config, invite.id);
    if (attempts.some(attempt => attempt.paidCount > 0 || USED.has(attempt.status))) throw alreadyUsed();
    const unpaid = attempts.filter(attempt => attempt.status === 'created');
    // Resume only while comfortably inside its payment window (Razorpay refuses it after expire_by).
    const fresh = (createdAt: number) => createdAt + CHECKOUT_TTL_SECONDS - 10 * 60 > Date.now() / 1000;
    const resumable = unpaid.find(attempt => attempt.planId === planId && fresh(attempt.createdAt));
    if (resumable) return started(resumable.id);
    // Another currency's unpaid attempt ends first; cancelSubscription throws unless Razorpay confirms it.
    for (const attempt of unpaid) await razorpay.cancelSubscription(config.razorpay, attempt.id);
    const created = await razorpay.createSubscription(config.razorpay, {
      planId,
      cadence: 'monthly',
      totalCount: chargesFor(invite),
      expireBy: Math.floor(Date.now() / 1000) + CHECKOUT_TTL_SECONDS,
      environment: 'gateway-test',
      notes: { purpose: 'gateway-test', invitation: invite.id, cohort: invite.cohort, label: invite.label, invite: input.invite ? 'yes' : 'no' }
    });
    const live = (await invitationAttempts(config, invite.id)).filter(attempt => !TERMINAL.has(attempt.status));
    const oldest = live[0];
    if (oldest && oldest.id !== created.providerRef) {
      await razorpay.cancelSubscription(config.razorpay, created.providerRef);
      if (oldest.paidCount > 0 || USED.has(oldest.status)) throw alreadyUsed();
      if (oldest.planId !== planId) throw createError({ statusCode: 409, statusMessage: 'This link is already open in another tab or window. Finish there, or close it and try again in a few minutes.' });
      return started(oldest.id);
    }
    console.info('[gateway-test] started', { currency: input.currency, cohort: invite.cohort });
    return started(created.providerRef);
  } catch (error) {
    if ((error as { statusCode?: number })?.statusCode) throw error;
    console.error('[gateway-test] start_failed', { code: (error as { code?: string })?.code ?? 'unknown' });
    throw createError({ statusCode: 502, statusMessage: 'The payment could not start. Try again in a minute.' });
  }
}

/** Checks the checkout's signature (Razorpay's proof this payment is for this subscription), that the
 * subscription is a gateway-test one on a configured plan, and whether the charge is captured yet.
 * Informational for the tester only: nothing is granted or stored. */
export async function confirmGatewayTest(config: GatewayTestConfig, invite: GatewayTestInvite, input: { subscriptionId: string; paymentId: string; signature: string }): Promise<GatewayTestConfirmed> {
  if (!razorpay.verifyCheckoutSignature(input.paymentId, input.subscriptionId, input.signature, config.razorpay.keySecret)) {
    throw createError({ statusCode: 400, statusMessage: 'This payment could not be verified.' });
  }
  const unverified = () => createError({ statusCode: 400, statusMessage: 'This payment could not be verified.' });
  try {
    const facts = await razorpay.fetchSubscriptionFacts(config.razorpay, input.subscriptionId);
    if (!facts || facts.notes.purpose !== 'gateway-test' || facts.notes.invitation !== invite.id || !Object.values(config.plans).includes(facts.planId)) throw unverified();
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
