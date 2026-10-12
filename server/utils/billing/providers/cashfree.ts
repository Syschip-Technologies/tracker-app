import crypto from 'node:crypto';
import type { BillingCadence } from '~~/lib/domain/billing';
import type { BillingConfig, WebCurrency } from '~~/server/utils/billingConfig';
import { mandateFromCashfreeStatus, type PaymentStatus, type ProviderPayment, type ProviderSnapshot } from '../webLedger';
import { addCadence, minorToMajor } from '../webCatalog';

/** Cashfree Subscriptions adapter: HTTP, signatures and status mapping only. Nothing outside
 * this file knows Cashfree field names. A second provider is a sibling file with the same shape. */

const API_VERSION = '2025-01-01';
const TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 512 * 1024;
const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

export class CashfreeError extends Error {
  constructor(readonly code: string, readonly retryable: boolean, readonly status = 0) {
    super(code);
  }
}

type CashfreeConfig = BillingConfig['cashfree'];
type Fetch = typeof fetch;
let fetchImpl: Fetch | null = null;

export function setCashfreeFetchForTesting(next: Fetch | null) {
  fetchImpl = next;
}

function baseUrl(config: CashfreeConfig) {
  return config.mode === 'production' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg';
}

async function request<T>(config: CashfreeConfig, method: 'GET' | 'POST', path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
  if (!config.clientId || !config.clientSecret) throw new CashfreeError('cashfree_unconfigured', false);
  const response = await (fetchImpl ?? fetch)(`${baseUrl(config)}${path}`, {
    method,
    headers: {
      'x-client-id': config.clientId,
      'x-client-secret': config.clientSecret,
      'x-api-version': API_VERSION,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(idempotencyKey ? { 'x-idempotency-key': idempotencyKey } : {})
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  }).catch(() => { throw new CashfreeError('cashfree_network', true); });
  const text = await response.text();
  if (text.length > MAX_RESPONSE_BYTES) throw new CashfreeError('cashfree_response_too_large', true, response.status);
  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    let code = `cashfree_http_${response.status}`;
    try { const parsed = JSON.parse(text); if (typeof parsed?.code === 'string') code = `cashfree_${parsed.code}`.slice(0, 80); } catch { /* keep http code */ }
    throw new CashfreeError(code, retryable, response.status);
  }
  try { return JSON.parse(text) as T; } catch { throw new CashfreeError('cashfree_invalid_json', true, response.status); }
}

export interface CreateCheckoutInput {
  subscriptionId: string;
  cadence: BillingCadence;
  currency: WebCurrency;
  amountMinor: number;
  email: string;
  phone: string;
  returnUrl: string;
  now: Date;
}

/** Hosted checkout. The authorisation charge is the first period's full price (not refunded) and
 * the first scheduled charge falls one period later, so the subscriber pays and gets access
 * immediately. The mandate maximum equals the price (owner decision). */
export async function createCheckout(config: CashfreeConfig, input: CreateCheckoutInput) {
  const amount = minorToMajor(input.amountMinor);
  const firstCharge = new Date(addCadence(input.now.toISOString(), input.cadence));
  const result = await request<Record<string, any>>(config, 'POST', '/subscriptions', {
    subscription_id: input.subscriptionId,
    customer_details: { customer_email: input.email, customer_phone: input.phone },
    plan_details: {
      plan_name: `All My Days Pro ${input.cadence}`,
      plan_type: 'PERIODIC',
      plan_currency: input.currency,
      plan_amount: amount,
      plan_max_amount: amount,
      plan_intervals: 1,
      plan_interval_type: input.cadence === 'annual' ? 'YEAR' : 'MONTH'
    },
    authorization_details: {
      authorization_amount: amount,
      authorization_amount_refund: false,
      payment_methods: input.currency === 'INR' ? ['upi', 'card'] : ['card']
    },
    subscription_meta: { return_url: input.returnUrl, notification_channel: ['EMAIL', 'SMS'] },
    subscription_first_charge_time: firstCharge.toISOString().replace(/\.\d{3}Z$/, 'Z')
  }, input.subscriptionId);
  const sessionId = typeof result?.subscription_session_id === 'string' ? result.subscription_session_id : '';
  if (!sessionId) throw new CashfreeError('cashfree_missing_session', true);
  return { sessionId, providerRef: String(result?.cf_subscription_id ?? '') || null };
}

