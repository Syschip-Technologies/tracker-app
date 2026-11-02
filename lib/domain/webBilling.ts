import { z } from 'zod';
import { billingCadenceSchema } from './billing';

/** Shared web (Cashfree) checkout contract. INR needs the customer's State for GST place of supply. */
export const webCurrencySchema = z.enum(['USD', 'INR']);
export type WebCurrencyCode = z.infer<typeof webCurrencySchema>;
/** The currency web checkout charges for a request country (Cloudflare's code): rupees in India, dollars elsewhere. */
export const webCurrencyForCountry = (country: string | null): WebCurrencyCode => country === 'IN' ? 'INR' : 'USD';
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

export interface WebOffer {
  cadence: 'monthly' | 'annual';
  currency: WebCurrencyCode;
  amountMinor: number;
}

export interface WebOffersResponse {
  enabled: boolean;
  suggestedCurrency: WebCurrencyCode;
  suggestedCountry: string | null;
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
