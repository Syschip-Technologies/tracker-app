import crypto from 'node:crypto';
import type { BillingCadence } from '~~/lib/domain/billing';
import type { BillingConfig, WebCurrency } from '~~/server/utils/billingConfig';
import { mandateFromRazorpayStatus, type PaymentStatus, type ProviderPayment, type ProviderSnapshot } from '../webLedger';
import { WebProviderError } from './providerError';

/** Razorpay Subscriptions adapter: HTTP, signatures and status mapping only. Nothing outside this
 * file knows Razorpay field names (sibling of cashfree.ts). Razorpay owns renewals and retries
 * (charge at each cycle end, retries T+1..T+3, then `halted`); AMD only reads what happened.
 * Subscription ids are Razorpay's (`sub_…`, stored as `provider_ref`); AMD's ledger id travels in
 * `notes.amd_id`. Amounts are minor units on both sides. */

const BASE_URL = 'https://api.razorpay.com/v1';
const TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 512 * 1024;
const PAGE_SIZE = 100;

export class RazorpayError extends WebProviderError {}

type RazorpayConfig = BillingConfig['razorpay'];
type Fetch = typeof fetch;
let fetchImpl: Fetch | null = null;

export function setRazorpayFetchForTesting(next: Fetch | null) {
  fetchImpl = next;
}

async function request<T>(config: RazorpayConfig, method: 'GET' | 'POST', path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  if (!config.keyId || !config.keySecret) throw new RazorpayError('razorpay_unconfigured', false);
  const auth = Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64');
  const response = await (fetchImpl ?? fetch)(`${BASE_URL}${path}`, {
    method,
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json', Accept: 'application/json', ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  }).catch(() => { throw new RazorpayError('razorpay_network', true); });
  // A connection dropped mid-body is a network error too (the request may or may not have landed).
  const text = await response.text().catch(() => { throw new RazorpayError('razorpay_network', true, response.status); });
  if (text.length > MAX_RESPONSE_BYTES) throw new RazorpayError('razorpay_response_too_large', true, response.status);
  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    let code = `razorpay_http_${response.status}`;
    try {
      const parsed = JSON.parse(text);
      // Razorpay errors: { error: { code: 'BAD_REQUEST_ERROR', description, reason } }. The reason
      // (or a short description) distinguishes "already cancelled" from a real rejection.
      const detail = parsed?.error?.reason && parsed.error.reason !== 'NA' ? parsed.error.reason : parsed?.error?.description;
      if (typeof detail === 'string' && detail) code = `razorpay_${detail}`.replace(/[^\w.-]+/g, '_').slice(0, 100);
    } catch { /* keep http code */ }
    throw new RazorpayError(code, retryable, response.status);
  }
  try { return JSON.parse(text) as T; } catch { throw new RazorpayError('razorpay_invalid_json', true, response.status); }
}

/** Billing cycles per subscription. Razorpay requires a finite count; these are the longest that
 * make sense (10 years monthly, 10 years annual), and a card mandate ends earlier with the card. */
export const RAZORPAY_TOTAL_COUNT: Record<BillingCadence, number> = { monthly: 120, annual: 10 };

export interface CreateSubscriptionInput {
  /** The AMD attempt (notes.amd_id), which webhooks use to find the ledger row; omitted for subscriptions outside the ledger. */
  amdId?: string;
  planId: string;
  cadence: BillingCadence;
  /** Unix seconds after which the authorisation payment is refused (checkout TTL). */
  expireBy: number;
  environment: string;
  /** Extra notes (e.g. the gateway test's purpose and invite opt-in); never override amd_id or environment. */
  notes?: Record<string, string>;
  /** Billing cycles; defaults to RAZORPAY_TOTAL_COUNT for the cadence. The gateway test caps it (1 or 2). */
  totalCount?: number;
}

/** Creates the Razorpay subscription the checkout opens on. Razorpay has no idempotency key here:
 * a timed-out create may still exist, but it can only be paid through its own `sub_` id, which
 * AMD never handed to a browser, and it dies at `expire_by`. */
export async function createSubscription(config: RazorpayConfig, input: CreateSubscriptionInput) {
  const result = await request<Record<string, any>>(config, 'POST', '/subscriptions', {
    plan_id: input.planId,
    total_count: input.totalCount ?? RAZORPAY_TOTAL_COUNT[input.cadence],
    quantity: 1,
    customer_notify: true,
    expire_by: input.expireBy,
    notes: { ...input.notes, ...(input.amdId ? { amd_id: input.amdId } : {}), environment: input.environment }
  });
  const id = typeof result?.id === 'string' && result.id.startsWith('sub_') ? result.id : '';
  if (!id) throw new RazorpayError('razorpay_missing_subscription_id', true);
  return { providerRef: id, status: String(result?.status || '') };
}

/** Recovers an ambiguous create: Razorpay subscriptions on `planId` created since `createdAfter`
 * (unix seconds) whose `notes.amd_id` is this attempt. More than one match needs an operator. */
export async function findSubscriptionsByAmdId(config: RazorpayConfig, amdId: string, planId: string, createdAfter: number) {
  const matches: string[] = [];
  for (let skip = 0; skip < 10 * PAGE_SIZE; skip += PAGE_SIZE) {
    const page = await request<{ items?: Array<Record<string, any>> }>(config, 'GET',
      `/subscriptions?plan_id=${encodeURIComponent(planId)}&from=${Math.max(0, Math.floor(createdAfter))}&count=${PAGE_SIZE}&skip=${skip}`);
    const batch = Array.isArray(page?.items) ? page.items : [];
    for (const item of batch) {
      if (item?.notes?.amd_id === amdId && typeof item?.id === 'string' && item.id.startsWith('sub_')) matches.push(item.id);
    }
    if (batch.length < PAGE_SIZE) break;
  }
  return matches;
}

/** A Razorpay read repeated after a rate limit (429), a 5xx or a network error, with a short backoff.
 * Only for reads: they are safe to repeat. */
export async function retryRead<T>(read: () => Promise<T>, tries = 3): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await read();
    } catch (error) {
      if (!(error instanceof RazorpayError) || !error.retryable || attempt >= tries) throw error;
      await new Promise(resolve => setTimeout(resolve, 500 * 3 ** (attempt - 1)));
    }
  }
}

