import { and, eq, isNull, sql } from 'drizzle-orm';
import { createError } from 'h3';
import { getDb } from '../db/client';
import {
  habits,
  mediaStorageObjects,
  mediaUploadReservations,
  storyEvents,
  storyPhases
} from '../db/schema';
import {
  claimEntitlementRefresh,
  getBillingEntitlement,
  getBillingRuntimeState,
  hasProjectedPaidPro,
  readPersistedPlanLimits,
  recordContextualOfferTouch,
  releaseEntitlementRefresh,
  saveBillingEntitlement,
  type EntitlementRefreshLease
} from '../db/repositories/billing';
import { enqueueBillingAnalytics } from '../db/repositories/billingAnalytics';
import { ensureAccountTrial, getAccountTrial, trialIsActive } from '../db/repositories/accountTrials';
import { fetchRevenueCatCustomerInfo, parseStoredSubscriptions, summarizeSubscriptions } from './revenueCat';
import { sandboxPurchasesAllowed } from '../db/repositories/billingSandboxApprovals';
import { getBillingConfig, getPurchaseChannelStatus } from './billingConfig';
import {
  DEVELOPMENT_PLAN_OVERRIDE_PRODUCT_ID,
  PLAN_LIMITS,
  evaluateQuotaState,
  type AccessPlan,
  type BillingStatusResponse,
  type BillingUsageSummary,
  type QuotaResource
} from '~~/lib/domain/billing';

const REFRESH_COALESCE_MAP = new Map<string, Promise<unknown>>();
const MAX_STALENESS_MS = 5 * 60 * 1000;

function refreshKey(userId: string) {
  return `${getBillingConfig().environment}:${userId}`;
}

function isFresh(lastVerifiedAt: string | null | undefined, nowMs: number) {
  if (!lastVerifiedAt) return false;
  const timestamp = Date.parse(lastVerifiedAt);
  return Number.isFinite(timestamp) && nowMs - timestamp <= MAX_STALENESS_MS;
}

function isDevelopmentPlanOverride(entitlement: Awaited<ReturnType<typeof getBillingEntitlement>>) {
  return getBillingConfig().environment !== 'production'
    && entitlement?.productId === DEVELOPMENT_PLAN_OVERRIDE_PRODUCT_ID;
}

function entitlementCurrentlyPro(entitlement: Awaited<ReturnType<typeof getBillingEntitlement>>, nowIso: string) {
  return Boolean(
    entitlement?.isPro
    && entitlement.plan === 'pro'
    && entitlement.currentPeriodEndsAt
    && entitlement.currentPeriodEndsAt > nowIso
    && (isDevelopmentPlanOverride(entitlement)
      || entitlement.verifiedProjectId === getBillingConfig().revenueCat.projectId)
  );
}

export async function refreshAccountEntitlement(userId: string) {
  const key = refreshKey(userId);
  const existing = REFRESH_COALESCE_MAP.get(key);
  if (existing) return await existing;

  const promise = (async () => {
    const customer = await (await import('../db/repositories/billing')).getOrCreateBillingCustomer(userId);
    const lease = await claimEntitlementRefresh(userId);
    if (!lease) return await getBillingEntitlement(userId);
    try {
      // Resolved after claiming the lease: a revocation bumps the generation, so a refresh that
      // read the old approval cannot save.
      const allowSandbox = await sandboxPurchasesAllowed(userId, lease.environment);
      const snapshot = await fetchRevenueCatCustomerInfo(customer.appUserId, { allowSandbox });
      const saved = await saveBillingEntitlement(userId, snapshot, lease);
      if (!saved) {
        throw createError({ statusCode: 503, statusMessage: 'A newer billing refresh superseded this request' });
      }
      return snapshot;
    } catch (error) {
      await releaseEntitlementRefresh(lease, userId).catch(() => undefined);
      throw error;
    }
  })().finally(() => REFRESH_COALESCE_MAP.delete(key));
  REFRESH_COALESCE_MAP.set(key, promise);
  return await promise;
}

/** The plan the D1 quota triggers apply now: projected paid Pro, else the account's unexpired trial,
 * else the archive. Starts the trial on first use (T0051). */
export async function getEffectiveAccessPlan(userId: string, environment: string, now = new Date()): Promise<AccessPlan> {
  if (await hasProjectedPaidPro(userId, now.toISOString())) return 'pro';
  return trialIsActive(await ensureAccountTrial(userId, environment, now), now) ? 'trial' : 'archive';
}

const ARCHIVED_MESSAGE = 'Your free trial has ended. Everything you saved is safe; get Pro to add or change it.';

