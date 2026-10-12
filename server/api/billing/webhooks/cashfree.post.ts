import { getHeader } from 'h3';
import { readBoundedRequestBytes } from '~~/server/utils/boundedRequestBody';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { getWebSubscription, requestWebSync } from '~~/server/db/repositories/webBilling';
import { verifyWebhook, webhookSubscriptionId } from '~~/server/utils/billing/providers/cashfree';
import { syncWebSubscription } from '~~/server/utils/billing/webSync';

const MAX_WEBHOOK_BYTES = 128 * 1024;

/** Cashfree subscription webhooks. Delivery is at-least-once and unordered, so the payload is only
 * used to identify the subscription; the sync re-reads authoritative state from Cashfree. Marking
 * the row due first makes the event durable even if the inline sync fails. */
export default defineEventHandler(async (event) => {
  const config = getBillingConfig();
  if (!config.cashfree.webhookSecret) throw createError({ statusCode: 503, statusMessage: 'Webhook is not configured' });
  const raw = Buffer.from(await readBoundedRequestBytes(event, MAX_WEBHOOK_BYTES, 'Payload too large')).toString('utf8');
  if (!verifyWebhook(raw, getHeader(event, 'x-webhook-timestamp'), getHeader(event, 'x-webhook-signature'), config.cashfree.webhookSecret)) {
    throw createError({ statusCode: 401, statusMessage: 'Invalid signature' });
  }
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { throw createError({ statusCode: 400, statusMessage: 'Invalid payload' }); }
  const { subscriptionId, type } = webhookSubscriptionId(payload);
  const row = subscriptionId ? await getWebSubscription(subscriptionId) : null;
  // Unknown ids (other environments, test events) are acknowledged and ignored.
  if (!row || row.environment !== config.environment) return { received: true };
  await requestWebSync(row.id);
  await syncWebSubscription(row.id).catch(() => undefined);
  console.info('[billing] cashfree_webhook', { type });
  return { received: true };
});
