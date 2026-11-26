import type { BillingConfig, WebCurrency } from '~~/server/utils/billingConfig';
import { WEB_PRICES } from './webCatalog';
import * as razorpay from './providers/razorpay';

/** Which of the visitor's currencies the selected provider can bill: Razorpay needs both plans for a
 * currency, Cashfree bills USD and INR only. USD is always billable (it is the fallback). */
export function billableCurrencies(config: BillingConfig, wanted: WebCurrency[]): WebCurrency[] {
  return wanted.filter(currency => currency === 'USD'
    || (config.webProvider === 'razorpay'
      ? Boolean(config.razorpay.plans[currency]?.monthly && config.razorpay.plans[currency]?.annual)
      : currency === 'INR'));
}

const planFetches = new Map<string, Promise<razorpay.RazorpayPlan>>();

export function resetRazorpayPlanCacheForTesting() {
  planFetches.clear();
}

/** Refuses checkout when the configured Razorpay plan does not bill exactly the catalog price
 * (a misconfigured plan would charge the wrong amount on every renewal). The fetched plan is cached
 * per isolate, but it is compared with the requested currency and cadence on every use: a plan id
 * configured for two offers by mistake must never pass for the one it does not bill. */
export async function razorpayPlanFor(config: BillingConfig, currency: WebCurrency, cadence: 'monthly' | 'annual') {
  const planId = config.razorpay.plans[currency]?.[cadence];
  if (!planId) return null;
  let fetched = planFetches.get(planId);
  if (!fetched) {
    fetched = razorpay.fetchPlan(config.razorpay, planId)
      .catch((error) => { planFetches.delete(planId); throw error; });
    planFetches.set(planId, fetched);
  }
  if (!razorpay.planMatches(await fetched, currency, cadence, WEB_PRICES[currency][cadence])) {
    console.error('[billing] razorpay_plan_mismatch', { currency, cadence });
    return null;
  }
  return planId;
}

/** Whether replacing a failing web mandate must be refused before anything changes: when the
 * forced refresh did not verify during this call (a failed refresh returns cached state, which may
 * predate a new grant), or when Pro already comes from another source (a store subscription or
 * granted Pro). */
export function replacementRefusal(
  status: { lastVerifiedAt: string | null; subscriptions: Array<{ isActive: boolean; source: string }> },
  refreshStartedAt: number
): { statusCode: number; statusMessage: string } | null {
  if (!(Date.parse(status.lastVerifiedAt ?? '') >= refreshStartedAt - 1000)) {
    return { statusCode: 503, statusMessage: 'Purchases could not be verified. Try again in a minute.' };
  }
  if (status.subscriptions.some(subscription => subscription.isActive && subscription.source !== 'web')) {
    return { statusCode: 409, statusMessage: 'You already have Pro' };
  }
  return null;
}