function archivedError() {
  return createError({
    statusCode: 403,
    statusMessage: 'Your free trial has ended',
    data: { code: 'access_archived', message: ARCHIVED_MESSAGE }
  });
}

/**
 * T0051 archive guard, shared by every content write (creates and edits of journal days, habits and
 * their logs, Story items, plans, media, Life Setup, reminders). Deletes, exports, settings and billing
 * never call it. Inert while quota enforcement is off, like the quota triggers.
 */
export async function assertContentWriteAccess(userId: string) {
  const runtime = await getBillingRuntimeState();
  if (!runtime) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Billing policy is temporarily unavailable',
      data: { code: 'billing_unavailable', message: 'Retry after billing policy initialization completes.' }
    });
  }
  if (!runtime.quotaEnforcementEnabled) return;
  if (await getEffectiveAccessPlan(userId, runtime.environment) !== 'archive') return;
  // An account that has paid before may only be waiting on a renewal RevenueCat hasn't confirmed:
  // settle that before archiving, and never read an outage as an ended trial.
  const entitlement = await getBillingEntitlement(userId, runtime.environment);
  if (entitlement?.currentPeriodEndsAt) {
    const unsettled = () => createError({
      statusCode: 503,
      statusMessage: 'Billing verification is temporarily unavailable',
      data: { code: 'billing_unavailable', message: 'We could not confirm your plan. Retry in a moment.' }
    });
    const checkStartedAt = new Date().toISOString();
    try {
      await refreshAccountEntitlement(userId);
    } catch {
      throw unsettled();
    }
    if (await getEffectiveAccessPlan(userId, runtime.environment) !== 'archive') return;
    // Another request may hold the refresh lease: only a verification completed after this check began counts.
    const verifiedAt = (await getBillingEntitlement(userId, runtime.environment))?.lastVerifiedAt;
    if (!verifiedAt || verifiedAt < checkStartedAt) throw unsettled();
  }
  throw archivedError();
}

/** Read-only archive check for background work (reminders): never starts a trial, so an account that
 * hasn't been back since T0051 shipped isn't archived until its own trial has run. */
export async function accountIsArchived(userId: string, now = new Date()) {
  const runtime = await getBillingRuntimeState();
  if (!runtime?.quotaEnforcementEnabled) return false;
  if (await hasProjectedPaidPro(userId, now.toISOString())) return false;
  const trial = await getAccountTrial(userId, runtime.environment);
  return Boolean(trial && !trialIsActive(trial, now));
}

/** The limits the D1 quota triggers enforce for `plan` (the deployment-synced rows), so the app's
 * pre-check and the atomic guard never disagree; the code policy is the fallback before the first sync. */
async function planLimitsFor(plan: AccessPlan) {
  const row = await readPersistedPlanLimits(plan);
  return row
    ? { maxActiveHabits: row.maxActiveHabits, maxStoryItems: row.maxStoryItems, maxStorageBytes: row.maxStorageBytes }
    : PLAN_LIMITS[plan];
}

export async function getAccountUsage(userId: string, planOverride?: AccessPlan): Promise<BillingUsageSummary> {
  const db = getDb();
  const plan = planOverride ?? await getEffectiveAccessPlan(userId, (await getBillingRuntimeState())?.environment ?? getBillingConfig().environment);
  const limits = await planLimitsFor(plan);
  const [habitsRow, eventsRow, phasesRow, storedRow, reservedRow] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(habits).where(and(eq(habits.userId, userId), isNull(habits.archivedAt))).get(),
    db.select({ count: sql<number>`count(*)` }).from(storyEvents).where(eq(storyEvents.userId, userId)).get(),
    db.select({ count: sql<number>`count(*)` }).from(storyPhases).where(eq(storyPhases.userId, userId)).get(),
    db.select({ total: sql<number>`coalesce(sum(${mediaStorageObjects.byteSize}), 0)` }).from(mediaStorageObjects).where(and(
      eq(mediaStorageObjects.userId, userId),
      sql`${mediaStorageObjects.status} IN ('stored', 'pending_delete', 'cleanup_pending')`
    )).get(),
    db.select({ total: sql<number>`coalesce(sum(${mediaUploadReservations.expectedBytes}), 0)` }).from(mediaUploadReservations).where(and(
      eq(mediaUploadReservations.userId, userId),
      sql`${mediaUploadReservations.status} IN ('active', 'cleanup_pending')`
    )).get()
  ]);

  const activeHabits = habitsRow?.count ?? 0;
  const storyItems = (eventsRow?.count ?? 0) + (phasesRow?.count ?? 0);
  const usedBytes = storedRow?.total ?? 0;
  const reservedBytes = reservedRow?.total ?? 0;
  const totalChargedBytes = usedBytes + reservedBytes;
  const habitState = evaluateQuotaState(activeHabits, limits.maxActiveHabits);
  const storyState = evaluateQuotaState(storyItems, limits.maxStoryItems);
  const storageState = evaluateQuotaState(totalChargedBytes, limits.maxStorageBytes);

  return {
    activeHabits: { used: activeHabits, limit: limits.maxActiveHabits, isApproachingQuota: habitState.isApproachingQuota, isAtOrOverQuota: habitState.isAtOrOverQuota },
    storyItems: { used: storyItems, limit: limits.maxStoryItems, isApproachingQuota: storyState.isApproachingQuota, isAtOrOverQuota: storyState.isAtOrOverQuota },
    storageBytes: { usedBytes, reservedBytes, totalChargedBytes, limitBytes: limits.maxStorageBytes, isApproachingQuota: storageState.isApproachingQuota, isAtOrOverQuota: storageState.isAtOrOverQuota }
  };
}