/** Every subscription on `planIds`, all pages (the gateway test's plans are used for nothing else,
 * so this is its whole ledger). One plan is filtered by Razorpay; several are read in one
 * account-wide scan, since a request per plan at once trips Razorpay's rate limit (429). A throttled
 * page is retried where it failed. Throws past MAX_PAGES rather than return a partial list. */
export async function listPlansSubscriptions(config: RazorpayConfig, planIds: readonly string[]) {
  const MAX_PAGES = 50;
  const wanted = new Set(planIds);
  const filter = planIds.length === 1 ? `plan_id=${encodeURIComponent(planIds[0]!)}&` : '';
  const items: Array<{ id: string; planId: string; status: string; createdAt: number; paidCount: number; notes: Record<string, string> }> = [];
  if (!wanted.size) return items;
  for (let page = 0; ; page += 1) {
    if (page >= MAX_PAGES) throw new RazorpayError('razorpay_too_many_subscriptions', false);
    const result = await retryRead(() => request<{ items?: Array<Record<string, any>> }>(config, 'GET',
      `/subscriptions?${filter}count=${PAGE_SIZE}&skip=${page * PAGE_SIZE}`));
    const batch = Array.isArray(result?.items) ? result.items : [];
    for (const item of batch) {
      if (typeof item?.id !== 'string' || !item.id.startsWith('sub_') || typeof item.plan_id !== 'string' || !wanted.has(item.plan_id)) continue;
      // Newest first: one created mid-scan shifts the rest down a page, so an item can repeat.
      if (items.some(seen => seen.id === item.id)) continue;
      items.push({ id: item.id, planId: item.plan_id, status: String(item.status || '').toLowerCase(), createdAt: Number(item.created_at ?? 0), paidCount: Number(item.paid_count ?? 0),
        notes: item.notes && typeof item.notes === 'object' && !Array.isArray(item.notes) ? item.notes : {} });
    }
    if (batch.length < PAGE_SIZE) return items;
  }
}

