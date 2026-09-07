import { createError, readRawBody } from 'h3';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { verifyWebhookSignature, fetchRevenueCatCustomerInfo } from '~~/server/utils/revenueCat';
import {
  insertWebhookInboxEvent,
  getBillingCustomerByAppUserId,
  saveBillingEntitlement,
  markWebhookInboxProcessed,
  markWebhookInboxFailed
} from '~~/server/db/repositories/billing';

export default defineEventHandler(async (event) => {
  const config = getBillingConfig();

  // 1. Check machine authentication secret if configured
  if (config.revenueCat.webhookAuthSecret) {
    const authHeader = getHeader(event, 'authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (token !== config.revenueCat.webhookAuthSecret) {
      throw createError({ statusCode: 401, statusMessage: 'Unauthorized webhook' });
    }
  }

  // 2. Read raw body for HMAC signature verification
  const rawBody = await readRawBody(event);
  if (!rawBody) {
    throw createError({ statusCode: 400, statusMessage: 'Missing webhook payload' });
  }

  const signatureHeader = getHeader(event, 'x-revenuecat-signature') || getHeader(event, 'x-signature');
  const timestampHeader = getHeader(event, 'x-revenuecat-request-timestamp') || getHeader(event, 'x-timestamp');

  if (config.revenueCat.webhookSignatureSecret) {
    const isValidSignature = verifyWebhookSignature(
      rawBody,
      signatureHeader,
      timestampHeader,
      config.revenueCat.webhookSignatureSecret
    );
    if (!isValidSignature) {
      throw createError({ statusCode: 403, statusMessage: 'Invalid webhook signature' });
    }
  }

  // 3. Parse JSON payload
  let payload: any;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid JSON payload' });
  }

  const eventData = payload.event || payload;
  const eventId = eventData.id || `rc_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const eventType = eventData.type || 'UNKNOWN';
  const appUserId = eventData.app_user_id || eventData.original_app_user_id;

  if (!appUserId) {
    // Acknowledge safely if event has no app_user_id
    return { ok: true, ignored: true, reason: 'missing_app_user_id' };
  }

  // Find mapped user ID
  const customer = await getBillingCustomerByAppUserId(appUserId);
  const userId = customer?.userId ?? null;

  // 4. Durably persist to inbox before processing
  const { alreadyProcessed } = await insertWebhookInboxEvent({
    id: eventId,
    environment: config.environment,
    eventType,
    appUserId,
    userId,
    payload: rawBody
  });

  if (alreadyProcessed) {
    return { ok: true, duplicate: true };
  }

  // 5. Process reconciliation if mapped account is known
  if (userId) {
    try {
      const snapshot = await fetchRevenueCatCustomerInfo(appUserId);
      await saveBillingEntitlement(userId, snapshot);
      await markWebhookInboxProcessed(eventId);
    } catch (err: any) {
      await markWebhookInboxFailed(eventId, err.message || String(err));
      // Re-throw so upstream can retry if needed, or return success if durable intake succeeded
      return { ok: true, status: 'pending_retry', error: err.message };
    }
  } else {
    // Unmapped user ID - mark as processed / ignored
    await markWebhookInboxProcessed(eventId);
  }

  return { ok: true };
});
