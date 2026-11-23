import { getHeader, type H3Event } from 'h3';
import { readBoundedRequestBytes } from '~~/server/utils/boundedRequestBody';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import {
  findWebPaymentByProviderId, findWebSubscriptionByProviderRef, getWebSubscription, recordWebReversal, requestWebSync
} from '~~/server/db/repositories/webBilling';
import { fetchPaymentSubscriptionRef, verifyRazorpayWebhook, webhookRefs } from '~~/server/utils/billing/providers/razorpay';
import { syncWebSubscription } from '~~/server/utils/billing/webSync';

const MAX_WEBHOOK_BYTES = 128 * 1024;

/** Razorpay webhooks. Delivery is at-least-once and unordered, so the payload only identifies the
 * subscription; the sync re-reads authoritative state from Razorpay. Marking the row due is the
 * durable part, so the event is acknowledged right after it (Razorpay allows about 5 seconds) and
 * the sync runs after the response. A 2xx tells Razorpay to stop retrying, so anything that must
 * not be lost and cannot be recorded yet answers 5xx (Razorpay redelivers). */
export default defineEventHandler(async (event) => {
  const config = getBillingConfig();
  if (!config.razorpay.webhookSecret) return reject(503, 'not_configured', 'Webhook is not configured');
  const raw = Buffer.from(await readBoundedRequestBytes(event, MAX_WEBHOOK_BYTES, 'Payload too large')).toString('utf8');
  const signature = getHeader(event, 'x-razorpay-signature');
  if (!verifyRazorpayWebhook(raw, signature, config.razorpay.webhookSecret)) {
    return reject(401, signature ? 'bad_signature' : 'missing_signature', 'Invalid signature');
  }
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return reject(400, 'invalid_json', 'Invalid payload'); }
  const refs = webhookRefs(payload);
  if (refs.event.startsWith('payment.dispute.')) return await handleDispute(event, refs, config);

  let row = refs.subscriptionRef ? await findWebSubscriptionByProviderRef(config.environment, 'razorpay', refs.subscriptionRef) : null;
  // Before the binding is written (or after an ambiguous create), the subscription's notes name the attempt.
  if (!row && refs.amdId && /^amd_[a-f0-9]{32}$/.test(refs.amdId)) {
    const candidate = await getWebSubscription(refs.amdId);
    if (candidate?.provider === 'razorpay' && candidate.environment === config.environment
      && (!candidate.providerRef || candidate.providerRef === refs.subscriptionRef)) row = candidate;
  }
  // Refund (and payment) events name only the payment; the ledger knows which subscription it paid.
  if (!row && refs.paymentId) {
    const payment = await findWebPaymentByProviderId(config.environment, 'razorpay', refs.paymentId);
    row = payment ? await getWebSubscription(payment.subscriptionId) : null;
  }
  if (!row) {
    // Refunds made in the Razorpay dashboard (not via AMD) and events for other environments land here.
    console.info('[billing] razorpay_webhook_ignored', { event: refs.event });
    return { received: true };
  }
  await requestWebSync(row.id);
  const id = row.id;
  event.waitUntil(syncWebSubscription(id).catch(() => undefined));
  console.info('[billing] razorpay_webhook', { event: refs.event });
  return { received: true };
});

function reject(statusCode: number, reason: string, statusMessage: string): never {
  console.warn('[billing] razorpay_webhook_rejected', { reason });
  throw createError({ statusCode, statusMessage });
}

/** A dispute opening keeps access (T0041 §15). A lost dispute revokes the disputed period through
 * the normal ledger path. When its payment is not in the ledger, Razorpay is asked which
 * subscription it paid: a payment that is not ours (another product, environment or a one-off
 * payment) is acknowledged and logged; one of ours whose invoice has not synced yet wakes that
 * subscription and answers 503 so Razorpay redelivers once the payment is recorded. */
async function handleDispute(event: H3Event, refs: ReturnType<typeof webhookRefs>, config: ReturnType<typeof getBillingConfig>) {
  console.info('[billing] razorpay_dispute', { event: refs.event, status: refs.dispute?.status ?? null });
  if (refs.event !== 'payment.dispute.lost' || !refs.paymentId || !refs.dispute?.id) return { received: true };
  const payment = await findWebPaymentByProviderId(config.environment, 'razorpay', refs.paymentId);
  const subscription = payment ? await getWebSubscription(payment.subscriptionId) : null;
  if (!payment || payment.status !== 'success' || !subscription) {
    const subscriptionRef = await fetchPaymentSubscriptionRef(config.razorpay, refs.paymentId).catch(() => undefined);
    if (subscriptionRef === undefined) throw createError({ statusCode: 503, statusMessage: 'Payment could not be checked yet' });
    const owner = subscriptionRef ? await findWebSubscriptionByProviderRef(config.environment, 'razorpay', subscriptionRef) : null;
    if (!owner) {
      console.warn('[billing] razorpay_dispute_unrelated', { event: refs.event });
      return { received: true };
    }
    await requestWebSync(owner.id);
    event.waitUntil(syncWebSubscription(owner.id).catch(() => undefined));
    console.warn('[billing] razorpay_dispute_unmatched', { event: refs.event });
    throw createError({ statusCode: 503, statusMessage: 'Payment not recorded yet' });
  }
  await recordWebReversal({
    subscription, payment, providerRefundId: `dispute-${refs.dispute.id}`, kind: 'chargeback',
    amountMinor: Math.min(payment.amountMinor, refs.dispute.amountMinor ?? payment.amountMinor), revoke: true, status: 'success'
  });
  await requestWebSync(subscription.id);
  event.waitUntil(syncWebSubscription(subscription.id).catch(() => undefined));
  return { received: true };
}