export async function getAccountBillingStatus(userId: string, forceRefresh = false): Promise<BillingStatusResponse> {
  const config = getBillingConfig();
  const runtime = await getBillingRuntimeState();
  if (!runtime) throw createError({ statusCode: 503, statusMessage: 'Billing policy is temporarily unavailable' });
  let now = new Date();
  // The persisted runtime policy is deployment-owned and is also what the D1
  // quota triggers enforce. This matters when local development deliberately
  // points at preview D1: its build-time environment can differ from the
  // database's active staging environment.
  let entitlement = await getBillingEntitlement(userId, runtime.environment);
  let verificationUnavailable = false;
  const canVerify = runtime.environment === config.environment
    && Boolean(config.revenueCat.secretKey && config.revenueCat.projectId);
  if (canVerify && !isDevelopmentPlanOverride(entitlement)
    && (forceRefresh || !isFresh(entitlement?.lastVerifiedAt, now.getTime()) || Boolean(entitlement?.pendingSync))) {
    try {
      await refreshAccountEntitlement(userId);
      entitlement = await getBillingEntitlement(userId, runtime.environment);
    } catch {
      verificationUnavailable = true;
    }
  } else if (!entitlement && config.enabled && runtime.environment === config.environment) {
    verificationUnavailable = true;
  }
  // Access is judged after reconciliation: a refresh that ends the trial (a purchase) stamps it with its own, later
  // clock, so the pre-refresh time would still read the trial as running.
  now = new Date();

  const fresh = isDevelopmentPlanOverride(entitlement) || isFresh(entitlement?.lastVerifiedAt, now.getTime());
  const confirmedPro = fresh && entitlementCurrentlyPro(entitlement, now.toISOString());
  const trial = await ensureAccountTrial(userId, runtime.environment, now);
  const trialActive = trialIsActive(trial, now);
  // One access decision with the write guard and the triggers: paid access the projection still holds
  // keeps Pro limits, and without a fresh verification it reads as unverified, never as an ended trial.
  const projectedPaid = await hasProjectedPaidPro(userId, now.toISOString());
  const plan: AccessPlan = confirmedPro || projectedPaid ? 'pro' : trialActive ? 'trial' : 'archive';
  const usage = await getAccountUsage(userId, plan);
  const accessStatus: BillingStatusResponse['accessStatus'] = verificationUnavailable || (projectedPaid && !confirmedPro)
    ? 'verification_unavailable'
    : entitlement?.pendingSync
      ? 'purchase_pending'
      : confirmedPro
        ? 'confirmed_pro'
        : trialActive ? 'trial' : 'archived';
  const enforcing = Boolean(runtime.quotaEnforcementEnabled);
  const storedSubscriptions = parseStoredSubscriptions(entitlement?.subscriptionsJson, runtime.environment);

  return {
    quotaEnforcementEnabled: Boolean(runtime.quotaEnforcementEnabled),
    accessStatus,
    isPro: confirmedPro,
    plan,
    trial: trial ? { startsAt: trial.startsAt, endsAt: trial.endsAt } : null,
    cadence: (entitlement?.cadence as BillingStatusResponse['cadence']) ?? null,
    // Stored only when the table's CHECK allows it (billing.ts storedEntitlementSource); else derived.
    source: (entitlement?.source as BillingStatusResponse['source']) ?? summarizeSubscriptions(storedSubscriptions).source,
    subscriptionState: (entitlement?.status as BillingStatusResponse['subscriptionState']) ?? null,
    trialEndsAt: entitlement?.trialEndsAt ?? null,
    currentPeriodEndsAt: entitlement?.currentPeriodEndsAt ?? null,
    cancelAtPeriodEnd: Boolean(entitlement?.cancelAtPeriodEnd),
    lastVerifiedAt: entitlement?.lastVerifiedAt === '1970-01-01T00:00:00.000Z' ? null : entitlement?.lastVerifiedAt ?? null,
    pendingSync: Boolean(entitlement?.pendingSync),
    subscriptions: storedSubscriptions,
    hasUsedTrial: Boolean(entitlement?.trialEverStartedAt),
    purchaseChannels: getPurchaseChannelStatus(config),
    usage,
    capabilities: {
      canWrite: !enforcing || accessStatus !== 'archived',
      canCreateHabit: !runtime.quotaEnforcementEnabled || usage.activeHabits.used < usage.activeHabits.limit,
      canCreateStoryItem: !runtime.quotaEnforcementEnabled || usage.storyItems.used < usage.storyItems.limit
    }
  };
}

