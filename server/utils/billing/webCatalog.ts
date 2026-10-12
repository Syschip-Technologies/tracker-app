import type { BillingCadence } from '~~/lib/domain/billing';
import type { WebCurrency } from '~~/server/utils/billingConfig';

/** Web (Cashfree) catalog. Prices are owned here, not in provider dashboards: subscriptions are
 * created with inline plan details, so a price change is a catalog version bump. */
export const WEB_CATALOG_VERSION = 1;

/** Minor units. INR prices include GST for Indian consumers. */
export const WEB_PRICES: Record<WebCurrency, Record<BillingCadence, number>> = {
  USD: { monthly: 799, annual: 4999 },
  INR: { monthly: 29900, annual: 199900 }
};

export const WEB_CURRENCIES = Object.keys(WEB_PRICES) as WebCurrency[];
export const WEB_GRACE_DAYS = 7;
/** Days after the missed renewal on which a failed card charge is retried (Cashfree allows 3 per cycle). */
export const WEB_RETRY_DAYS = [1, 3, 6] as const;
/** Checkout sessions are valid for 2 hours at Cashfree; keep a margin before abandoning. */
export const WEB_CHECKOUT_TTL_MS = 2 * 60 * 60_000 + 30 * 60_000;

export function minorToMajor(amountMinor: number) {
  return Math.round(amountMinor) / 100;
}

/** Calendar addition in UTC, clamped to month end (Jan 31 + 1 month = Feb 28/29). */
export function addCadence(iso: string, cadence: BillingCadence, count = 1) {
  const date = new Date(iso);
  const months = cadence === 'annual' ? 12 * count : count;
  const day = date.getUTCDate();
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1,
    date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds(), date.getUTCMilliseconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString();
}

export function addDays(iso: string, days: number) {
  return new Date(Date.parse(iso) + days * 24 * 60 * 60_000).toISOString();
}