export const listPlanSubscriptions = (config: RazorpayConfig, planId: string) => listPlansSubscriptions(config, [planId]);

export interface SubscriptionPayment {
  id: string;
  status: string;
  amountMinor: number;
  refundedMinor: number;
  currency: string;
  method: string;
  email: string | null;
}

/** The payments behind a subscription's invoices (first charge and renewals), with refund state. */
export async function listSubscriptionPayments(config: RazorpayConfig, subscriptionId: string): Promise<SubscriptionPayment[]> {
  const invoices = await request<{ items?: Array<Record<string, any>> }>(config, 'GET',
    `/invoices?subscription_id=${encodeURIComponent(subscriptionId)}&count=${PAGE_SIZE}`);
  const paymentIds = [...new Set((invoices?.items ?? []).map(invoice => invoice?.payment_id)
    .filter((id): id is string => typeof id === 'string' && id.startsWith('pay_')))];
  const payments: SubscriptionPayment[] = [];
  for (const id of paymentIds) {
    const payment = await request<Record<string, any>>(config, 'GET', `/payments/${encodeURIComponent(id)}`);
    payments.push({
      id, status: String(payment?.status || ''), amountMinor: Number(payment?.amount ?? 0),
      refundedMinor: Number(payment?.amount_refunded ?? 0), currency: String(payment?.currency || '').toUpperCase(),
      method: String(payment?.method || ''), email: typeof payment?.email === 'string' && payment.email ? payment.email : null
    });
  }
  return payments;
}

export interface PaymentRefund { id: string; amountMinor: number; status: string }

/** A payment's refunds with Razorpay's status for each ('pending', 'processed' or 'failed'). */
export async function listPaymentRefunds(config: RazorpayConfig, paymentId: string): Promise<PaymentRefund[]> {
  const result = await request<{ items?: Array<Record<string, any>> }>(config, 'GET', `/payments/${encodeURIComponent(paymentId)}/refunds?count=${PAGE_SIZE}`);
  return (result?.items ?? []).filter(item => typeof item?.id === 'string')
    .map(item => ({ id: item.id, amountMinor: Number(item.amount ?? 0), status: String(item.status || '').toLowerCase() }));
}

export interface RazorpayPlan { id: string; currency: string; amountMinor: number; period: string; interval: number }

export async function fetchPlan(config: RazorpayConfig, planId: string): Promise<RazorpayPlan> {
  const plan = await request<Record<string, any>>(config, 'GET', `/plans/${encodeURIComponent(planId)}`);
  return {
    id: String(plan?.id ?? ''),
    currency: String(plan?.item?.currency ?? '').toUpperCase(),
    amountMinor: Number(plan?.item?.amount ?? 0),
    period: String(plan?.period ?? ''),
    interval: Number(plan?.interval ?? 0)
  };
}

/** Does a Razorpay plan bill exactly `amountMinor` in `currency` once per `cadence`? */
export function planMatches(plan: RazorpayPlan, currency: WebCurrency, cadence: BillingCadence, amountMinor: number) {
  const period = cadence === 'annual' ? 'yearly' : 'monthly';
  return plan.currency === currency && plan.amountMinor === amountMinor && plan.period === period && plan.interval === 1;
}

const seconds = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? new Date(number * 1000).toISOString() : null;
};

export interface ExpectedCharge { currency: string; amountMinor: number }

/** Paid subscription invoices → ledger payments. The invoice for the cycle starting at the
 * subscription's `start_at` bought the first period (kind `auth`, stable across replays); every
 * other paid invoice is a renewal. Each carries its own service interval. A paid invoice whose
 * currency, amount or interval is not what the plan bills is kept as history but grants nothing,
 * and is logged for operator reconciliation. */
