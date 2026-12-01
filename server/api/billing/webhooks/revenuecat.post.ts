import crypto from 'node:crypto';
import { createError, getHeader } from 'h3';
import { z } from 'zod';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import { sandboxApprovalApplies, verifyWebhookSignature } from '~~/server/utils/revenueCat';
import { hasApprovedSandboxIdentity } from '~~/server/db/repositories/billingSandboxApprovals';
import {
  insertActiveMappedWebhookInboxEvent
} from '~~/server/db/repositories/billing';
import { deletionSuppressedBillingIdentities } from '~~/server/db/repositories/accountLifecycle';
import { processRevenueCatInboxEvent } from '~~/server/utils/billingReconciliation';
import { readBoundedRequestBytes } from '~~/server/utils/boundedRequestBody';

const MAX_WEBHOOK_BYTES = 256 * 1024;

const webhookEnvelopeSchema = z.object({
  api_version: z.string().optional(),
  event: z.object({
    id: z.string().min(1).max(200),
    type: z.string().min(1).max(100),
    event_timestamp_ms: z.number().int().nonnegative(),
    environment: z.enum(['SANDBOX', 'PRODUCTION']),
    app_user_id: z.string().min(1).max(512).nullable().optional(),
    original_app_user_id: z.string().min(1).max(512).nullable().optional(),
    // RevenueCat sends these arrays as null when empty (e.g. entitlement_ids for a product mapped to no
    // entitlement, and in dashboard TEST events); rejecting null failed every such delivery.
    transferred_from: z.array(z.string().min(1).max(512)).max(20).nullable().optional(),
    transferred_to: z.array(z.string().min(1).max(512)).max(20).nullable().optional(),
    aliases: z.array(z.string().min(1).max(512).nullable()).max(20).nullable().optional(),
    product_id: z.string().min(1).max(512).nullable().optional(),
    transaction_id: z.string().min(1).max(512).nullable().optional(),
    original_transaction_id: z.string().min(1).max(512).nullable().optional(),
    cancel_reason: z.string().min(1).max(100).nullable().optional(),
    entitlement_ids: z.array(z.string().max(200)).max(20).nullable().optional(),
    period_type: z.string().max(100).nullable().optional(),
    store: z.string().max(100).nullable().optional()
  }).passthrough()
}).passthrough();

function secureTokenMatches(actual: string, expected: string) {
  const actualDigest = crypto.createHash('sha256').update(actual).digest();
  const expectedDigest = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(actualDigest, expectedDigest);
}

/** Production admits SANDBOX events too; they only reconcile operator-approved accounts. */
function webhookEnvironmentAdmitted(eventEnvironment: 'SANDBOX' | 'PRODUCTION', configured: string) {
  return sandboxApprovalApplies(configured) || eventEnvironment === 'SANDBOX';
}

export default defineEventHandler(async (event) => {
  const config = getBillingConfig();
  if (!config.revenueCat.projectId || !config.revenueCat.webhookAuthSecret) {
    throw createError({ statusCode: 503, statusMessage: 'Billing webhook is not configured' });
  }
  if (config.environment === 'production' && !config.revenueCat.webhookSignatureSecret) {
    throw createError({ statusCode: 503, statusMessage: 'Billing webhook signing is not configured' });
  }

  const authorization = getHeader(event, 'authorization') || '';
  const bearer = authorization.replace(/^Bearer\s+/i, '').trim();
  if (!bearer || !secureTokenMatches(bearer, config.revenueCat.webhookAuthSecret)) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized webhook' });
  }

  const rawBody = await readBoundedRequestBytes(event, MAX_WEBHOOK_BYTES, 'Webhook payload is too large');
  if (!rawBody.byteLength) {
    throw createError({ statusCode: 400, statusMessage: 'Missing webhook payload' });
  }

  if (config.revenueCat.webhookSignatureSecret) {
    const signature = getHeader(event, 'x-revenuecat-webhook-signature');
    if (!verifyWebhookSignature(rawBody, signature, config.revenueCat.webhookSignatureSecret)) {
      console.warn('[billing] webhook_signature_invalid', { provider: 'revenuecat' });
      throw createError({ statusCode: 403, statusMessage: 'Invalid webhook signature' });
    }
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(new TextDecoder().decode(rawBody));
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Invalid JSON payload' });
  }
  const parsed = webhookEnvelopeSchema.safeParse(parsedJson);
  if (!parsed.success) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid webhook schema' });
  }

  const eventData = parsed.data.event;
  // A dashboard test is authenticated and well-formed but describes no purchase: acknowledge it before the
  // environment gate (its environment may be either value) and before any database access.
  if (eventData.type === 'TEST') return { ok: true, duplicate: false, status: 'ignored' as const };
  if (!webhookEnvironmentAdmitted(eventData.environment, config.environment)) {
    throw createError({ statusCode: 403, statusMessage: 'Webhook environment mismatch' });
  }

  const receivedRelatedIds = Array.from(new Set([
    eventData.app_user_id,
    eventData.original_app_user_id,
    ...(eventData.aliases ?? []),
    ...(eventData.transferred_from ?? []),
    ...(eventData.transferred_to ?? [])
  ].filter((value): value is string => Boolean(value))));
  const suppressedIds = await deletionSuppressedBillingIdentities(config.environment, receivedRelatedIds);
  const relatedIds = receivedRelatedIds.filter(id => !suppressedIds.has(id));
  if (!relatedIds.length) {
    return { ok: true, duplicate: false, status: 'ignored' as const };
  }
  // Acknowledge, without storing or processing, a sandbox event that maps to no approved account.
  if (sandboxApprovalApplies(config.environment) && eventData.environment === 'SANDBOX'
    && !await hasApprovedSandboxIdentity(config.environment, relatedIds)) {
    return { ok: true, duplicate: false, status: 'ignored' as const };
  }
  const receivedPrimaryId = eventData.app_user_id || eventData.original_app_user_id || null;
  const primaryAppUserId = receivedPrimaryId && relatedIds.includes(receivedPrimaryId)
    ? receivedPrimaryId
    : relatedIds[0] ?? null;
  const timestamp = new Date(eventData.event_timestamp_ms);
  if (!Number.isFinite(timestamp.getTime())) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid webhook timestamp' });
  }

  const inbox = await insertActiveMappedWebhookInboxEvent({
    provider: 'revenuecat',
    projectId: config.revenueCat.projectId,
    environment: config.environment,
    eventId: eventData.id,
    eventType: eventData.type,
    eventTimestampAt: timestamp.toISOString(),
    appUserId: primaryAppUserId,
    relatedAppUserIds: relatedIds,
    productId: eventData.product_id ?? null,
    metadata: {
      providerEnvironment: eventData.environment,
      store: eventData.store ?? null,
      periodType: eventData.period_type ?? null,
      transactionId: eventData.transaction_id ?? null,
      originalTransactionId: eventData.original_transaction_id ?? null,
      cancelReason: eventData.cancel_reason ?? null,
      entitlementMatched: Boolean(eventData.entitlement_ids?.includes(config.catalog.entitlementId))
    }
  });
  if (!inbox) return { ok: true, duplicate: false, status: 'ignored' as const };

  const processed = await processRevenueCatInboxEvent(inbox.id);
  return {
    ok: true,
    duplicate: inbox.duplicate,
    status: processed.status
  };
});
