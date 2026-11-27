import { z } from 'zod';
import { billingCadenceSchema } from './billing';

/** Shared web checkout contract. INR needs the customer's State for GST place of supply. */
export const webCurrencySchema = z.enum(['USD', 'INR', 'EUR', 'GBP', 'CAD', 'AUD']);
export type WebCurrencyCode = z.infer<typeof webCurrencySchema>;
export const WEB_CURRENCY_CODES = webCurrencySchema.options;

/** Each visitor is charged in their local currency where we price one (round, charm prices kept
 * near the local App Store price, VAT/GST included where it applies), and USD everywhere else
 * (owner, 2026-11-23). Keyed by Cloudflare's country code. Overseas regions that Cloudflare reports
 * separately and microstates that use the currency are included. */
const COUNTRY_CURRENCY: Record<string, WebCurrencyCode> = {
  IN: 'INR',
  // Euro area, its outermost regions and the European microstates that use the euro.
  ...Object.fromEntries(['AT', 'BE', 'BG', 'HR', 'CY', 'EE', 'FI', 'FR', 'DE', 'GR', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PT',
    'SK', 'SI', 'ES', 'AX', 'GF', 'GP', 'MQ', 'RE', 'YT', 'BL', 'MF', 'PM', 'AD', 'MC', 'SM', 'VA', 'ME', 'XK'].map(code => [code, 'EUR'])),
  ...Object.fromEntries(['GB', 'IM', 'JE', 'GG'].map(code => [code, 'GBP'])),
  CA: 'CAD',
  ...Object.fromEntries(['AU', 'NF', 'CX', 'CC', 'NR', 'KI', 'TV'].map(code => [code, 'AUD']))
};

/** The local currency for a request country (Cloudflare's code), else USD. */
export const webCurrencyForCountry = (country: string | null): WebCurrencyCode =>
  (country && COUNTRY_CURRENCY[country.trim().toUpperCase()]) || 'USD';

/** The currencies a visitor may buy in, local first: their local currency and USD, except in India:
 * INR only, since Razorpay refuses an Indian card on a foreign-currency subscription
 * (`recurring_payment_not_enabled`; Indian residents pay Indian businesses in rupees). The country comes
 * from the connection (Cloudflare), so a VPN can get around it; for INR that loss is accepted
 * (Razorpay cannot restrict INR subscriptions to Indian cards or UPI), and a foreign card on an INR
 * plan is still flagged for review. With no country at all, every currency is allowed only when
 * `allowUnknown` (local development); every deployed environment falls back to USD only. */
export function webCurrenciesFor(rawCountry: string | null | undefined, allowUnknown: boolean): WebCurrencyCode[] {
  const country = String(rawCountry ?? '').trim().toUpperCase();
  if (!country) return allowUnknown ? [...WEB_CURRENCY_CODES] : ['USD'];
  const local = webCurrencyForCountry(country);
  return local === 'USD' || local === 'INR' ? [local] : [local, 'USD'];
}

/** Web list prices in minor units, tax included where the buyer's country charges VAT/GST on them
 * (INR: GST; EUR and GBP: VAT). The single owner: server checkout (webCatalog) and the public
 * pricing page both read it. Each currency needs a Razorpay plan per cadence billing exactly this. */
export const WEB_PRICES: Record<WebCurrencyCode, { monthly: number; annual: number }> = {
  USD: { monthly: 799, annual: 4999 },
  INR: { monthly: 29900, annual: 199900 },
  EUR: { monthly: 899, annual: 5499 },
  GBP: { monthly: 799, annual: 4999 },
  CAD: { monthly: 1099, annual: 6999 },
  AUD: { monthly: 1299, annual: 7999 }
};

/** Regular prices, struck through beside the launch prices on the pricing page (owner, 2026-10-30).
 * They must be the prices that really apply after launch. */
export const WEB_REGULAR_PRICES: Record<WebCurrencyCode, { monthly: number; annual: number }> = {
  USD: { monthly: 999, annual: 6999 },
  INR: { monthly: 39900, annual: 279900 },
  EUR: { monthly: 1099, annual: 7699 },
  GBP: { monthly: 999, annual: 6999 },
  CAD: { monthly: 1399, annual: 9799 },
  AUD: { monthly: 1599, annual: 10999 }
};

/** Consumer prices in these currencies include a tax the buyer's country charges; the price says
 * so (one total price, no breakdown: EU and UK rules require the total to be the headline). */
export function webTaxNote(currency: string): string | null {
  return currency === 'INR' ? 'Price includes GST.' : currency === 'EUR' || currency === 'GBP' ? 'Price includes VAT.' : null;
}