function quotaValues(status: BillingStatusResponse, resource: QuotaResource) {
  if (resource === 'active_habits') return { used: status.usage.activeHabits.used, limit: status.usage.activeHabits.limit };
  if (resource === 'story_items') return { used: status.usage.storyItems.used, limit: status.usage.storyItems.limit };
  return { used: status.usage.storageBytes.totalChargedBytes, limit: status.usage.storageBytes.limitBytes };
}

export async function assertQuotaAvailable(userId: string, resource: QuotaResource, requestedDelta = 1) {
  if (requestedDelta <= 0) return;
  const runtime = await getBillingRuntimeState();
  if (!runtime) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Billing policy is temporarily unavailable',
      data: { code: 'billing_unavailable', message: 'Retry after billing policy initialization completes.' }
    });
  }
  if (!runtime.quotaEnforcementEnabled) return;
  await assertContentWriteAccess(userId);
  const status = await getAccountBillingStatus(userId);
  const { used, limit } = quotaValues(status, resource);
  const evaluation = evaluateQuotaState(used, limit, requestedDelta);
  if (evaluation.allowed) return;
  if (status.accessStatus === 'verification_unavailable' || status.accessStatus === 'purchase_pending') {
    throw createError({
      statusCode: 503,
      statusMessage: 'Billing verification is temporarily unavailable',
      data: { code: 'billing_unavailable', message: 'Retry billing verification before expanding this resource.' }
    });
  }
  await Promise.allSettled([
    recordContextualOfferTouch(userId, resource),
    enqueueBillingAnalytics(userId, 'quota_hit', `quota:${new Date().toISOString().slice(0, 10)}:${userId}:${resource}:${used}:${limit}`, {
      resource, usage: used, limit, requested_delta: requestedDelta, platform: 'server'
    })
  ]);
  throw createError({
    statusCode: 409,
    statusMessage: `Quota exceeded for ${resource}`,
    data: { code: 'quota_exceeded', resource, used, limit, requestedDelta, remainingCapacity: evaluation.remainingCapacity }
  });
}

function databaseErrorMessage(error: unknown) {
  const messages: string[] = [];
  let cursor: any = error;
  while (cursor && messages.length < 6) {
    if (cursor.message) messages.push(String(cursor.message));
    cursor = cursor.cause;
  }
  return messages.join(' ') || String(error);
}

export async function mapQuotaError(
  error: unknown,
  userId: string,
  resource: QuotaResource,
  requestedDelta = 1
): Promise<never> {
  const message = databaseErrorMessage(error);
  if (message.includes('media_accounting_pending')) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Media storage accounting is being prepared',
      data: { code: 'billing_unavailable', message: 'Media storage is still being verified. Retry shortly.' }
    });
  }
  if (!message.includes(`quota_exceeded:${resource}`)) throw error;
  await assertContentWriteAccess(userId);
  const status = await getAccountBillingStatus(userId);
  const { used, limit } = quotaValues(status, resource);
  const remainingCapacity = Math.max(0, limit - used);
  await Promise.allSettled([
    recordContextualOfferTouch(userId, resource),
    enqueueBillingAnalytics(userId, 'quota_hit', `quota:${new Date().toISOString().slice(0, 10)}:${userId}:${resource}:${used}:${limit}`, {
      resource, usage: used, limit, requested_delta: requestedDelta, platform: 'server'
    })
  ]);
  throw createError({
    statusCode: 409,
    statusMessage: `Quota exceeded for ${resource}`,
    data: { code: 'quota_exceeded', resource, used, limit, requestedDelta, remainingCapacity }
  });
}

export async function saveSnapshotWithLeaseForTesting(
  userId: string,
  snapshot: Parameters<typeof saveBillingEntitlement>[1],
  lease: EntitlementRefreshLease
) {
  return await saveBillingEntitlement(userId, snapshot, lease);
}
