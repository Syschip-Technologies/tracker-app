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
 * - "Paid" is shown only for a payment Razorpay signed for a subscription on a gateway-test plan
 *   created by this server. */
import crypto from 'node:crypto';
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

export async function startGatewayTest(event: H3Event, config: GatewayTestConfig, invite: GatewayTestInvite, input: GatewayTestStart): Promise<GatewayTestStarted> {
  if (!gatewayTestCurrencies(event, config).includes(input.currency)) {
    throw createError({ statusCode: 400, statusMessage: 'That currency is not offered where you are. Refresh and choose again.' });
  }
  const contact = razorpayContact(input.currency, input.phone);
  if (!contact) {
    throw createError({ statusCode: 400, statusMessage: input.currency === 'INR' ? 'Enter an Indian mobile number.' : 'Enter a valid mobile number with its country code.' });
  }
  const planId = config.plans[input.currency]!;
  try {
    const plan = await razorpay.fetchPlan(config.razorpay, planId);
    if (!razorpay.planMatches(plan, input.currency, 'monthly', GATEWAY_TEST_PRICES[input.currency])) {
      console.error('[gateway-test] plan_mismatch', { currency: input.currency });
      throw createError({ statusCode: 503, statusMessage: 'This test is not available right now.' });
    }
    const created = await razorpay.createSubscription(config.razorpay, {
      planId,
      cadence: 'monthly',
      totalCount: chargesFor(invite),
      expireBy: Math.floor(Date.now() / 1000) + CHECKOUT_TTL_SECONDS,
      environment: 'gateway-test',
      notes: { purpose: 'gateway-test', cohort: invite.cohort, label: invite.label, invite: input.invite ? 'yes' : 'no', attempt: crypto.randomUUID() }
    });
    console.info('[gateway-test] started', { currency: input.currency, cohort: invite.cohort });
    return { keyId: config.razorpay.keyId, subscriptionId: created.providerRef, prefill: { email: input.email, contact } };
  } catch (error) {
    if ((error as { statusCode?: number })?.statusCode) throw error;
    console.error('[gateway-test] start_failed', { code: (error as { code?: string })?.code ?? 'unknown' });
    throw createError({ statusCode: 502, statusMessage: 'The payment could not start. Try again in a minute.' });
  }
}

/** Checks the checkout's signature (Razorpay's proof this payment is for this subscription), that the
 * subscription is a gateway-test one on a configured plan, and whether the charge is captured yet.
 * Informational for the tester only: nothing is granted or stored. */
export async function confirmGatewayTest(config: GatewayTestConfig, input: { subscriptionId: string; paymentId: string; signature: string }): Promise<GatewayTestConfirmed> {
  if (!razorpay.verifyCheckoutSignature(input.paymentId, input.subscriptionId, input.signature, config.razorpay.keySecret)) {
    throw createError({ statusCode: 400, statusMessage: 'This payment could not be verified.' });
  }
  const unverified = () => createError({ statusCode: 400, statusMessage: 'This payment could not be verified.' });
  try {
    const facts = await razorpay.fetchSubscriptionFacts(config.razorpay, input.subscriptionId);
    if (!facts || facts.notes.purpose !== 'gateway-test' || !Object.values(config.plans).includes(facts.planId)) throw unverified();
    const payment = await razorpay.fetchPaymentStatus(config.razorpay, input.paymentId);
    const status = payment === 'captured' || payment === 'refunded' ? 'paid' : 'pending';
    console.info('[gateway-test] confirmed', { status, payment });
    return { status };
  } catch (error) {
    if ((error as { statusCode?: number })?.statusCode) throw error;
    // Razorpay unreachable: the signature already proves the payment; capture is reported as pending.
    return { status: 'pending' };
  }
}