export const WEB_CURRENCY_LABELS: Record<WebCurrencyCode, string> = {
  USD: 'US dollars ($)', INR: 'Indian rupees (₹)', EUR: 'Euros (€)', GBP: 'British pounds (£)',
  CAD: 'Canadian dollars (CA$)', AUD: 'Australian dollars (A$)'
};

/** One money format for web prices everywhere (fixed locales keep server and client output
 * identical): whole rupees without paise (₹299) but partial ones exact (a ₹10.50 refund), everything
 * else with cents; CA$ and A$ stay distinct from $. */
export function formatWebMoney(amountMinor: number, currency: string) {
  const inr = currency === 'INR';
  const digits = inr && Math.round(amountMinor) % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat(inr ? 'en-IN' : 'en-US', {
    style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits
  }).format(amountMinor / 100);
}

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir',
  'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal'
] as const;

export const webCheckoutRequestSchema = z.object({
  cadence: billingCadenceSchema,
  currency: webCurrencySchema,
  billingCountry: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
  billingState: z.enum(INDIAN_STATES).nullable().optional(),
  phone: z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/).nullable().optional()
}).superRefine((value, context) => {
  if (value.currency === 'INR' && value.billingCountry !== 'IN') {
    context.addIssue({ code: 'custom', path: ['billingCountry'], message: 'INR plans are available for India only' });
  }
  if (value.currency === 'INR' && !value.billingState) {
    context.addIssue({ code: 'custom', path: ['billingState'], message: 'Select your State' });
  }
});
export type WebCheckoutRequest = z.infer<typeof webCheckoutRequestSchema>;

/** What the browser needs to open checkout. Razorpay: Standard Checkout on its `sub_` id. */
export type WebCheckoutStart =
  | { provider: 'cashfree'; subscriptionId: string; sessionId: string; mode: 'sandbox' | 'production' }
  | { provider: 'razorpay'; subscriptionId: string; keyId: string; providerSubscriptionId: string; mode: 'test' | 'live';
    prefill: { email: string; contact: string } };

export interface WebOffer {
  cadence: 'monthly' | 'annual';
  currency: WebCurrencyCode;
  amountMinor: number;
}

export interface WebOffersResponse {
  enabled: boolean;
  /** Provider for new checkouts; decides how the phone is validated. */
  provider: 'razorpay' | 'cashfree';
  suggestedCurrency: WebCurrencyCode;
  suggestedCountry: string | null;
  /** Currencies this visitor may buy in (INR only from India). */
  currencies: WebCurrencyCode[];
  offers: WebOffer[];
  requiresPhone: Record<WebCurrencyCode, boolean>;
  /** The mobile number this account last used at web checkout, to prefill (authenticated offers only). */
  savedPhone?: string | null;
}

export interface WebSubscriptionSummary {
  id: string;
  state: 'checkout' | 'active' | 'grace' | 'on_hold' | 'expired' | 'abandoned';
  cadence: 'monthly' | 'annual';
  currency: WebCurrencyCode;
  amountMinor: number;
  autoRenew: boolean;
  paidThroughAt: string | null;
  graceEndsAt: string | null;
  canCancel: boolean;
  /** A new checkout may replace this subscription's payment method (it ends the old one first). */
  canReplace: boolean;
  /** Renewal collection: `retrying` while the provider retries a failed charge, `halted` once it stopped. */
  paymentIssue: 'none' | 'retrying' | 'halted';
}

export interface WebBillingHistoryItem {
  id: string;
  kind: 'auth' | 'charge' | 'refund' | 'chargeback';
  status: 'success' | 'failed';
  amountMinor: number;
  currency: string;
  processedAt: string;
  coversUntil: string | null;
}

/** Normalises a phone for the provider: digits only, keeping a leading +. */
export function normalizePhone(value: string) {
  const trimmed = value.trim();
  return (trimmed.startsWith('+') ? '+' : '') + trimmed.replace(/\D/g, '');
}

/** The contact Razorpay checkout is prefilled with (read-only, so it shows no phone step), or null
 * when unusable. INR needs an Indian mobile: an Indian card with a foreign contact fails Razorpay's
 * card-saving OTP. Other currencies need the international form with a country code. */
export function razorpayContact(currency: WebCurrencyCode, value: string | null | undefined): string | null {
  if (!value) return null;
  const phone = normalizePhone(value);
  if (currency === 'INR') {
    // A number given with another country's code ("+65 9123 4567") is foreign, never re-read as Indian.
    if (phone.startsWith('+') && !phone.startsWith('+91')) return null;
    const digits = phone.replace(/^\+?91(?=\d{10}$)/, '').replace(/^\+/, '');
    return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
  }
  return /^\+[1-9]\d{6,14}$/.test(phone) ? phone : null;
}
