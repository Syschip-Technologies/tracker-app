import { createError } from 'h3';
import { DEVELOPMENT_PLAN_OVERRIDE_PRODUCT_ID, type PlanId } from '~~/lib/domain/billing';
import { getBillingConfig } from '~~/server/utils/billingConfig';
import type { NormalizedEntitlementSnapshot } from '~~/server/utils/revenueCat';
import {
  claimEntitlementRefresh,
  getBillingRuntimeState,
  releaseEntitlementRefresh,
  saveBillingEntitlement
} from './billing';

export async function setDevelopmentBillingPlan(userId: string, plan: PlanId) {
  // Local development can intentionally use the deployed preview D1. Quota
  // triggers follow its deployment-owned runtime environment, so the override
  // must update that same entitlement/projection rather than a disconnected
  // local "development" projection.
  const runtime = await getBillingRuntimeState();
  if (!runtime) {
    throw createError({ statusCode: 503, statusMessage: 'Billing policy is temporarily unavailable.' });
  }
  if (runtime.environment === 'production') {
    throw createError({ statusCode: 403, statusMessage: 'Test plans cannot modify production billing.' });
  }
  const lease = await claimEntitlementRefresh(userId, { environment: runtime.environment });
  if (!lease) {
    throw createError({ statusCode: 409, statusMessage: 'Billing status is being updated. Try again.' });
  }

  const now = new Date();
  const isPro = plan === 'pro';
  const snapshot: NormalizedEntitlementSnapshot = {
    isPro,
    plan,
    cadence: null,
    source: null,
    status: isPro ? 'active' : 'expired',
    productId: DEVELOPMENT_PLAN_OVERRIDE_PRODUCT_ID,
    subscriptions: [],
    trialStartsAt: null,
    trialEndsAt: null,
    currentPeriodStartsAt: isPro ? now.toISOString() : null,
    currentPeriodEndsAt: isPro
      ? new Date(now.getTime() + 365 * 24 * 60 * 60_000).toISOString()
      : null,
    graceEndsAt: null,
    billingIssueAt: null,
    cancelAtPeriodEnd: false,
    lastVerifiedAt: now.toISOString(),
    verifiedProjectId: getBillingConfig().revenueCat.projectId
  };

  try {
    if (!await saveBillingEntitlement(userId, snapshot, lease)) {
      throw createError({ statusCode: 409, statusMessage: 'Billing status changed concurrently. Try again.' });
    }
  } catch (error) {
    await releaseEntitlementRefresh(lease, userId).catch(() => undefined);
    throw error;
  }
}
