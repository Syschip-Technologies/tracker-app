/** T0053 payment gateway test (group A): a standalone, login-free page on preview where testers pay a
 * token monthly subscription in their own currency with real cards or UPI, so the gateway is proven
 * across banks and countries before production. Every payment is refunded and every subscription
 * cancelled afterwards (scripts/gateway-test.mjs). It never grants Pro or touches the app's billing. */
import { z } from 'zod';
import { webCurrencySchema, type WebCurrencyCode } from './webBilling';

/** Token monthly amounts, minor units. Each currency's gateway-test plan must bill exactly this. */
export const GATEWAY_TEST_PRICES: Record<WebCurrencyCode, number> = {
  USD: 100, INR: 1000, EUR: 100, GBP: 100, CAD: 100, AUD: 100
};

/** Does a gateway-test plan bill exactly the token price in `currency` once per its cycle: monthly
 * for one charge, weekly for a tester who also tests a renewal (so it comes 7 days later)? */
export function gatewayPlanMatches(plan: { currency: string; amountMinor: number; period: string; interval: number }, currency: WebCurrencyCode, renewal: boolean) {
  return plan.currency === currency && plan.amountMinor === GATEWAY_TEST_PRICES[currency]
    && plan.period === (renewal ? 'weekly' : 'monthly') && plan.interval === 1;
}

export interface GatewayTestOffer {
  /** The visitor's local currency first, then USD (same rule as web checkout). */
  currencies: WebCurrencyCode[];
  suggestedCountry: string | null;
  prices: Partial<Record<WebCurrencyCode, number>>;
  /** Currencies whose testers can also test a renewal (a weekly plan exists): charged again 7 days later. */
  renewalCurrencies: WebCurrencyCode[];
  /** As many testers have paid on this link as it allows (best effort: false when Razorpay is unreachable). */
  full: boolean;
}

/** A tester's name for the ledger: free text, but no control characters or markup. */
export const gatewayTesterNameSchema = z.string().trim().min(1).max(40).refine(value => !/[\p{Cc}<>]/u.test(value));

/** The signed shared link from the page's URL fragment (server/utils/billing/gatewayTestToken.ts). */
const tokenSchema = z.string().min(1).max(600);
export const gatewayTestOfferSchema = z.object({ token: tokenSchema });

export const gatewayTestStartSchema = z.object({
  token: tokenSchema,
  /** A random id this browser keeps for the test: only the browser that opened a checkout can resume or replace it. */
  session: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
  currency: webCurrencySchema,
  name: gatewayTesterNameSchema,
  email: z.string().trim().email().max(254),
  phone: z.string().trim().min(1).max(32),
  /** The tester agreed to one renewal a week later (weekly plan): Razorpay may charge twice instead of once. */
  renewal: z.boolean().default(false),
  invite: z.boolean().default(false)
});
export type GatewayTestStart = z.infer<typeof gatewayTestStartSchema>;

export const gatewayTestConfirmSchema = z.object({
  token: tokenSchema,
  subscriptionId: z.string().regex(/^sub_[A-Za-z0-9]{6,40}$/),
  paymentId: z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/),
  signature: z.string().regex(/^[a-f0-9]{64}$/i)
});

export interface GatewayTestConfirmed {
  /** 'paid' once Razorpay captured the charge; 'pending' while the bank is still confirming it; 'failed' if it did not go through. */
  status: 'paid' | 'pending' | 'failed';
}

export interface GatewayTestStarted {
  keyId: string;
  subscriptionId: string;
  prefill: { email: string; contact: string };
}