export function normalizeInvoices(invoices: Array<Record<string, any>>, startAt: number | null, expected: ExpectedCharge | null): ProviderPayment[] {
  return invoices
    .filter(invoice => String(invoice?.status) === 'paid' && typeof invoice?.payment_id === 'string' && invoice.payment_id)
    .map((invoice) => {
      const amountMinor = Math.round(Number(invoice.amount_paid ?? invoice.amount ?? 0));
      const currency = String(invoice.currency || '').toUpperCase();
      const from = seconds(invoice.billing_start);
      const until = seconds(invoice.billing_end);
      const consistent = Boolean(from && until && Date.parse(until) > Date.parse(from))
        && (!expected || (currency === expected.currency && amountMinor === expected.amountMinor));
      if (!consistent) console.warn('[billing] razorpay_invoice_mismatch', { invoice: String(invoice.id ?? '').slice(0, 40) });
      return {
        providerPaymentId: String(invoice.payment_id),
        providerReference: typeof invoice.id === 'string' ? invoice.id : null,
        kind: startAt !== null && Number(invoice.billing_start) === startAt ? 'auth' as const : 'charge' as const,
        status: 'success' as const,
        amountMinor,
        currency,
        processedAt: seconds(invoice.paid_at) ?? seconds(invoice.issued_at),
        scheduleAt: from,
        coversFrom: consistent ? from : null,
        coversUntil: consistent ? until : null
      };
    })
    .sort((a, b) => Date.parse(a.scheduleAt ?? a.processedAt ?? '') - Date.parse(b.scheduleAt ?? b.processedAt ?? ''));
}

function refundStatus(value: unknown): PaymentStatus {
  switch (String(value || '').toLowerCase()) {
    case 'processed': return 'success';
    case 'failed': return 'failed';
    default: return 'pending';
  }
}

/** AMD refund ids are `<pay_id>-refund`; the payment id addresses Razorpay's refund list. */
export function refundPaymentId(refundId: string) {
  return refundId.replace(/-(refund|chargeback)$/, '');
}

