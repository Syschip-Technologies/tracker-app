import crypto from 'node:crypto';
import { createError } from 'h3';
import { getBillingConfig } from './billingConfig';
import type { BillingCadence, BillingSource, SubscriptionLifecycleState } from '~~/lib/domain/billing';

export interface NormalizedEntitlementSnapshot {
  isPro: boolean;
  plan: 'free' | 'pro';
  cadence: BillingCadence | null;
  source: BillingSource | null;
  status: SubscriptionLifecycleState;
  trialStartsAt: string | null;
  trialEndsAt: string | null;
  currentPeriodStartsAt: string | null;
  currentPeriodEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  lastVerifiedAt: string;
  rawSnapshot: Record<string, unknown>;
}

export function verifyWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null | undefined,
  timestampHeader: string | null | undefined,
  signatureSecret: string
): boolean {
  if (!signatureSecret) return true; // If not configured in dev/test, bypass
  if (!signatureHeader) return false;

  const nowMs = Date.now();
  const maxDriftMs = 5 * 60 * 1000;

  // Validate timestampHeader if provided
  if (timestampHeader) {
    const ts = Number.parseInt(timestampHeader.trim(), 10);
    if (!Number.isFinite(ts) || Math.abs(nowMs - ts) > maxDriftMs) {
      return false;
    }
  }

  let sigTimestamp: string | null = null;
  const candidateSignatures: string[] = [];

  // Parse t=...,v1=... format if present
  if (signatureHeader.includes('v1=')) {
    const parts = signatureHeader.split(/[,;]\s*/);
    for (const part of parts) {
      const [key, value] = part.split('=').map((s) => s?.trim());
      if (key === 't' && value) {
        sigTimestamp = value;
      } else if (key === 'v1' && value) {
        candidateSignatures.push(value);
      }
    }
  } else {
    candidateSignatures.push(signatureHeader.replace(/^sha256=/, '').trim());
  }

  // Validate timestamp in signature header if present
  if (sigTimestamp) {
    const ts = Number.parseInt(sigTimestamp, 10);
    if (!Number.isFinite(ts) || Math.abs(nowMs - ts) > maxDriftMs) {
      return false;
    }
  }

  if (candidateSignatures.length === 0) {
    return false;
  }

  const effectiveTimestamp = sigTimestamp || timestampHeader?.trim();
  const expectedSignatures: string[] = [];
  if (effectiveTimestamp) {
    expectedSignatures.push(
      crypto
        .createHmac('sha256', signatureSecret)
        .update(`${effectiveTimestamp}.${rawBody}`)
        .digest('hex')
    );
  }
  expectedSignatures.push(
    crypto
      .createHmac('sha256', signatureSecret)
      .update(rawBody)
      .digest('hex')
  );

  for (const provided of candidateSignatures) {
    for (const expected of expectedSignatures) {
      if (provided.length === expected.length) {
        try {
          if (crypto.timingSafeEqual(Buffer.from(provided, 'hex'), Buffer.from(expected, 'hex'))) {
            return true;
          }
        } catch {
          // Invalid hex encoding
        }
      }
    }
  }

  return false;
}