function validIso(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  // Cashfree omits the colon in some offsets (+0530); normalise before parsing.
  const normalized = value.trim().replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  const time = Date.parse(normalized);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function paymentStatus(value: unknown): PaymentStatus {
  switch (String(value || '').toUpperCase()) {
    case 'SUCCESS': return 'success';
    case 'FAILED': return 'failed';
    case 'CANCELLED': return 'cancelled';
    default: return 'pending';
  }
}

export function normalizePayments(raw: unknown, currency: string): ProviderPayment[] {
  const list = Array.isArray(raw) ? raw : Array.isArray((raw as any)?.data) ? (raw as any).data : [];
  return list.flatMap((item: Record<string, any>) => {
    const type = String(item?.payment_type || '').toUpperCase();
    if (type !== 'AUTH' && type !== 'CHARGE') return [];
    const id = String(item?.cf_payment_id ?? item?.payment_id ?? '');
    if (!id) return [];
    const amount = Number(item?.payment_amount);
    return [{
      providerPaymentId: id,
      kind: type === 'AUTH' ? 'auth' as const : 'charge' as const,
      status: paymentStatus(item?.payment_status),
      amountMinor: Number.isFinite(amount) ? Math.round(amount * 100) : 0,
      currency: String(item?.payment_currency || currency).toUpperCase(),
      processedAt: validIso(item?.payment_initiated_date) ?? validIso(item?.authorization_details?.authorization_time),
      scheduleAt: validIso(item?.payment_schedule_date)
    }];
  });
}

/** The authoritative snapshot every sync consumes: subscription plus all of its payments. */
export async function fetchSnapshot(config: CashfreeConfig, subscriptionId: string): Promise<ProviderSnapshot | null> {
  let subscription: Record<string, any>;
  try {
    subscription = await request(config, 'GET', `/subscriptions/${encodeURIComponent(subscriptionId)}`);
  } catch (error) {
    if (error instanceof CashfreeError && error.status === 404) return null;
    throw error;
  }
  const currency = String(subscription?.plan_details?.plan_currency || 'INR').toUpperCase();
  const payments = normalizePayments(
    await request(config, 'GET', `/subscriptions/${encodeURIComponent(subscriptionId)}/payments`), currency);
  const status = String(subscription?.subscription_status || 'INITIALIZED').toUpperCase();
  return {
    ref: String(subscription?.cf_subscription_id ?? ''),
    status,
    mandate: mandateFromCashfreeStatus(status),
    firstChargeAt: validIso(subscription?.subscription_first_charge_time),
    instrumentCountry: null,
    payments
  };
}

export async function cancelMandate(config: CashfreeConfig, subscriptionId: string) {
  try {
    await request(config, 'POST', `/subscriptions/${encodeURIComponent(subscriptionId)}/manage`,
      { subscription_id: subscriptionId, action: 'CANCEL' }, `cancel-${subscriptionId}`);
  } catch (error) {
    // Already-cancelled mandates reject the action; the next snapshot confirms the final state.
    if (error instanceof CashfreeError && !error.retryable && error.status >= 400 && error.status < 500) return;
    throw error;
  }
}

export async function retryPayment(config: CashfreeConfig, subscriptionId: string, providerPaymentId: string, attempt: number) {
  await request(config, 'POST', `/subscriptions/${encodeURIComponent(subscriptionId)}/payments/${encodeURIComponent(providerPaymentId)}/manage`,
    { subscription_id: subscriptionId, payment_id: providerPaymentId, action: 'RETRY' }, `retry-${providerPaymentId}-${attempt}`);
}

export async function refundPayment(config: CashfreeConfig, input: { subscriptionId: string; providerPaymentId: string; refundId: string; amountMinor: number; note: string }) {
  await request(config, 'POST', `/subscriptions/${encodeURIComponent(input.subscriptionId)}/refunds`, {
    payment_id: input.providerPaymentId,
    refund_id: input.refundId,
    refund_amount: minorToMajor(input.amountMinor),
    refund_note: input.note.slice(0, 100)
  }, input.refundId);
}

/** Webhook signature: base64(HMAC-SHA256(timestamp + rawBody, secret)). */
export function verifyWebhook(rawBody: string, timestamp: string | null | undefined, signature: string | null | undefined, secret: string, nowMs = Date.now()) {
  if (!secret || !timestamp || !signature) return false;
  const seconds = /^\d{13}$/.test(timestamp) ? Math.floor(Number(timestamp) / 1000) : Number(timestamp);
  if (!Number.isFinite(seconds) || Math.abs(Math.floor(nowMs / 1000) - seconds) > WEBHOOK_TOLERANCE_SECONDS) return false;
  const expected = crypto.createHmac('sha256', secret).update(timestamp + rawBody).digest();
  const provided = Buffer.from(signature, 'base64');
  return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
}

/** Extracts the merchant subscription id from any subscription webhook; the sync fetches the rest. */
export function webhookSubscriptionId(payload: unknown): { subscriptionId: string | null; type: string } {
  const data = (payload as any)?.data ?? {};
  const type = String((payload as any)?.type || '').slice(0, 100);
  const id = data?.subscription_id ?? data?.subscription_details?.subscription_id ?? null;
  return { subscriptionId: typeof id === 'string' && id ? id : null, type };
}
