import { z } from 'zod';
import { billingCadenceSchema } from './billing';

/** Shared web checkout contract. INR needs the customer's State for GST place of supply. */
export const webCurrencySchema = z.enum(['USD', 'INR']);
export type WebCurrencyCode = z.infer<typeof webCurrencySchema>;
/** The currency web checkout charges for a request country (Cloudflare's code): rupees in India, dollars elsewhere. */
export const webCurrencyForCountry = (country: string | null): WebCurrencyCode => country === 'IN' ? 'INR' : 'USD';
/** INR prices are for buyers in India. Razorpay cannot restrict an INR subscription to Indian cards
 * or UPI, so the best available gate is the connection's country (from Cloudflare):
 * INR is offered and accepted only from India. A VPN gets around it; that loss is accepted, and a
 * foreign card on an INR plan is still flagged for review. With no country at all, INR is allowed
 * only when `allowUnknown` (local development); every deployed environment fails closed to USD. */
export function inrOfferedFor(rawCountry: string | null | undefined, allowUnknown: boolean): boolean {
  const country = String(rawCountry ?? '').trim().toUpperCase();
  return country ? country === 'IN' : allowUnknown;
}
/** Web list prices in minor units (INR includes GST for Indian consumers). The single owner:
 * server checkout (webCatalog) and the public pricing page both read it. */
export const WEB_PRICES: Record<WebCurrencyCode, { monthly: number; annual: number }> = {
  USD: { monthly: 799, annual: 4999 },
  INR: { monthly: 29900, annual: 199900 }
};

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
    const digits = phone.replace(/^\+?91(?=\d{10}$)/, '').replace(/^\+/, '');
    return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
  }
  return /^\+[1-9]\d{6,14}$/.test(phone) ? phone : null;
}