export function normalizeCustomerInfo(
  customerData: Record<string, any>,
  expectedEnvironment: string
): NormalizedEntitlementSnapshot {
  const nowIso = new Date().toISOString();
  const subscriber = customerData?.subscriber || customerData;
  const entitlements = subscriber?.entitlements || {};
  const proEntitlement = entitlements.pro;

  if (!proEntitlement) {
    return {
      isPro: false,
      plan: 'free',
      cadence: null,
      source: null,
      status: 'active',
      trialStartsAt: null,
      trialEndsAt: null,
      currentPeriodStartsAt: null,
      currentPeriodEndsAt: null,
      cancelAtPeriodEnd: false,
      lastVerifiedAt: nowIso,
      rawSnapshot: customerData
    };
  }

  // Check sandbox vs production isolation:
  const isSandbox = proEntitlement.is_sandbox === true;
  if (expectedEnvironment === 'production' && isSandbox) {
    // In production, sandbox purchase evidence alone is rejected
    return {
      isPro: false,
      plan: 'free',
      cadence: null,
      source: null,
      status: 'expired',
      trialStartsAt: null,
      trialEndsAt: null,
      currentPeriodStartsAt: null,
      currentPeriodEndsAt: null,
      cancelAtPeriodEnd: false,
      lastVerifiedAt: nowIso,
      rawSnapshot: customerData
    };
  }

  // Determine active/expiration state
  const expiresDateStr = proEntitlement.expires_date || null;
  const purchaseDateStr = proEntitlement.purchase_date || null;
  const unsubscribeDetectedAtStr = proEntitlement.unsubscribe_detected_at || null;
  const gracePeriodExpiresDateStr = proEntitlement.grace_period_expires_date || null;

  const nowMs = Date.now();
  const expiresMs = expiresDateStr ? new Date(expiresDateStr).getTime() : Number.POSITIVE_INFINITY;
  const graceMs = gracePeriodExpiresDateStr ? new Date(gracePeriodExpiresDateStr).getTime() : 0;

  const isExpired = expiresMs < nowMs && graceMs < nowMs;
  const isGrace = expiresMs < nowMs && graceMs >= nowMs;

  let status: SubscriptionLifecycleState = 'active';
  if (isExpired) {
    status = 'expired';
  } else if (isGrace) {
    status = 'grace';
  } else if (proEntitlement.period_type === 'trial') {
    status = 'trial';
  } else if (unsubscribeDetectedAtStr) {
    status = 'canceled';
  }

  const isPro = !isExpired && (status === 'active' || status === 'trial' || status === 'grace' || status === 'canceled');

  // Map store / source
  let source: BillingSource = 'paddle';
  const store = String(proEntitlement.store || '').toLowerCase();
  if (store.includes('app_store') || store.includes('mac_app_store')) {
    source = 'apple';
  } else if (store.includes('play_store')) {
    source = 'google';
  } else if (store.includes('paddle') || store.includes('stripe') || store.includes('rc_billing')) {
    source = 'paddle';
  }

  // Map cadence
  const productId = String(proEntitlement.product_identifier || '').toLowerCase();
  let cadence: BillingCadence = 'monthly';
  if (productId.includes('annual') || productId.includes('year')) {
    cadence = 'annual';
  }

  return {
    isPro,
    plan: isPro ? 'pro' : 'free',
    cadence,
    source,
    status,
    trialStartsAt: proEntitlement.period_type === 'trial' ? purchaseDateStr : null,
    trialEndsAt: proEntitlement.period_type === 'trial' ? expiresDateStr : null,
    currentPeriodStartsAt: purchaseDateStr,
    currentPeriodEndsAt: expiresDateStr,
    cancelAtPeriodEnd: Boolean(unsubscribeDetectedAtStr),
    lastVerifiedAt: nowIso,
    rawSnapshot: customerData
  };
}

export async function fetchRevenueCatCustomerInfo(
  appUserId: string
): Promise<NormalizedEntitlementSnapshot> {
  const config = getBillingConfig();
  if (!config.revenueCat.secretKey) {
    // Return Free state if RevenueCat is not configured
    return {
      isPro: false,
      plan: 'free',
      cadence: null,
      source: null,
      status: 'active',
      trialStartsAt: null,
      trialEndsAt: null,
      currentPeriodStartsAt: null,
      currentPeriodEndsAt: null,
      cancelAtPeriodEnd: false,
      lastVerifiedAt: new Date().toISOString(),
      rawSnapshot: {}
    };
  }

  const endpoint = `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(appUserId)}`;

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${config.revenueCat.secretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(10_000)
    });

    if (response.status === 404) {
      // User has no subscriptions yet in RevenueCat
      return {
        isPro: false,
        plan: 'free',
        cadence: null,
        source: null,
        status: 'active',
        trialStartsAt: null,
        trialEndsAt: null,
        currentPeriodStartsAt: null,
        currentPeriodEndsAt: null,
        cancelAtPeriodEnd: false,
        lastVerifiedAt: new Date().toISOString(),
        rawSnapshot: {}
      };
    }

    if (!response.ok) {
      throw createError({
        statusCode: 503,
        statusMessage: `RevenueCat API error: ${response.status}`
      });
    }

    const data = await response.json();
    return normalizeCustomerInfo(data, config.environment);
  } catch (error: any) {
    if (error?.statusCode) throw error;
    throw createError({
      statusCode: 503,
      statusMessage: `Failed to contact billing provider: ${error.message || error}`
    });
  }
}
