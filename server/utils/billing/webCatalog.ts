import type { BillingCadence } from '~~/lib/domain/billing';
import type { WebCurrency } from '~~/server/utils/billingConfig';
import { WEB_PRICES as SHARED_WEB_PRICES } from '~~/lib/domain/webBilling';

/** Web catalog. Prices are owned here; each Razorpay plan must bill exactly these amounts
 * (webPlans `razorpayPlanFor`), so a price change is new plans plus a catalog version bump. */
export const WEB_CATALOG_VERSION = 1;

/** Prices live in lib/domain/webBilling.ts so the public pricing page shows the same numbers. */
export const WEB_PRICES: Record<WebCurrency, Record<BillingCadence, number>> = SHARED_WEB_PRICES;

export const WEB_CURRENCIES = Object.keys(WEB_PRICES) as WebCurrency[];
export const WEB_GRACE_DAYS = 7;
/** Renewal charges are raised this many days before the period ends and scheduled for the day before. */
export const WEB_RENEWAL_LEAD_DAYS = 4;
/** Retries after a failed renewal; each is scheduled two days out, inside the grace period. */
export const WEB_RETRY_LIMIT = 3;
/** How long an unpaid checkout attempt stays open before the scheduler cancels and abandons it. */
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

/** Merchant-mode charge dates (webLedger) are IST calendar dates and must be 2–14 days ahead; T+1 is refused after
 * 21:00 IST. Returns the IST date of `target`, moved forward to at least two days from now. */
export function providerScheduleDate(targetMs: number, nowMs: number) {
  const IST_OFFSET_MS = 5.5 * 60 * 60_000;
  const istDay = (value: number) => Math.floor((value + IST_OFFSET_MS) / 86_400_000);
  const day = Math.max(istDay(targetMs), istDay(nowMs) + 2);
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number) {
  return new Date(Date.parse(iso) + days * 24 * 60 * 60_000).toISOString();
}
