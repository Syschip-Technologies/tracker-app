import { getHeader } from 'h3';
import { readBoundedRequestBytes } from '~~/server/utils/boundedRequestBody';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { findWebPaymentByReference, getWebSubscription, recordWebReversal, requestWebSync } from '~~/server/db/repositories/webBilling';
import { disputeOutcome, verifyWebhook, webhookSubscriptionId } from '~~/server/utils/billing/providers/cashfree';
import { syncWebSubscription } from '~~/server/utils/billing/webSync';

const MAX_WEBHOOK_BYTES = 128 * 1024;

/** Cashfree subscription webhooks. Delivery is at-least-once and unordered, so the payload is only
 * used to identify the subscription; the sync re-reads authoritative state from Cashfree. Marking
 * the row due first makes the event durable even if the inline sync fails. */
export default defineEventHandler(async (event) => {
  const config = getBillingConfig();
  if (!config.cashfree.webhookSecret) return reject(503, 'not_configured', 'Webhook is not configured');
  const raw = Buffer.from(await readBoundedRequestBytes(event, MAX_WEBHOOK_BYTES, 'Payload too large')).toString('utf8');
  const timestamp = getHeader(event, 'x-webhook-timestamp');
  const signature = getHeader(event, 'x-webhook-signature');
  // Subscription webhooks may use a separate secret; PG (dispute) webhooks use the client secret.
  const secrets = [...new Set([config.cashfree.webhookSecret, config.cashfree.clientSecret].filter(Boolean))];
  if (!secrets.some(secret => verifyWebhook(raw, timestamp, signature, secret))) {
    const reason = !timestamp || !signature ? 'missing_headers' : Math.abs(webhookAgeSeconds(timestamp)) > 300 ? 'stale_timestamp' : 'bad_signature';
    return reject(401, reason, 'Invalid signature', { hasTimestamp: !!timestamp, hasSignature: !!signature, ageSeconds: timestamp ? webhookAgeSeconds(timestamp) : null });
  }
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return reject(400, 'invalid_json', 'Invalid payload'); }
  // Payment-gateway dispute webhooks share this endpoint (configured in the PG webhook tab).
  if (String((payload as any)?.type || '').startsWith('DISPUTE_')) return await handleDispute(payload, config.environment);
  const { subscriptionId, type } = webhookSubscriptionId(payload);
  const row = subscriptionId ? await getWebSubscription(subscriptionId) : null;
  // Unknown ids (other environments, test events) are acknowledged and ignored.
  if (!row || row.environment !== config.environment) {
    console.info('[billing] cashfree_webhook_ignored', { type });
    return { received: true };
  }
  await requestWebSync(row.id);
  await syncWebSubscription(row.id).catch(() => undefined);
  console.info('[billing] cashfree_webhook', { type });
  return { received: true };
});

/** Rejections log a fixed reason code (never the body or signature) so a failing delivery is
 * diagnosable from persisted logs. */
function reject(statusCode: number, reason: string, statusMessage: string, detail: Record<string, unknown> = {}): never {
  console.warn('[billing] cashfree_webhook_rejected', { reason, ...detail });
  throw createError({ statusCode, statusMessage });
}

/** Seconds between now and a Cashfree timestamp (seconds or 13-digit milliseconds). */
function webhookAgeSeconds(timestamp: string) {
  const seconds = /^\d{13}$/.test(timestamp) ? Number(timestamp) / 1000 : Number(timestamp);
  return Number.isFinite(seconds) ? Math.round(Date.now() / 1000 - seconds) : Number.NaN;
}

/** A dispute opening keeps access (decision: T0041 §15). A lost or accepted chargeback revokes the
 * disputed period through the normal ledger path; won or unknown outcomes only log. */
async function handleDispute(payload: unknown, environment: string) {
  const outcome = disputeOutcome(payload);
  console.info('[billing] cashfree_dispute', { type: outcome.type, status: outcome.status });
  if (!outcome.revoke || !outcome.paymentReference || !outcome.disputeId) return { received: true };
  const payment = await findWebPaymentByReference(environment, 'cashfree', outcome.paymentReference);
  if (!payment || payment.status !== 'success') return { received: true };
  const subscription = await getWebSubscription(payment.subscriptionId);
  if (!subscription) return { received: true };
  await recordWebReversal({
    subscription, payment, providerRefundId: `dispute-${outcome.disputeId}`, kind: 'chargeback',
    amountMinor: Math.min(payment.amountMinor, outcome.amountMinor ?? payment.amountMinor), revoke: true, status: 'success'
  });
  await syncWebSubscription(subscription.id).catch(() => undefined);
  return { received: true };
}