async function listInvoices(config: RazorpayConfig, providerRef: string) {
  const items: Array<Record<string, any>> = [];
  for (let skip = 0; skip < 20 * PAGE_SIZE; skip += PAGE_SIZE) {
    const page = await request<{ items?: Array<Record<string, any>> }>(config, 'GET',
      `/invoices?subscription_id=${encodeURIComponent(providerRef)}&count=${PAGE_SIZE}&skip=${skip}`);
    const batch = Array.isArray(page?.items) ? page.items : [];
    items.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return items;
}

export interface SnapshotOptions {
  /** What every paid invoice must bill (the row's currency and price). */
  expected?: ExpectedCharge;
  /** AMD refund ids still pending in the ledger. */
  pendingRefundIds?: string[];
  /** Read the first payment's instrument (domestic or international) once it is known. */
  needsInstrument?: boolean;
}

/** The authoritative snapshot every sync consumes: subscription status plus its paid invoices. */
export async function fetchRazorpaySnapshot(config: RazorpayConfig, providerRef: string | null, options: SnapshotOptions = {}): Promise<ProviderSnapshot | null> {
  if (!providerRef) return null;
  let subscription: Record<string, any>;
  try {
    subscription = await request(config, 'GET', `/subscriptions/${encodeURIComponent(providerRef)}`);
  } catch (error) {
    if (isRazorpayNotFound(error)) return null;
    throw error;
  }
  const status = String(subscription?.status || 'created').toLowerCase();
  // Invoices exist only once the customer has paid or a renewal is due; skip the call before that.
  const startAt = Number(subscription?.start_at) > 0 ? Number(subscription.start_at) : null;
  const payments = status === 'created' && !Number(subscription?.paid_count) ? []
    : normalizeInvoices(await listInvoices(config, providerRef), startAt, options.expected ?? null);
  let instrumentCountry: string | null = null;
  const first = payments.find(payment => payment.kind === 'auth') ?? payments[0];
  if (options.needsInstrument && first) {
    const payment = await request<Record<string, any>>(config, 'GET', `/payments/${encodeURIComponent(first.providerPaymentId)}`);
    // Razorpay reports whether the instrument is foreign-issued, not its country. UPI is domestic.
    instrumentCountry = payment?.international === true ? 'INTL' : 'IN';
  }
  const refunds = await Promise.all((options.pendingRefundIds ?? []).map(async (refundId) => {
    const list = await request<{ items?: Array<Record<string, any>> }>(config, 'GET',
      `/payments/${encodeURIComponent(refundPaymentId(refundId))}/refunds?count=100`);
    const match = (list?.items ?? []).find(item => item?.receipt === refundId);
    return { providerPaymentId: refundId, status: match ? refundStatus(match.status) : 'missing' as const };
  }));
  return {
    ref: String(subscription?.id ?? providerRef),
    status,
    mandate: mandateFromRazorpayStatus(status),
    firstChargeAt: seconds(subscription?.start_at),
    instrumentCountry,
    payments,
    refunds,
    renewalFailing: status === 'pending' || status === 'halted'
  };
}

/** Cancels now: no further charges. Access to the paid-through date is AMD's ledger, not Razorpay's. */
/** Statuses after which Razorpay never charges the subscription again. */
export const RAZORPAY_TERMINAL_STATUSES = new Set(['cancelled', 'completed', 'expired']);

/** The subscription's current Razorpay status (lowercase), or null when these keys do not know the
 * id (deleted, or created with the other mode's keys). */
export async function fetchRazorpaySubscriptionStatus(config: RazorpayConfig, providerRef: string): Promise<string | null> {
  try {
    const subscription = await request<Record<string, any>>(config, 'GET', `/subscriptions/${encodeURIComponent(providerRef)}`);
    return String(subscription?.status || 'created').toLowerCase();
  } catch (error) {
    if (isRazorpayNotFound(error)) return null;
    throw error;
  }
}

/** A subscription's status, plan, charges made and notes (null when these keys do not know the id). */
export async function fetchSubscriptionFacts(config: RazorpayConfig, providerRef: string) {
  try {
    const subscription = await request<Record<string, any>>(config, 'GET', `/subscriptions/${encodeURIComponent(providerRef)}`);
    const notes = subscription?.notes && typeof subscription.notes === 'object' && !Array.isArray(subscription.notes) ? subscription.notes : {};
    return { status: String(subscription?.status || 'created').toLowerCase(), planId: String(subscription?.plan_id || ''), paidCount: Number(subscription?.paid_count ?? 0), notes: notes as Record<string, string> };
  } catch (error) {
    if (isRazorpayNotFound(error)) return null;
    throw error;
  }
}

/** A payment's status ('authorized', 'captured', 'failed', 'refunded'…), or null when unknown to these keys. */
export async function fetchPaymentStatus(config: RazorpayConfig, paymentId: string) {
  try {
    const payment = await request<Record<string, any>>(config, 'GET', `/payments/${encodeURIComponent(paymentId)}`);
    return String(payment?.status || '').toLowerCase();
  } catch (error) {
    if (isRazorpayNotFound(error)) return null;
    throw error;
  }
}

function isRazorpayNotFound(error: unknown) {
  // Razorpay answers an unknown id with 400 "The ID provided is invalid or could not be found".
  return error instanceof RazorpayError
    && (error.status === 404 || (error.status === 400 && /could_not_be_found|does_not_exist|not_found|invalid_id/i.test(error.code)));
}

/** Cancels immediately. A rejection counts as done only when a fresh read shows the subscription
 * already terminal; any other rejection is reported, never swallowed, so
 * no caller can treat a still-renewable subscription as ended. */
export async function cancelSubscription(config: RazorpayConfig, providerRef: string) {
  try {
    await request(config, 'POST', `/subscriptions/${encodeURIComponent(providerRef)}/cancel`, { cancel_at_cycle_end: 0 });
  } catch (error) {
    if (!(error instanceof RazorpayError) || error.retryable || error.status < 400 || error.status >= 500) throw error;
    const status = await fetchRazorpaySubscriptionStatus(config, providerRef);
    if (status !== null && RAZORPAY_TERMINAL_STATUSES.has(status)) return;
    throw new RazorpayError('razorpay_cancel_unconfirmed', false, error.status);
  }
}

/** The Razorpay subscription a payment belongs to (via its invoice) and the AMD attempt named in
 * its notes, or null when the payment is unknown to these keys or is not a subscription charge.
 * Once the payment is known, an unreadable invoice or subscription throws: ownership is then
 * unresolved, never "not ours". */
export async function fetchPaymentSubscription(config: RazorpayConfig, paymentId: string): Promise<{ ref: string; amdId: string | null } | null> {
  let payment: Record<string, any>;
  try {
    payment = await request<Record<string, any>>(config, 'GET', `/payments/${encodeURIComponent(paymentId)}`);
  } catch (error) {
    if (isRazorpayNotFound(error)) return null;
    throw error;
  }
  const invoiceId = typeof payment?.invoice_id === 'string' && payment.invoice_id ? payment.invoice_id : null;
  if (!invoiceId) return null;
  const invoice = await request<Record<string, any>>(config, 'GET', `/invoices/${encodeURIComponent(invoiceId)}`);
  const ref = typeof invoice?.subscription_id === 'string' && invoice.subscription_id ? invoice.subscription_id : null;
  if (!ref) return null;
  const subscription = await request<Record<string, any>>(config, 'GET', `/subscriptions/${encodeURIComponent(ref)}`);
  const amdId = subscription?.notes?.amd_id;
  return { ref, amdId: typeof amdId === 'string' && amdId ? amdId : null };
}

/** Requests a refund. The AMD refund id is both the idempotency key and the receipt, so a retried
 * request cannot refund twice and the snapshot can find the refund again. The body holds only
 * values fixed per refund id (Razorpay rejects a retry whose body differs). */
export async function refundRazorpayPayment(config: RazorpayConfig, input: { providerPaymentId: string; refundId: string; amountMinor: number }) {
  await request(config, 'POST', `/payments/${encodeURIComponent(input.providerPaymentId)}/refund`, {
    amount: Math.round(input.amountMinor),
    speed: 'normal',
    receipt: input.refundId.slice(0, 40)
  }, { 'X-Refund-Idempotency': input.refundId });
}

function hmacHexEquals(message: string, secret: string, signature: string | null | undefined) {
  if (!secret || !signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = crypto.createHmac('sha256', secret).update(message).digest();
  const provided = Buffer.from(signature, 'hex');
  return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
}

/** Webhook signature: hex(HMAC-SHA256(rawBody, webhookSecret)) in `X-Razorpay-Signature`. */
export function verifyRazorpayWebhook(rawBody: string, signature: string | null | undefined, secret: string) {
  return hmacHexEquals(rawBody, secret, signature);
}

/** Checkout success signature for subscriptions: hex(HMAC-SHA256(`payment_id|subscription_id`, keySecret)). */
export function verifyCheckoutSignature(paymentId: string, subscriptionId: string, signature: string | null | undefined, keySecret: string) {
  return hmacHexEquals(`${paymentId}|${subscriptionId}`, keySecret, signature);
}

/** Identifies what a webhook is about; the sync re-reads authoritative state from Razorpay. */
export function webhookRefs(payload: unknown) {
  const body = (payload ?? {}) as Record<string, any>;
  const inner = body.payload ?? {};
  const subscription = inner.subscription?.entity ?? null;
  const invoice = inner.invoice?.entity ?? null;
  const payment = inner.payment?.entity ?? null;
  const dispute = inner.dispute?.entity ?? null;
  const refund = inner.refund?.entity ?? null;
  const str = (value: unknown) => (typeof value === 'string' && value ? value : null);
  return {
    event: String(body.event || '').slice(0, 60),
    subscriptionRef: str(subscription?.id) ?? str(invoice?.subscription_id) ?? null,
    amdId: str(subscription?.notes?.amd_id) ?? str(payment?.notes?.amd_id) ?? null,
    paymentId: str(dispute?.payment_id) ?? str(refund?.payment_id) ?? str(payment?.id) ?? null,
    dispute: dispute ? {
      id: str(dispute.id),
      amountMinor: Number.isFinite(Number(dispute.amount)) && Number(dispute.amount) > 0 ? Math.round(Number(dispute.amount)) : null,
      status: String(dispute.status || '').slice(0, 40)
    } : null
  };
}
