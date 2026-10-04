import { and, eq, isNull, sql } from 'drizzle-orm';
import { createError } from 'h3';
import { getDb } from '../db/client';
import {
  habits,
  mediaStorageObjects,
  mediaUploadReservations,
  reminderSchedules,
  storyEvents,
  storyPhases
} from '../db/schema';
import {
  claimEntitlementRefresh,
  getBillingEntitlement,
  getBillingRuntimeState,
  getProjectedPlan,
  recordContextualOfferTouch,
  releaseEntitlementRefresh,
  saveBillingEntitlement,
  type EntitlementRefreshLease
} from '../db/repositories/billing';
import { enqueueBillingAnalytics } from '../db/repositories/billingAnalytics';
import { fetchRevenueCatCustomerInfo, type NormalizedSubscription } from './revenueCat';
import { getBillingConfig, getPurchaseChannelStatus } from './billingConfig';
import {
  DEVELOPMENT_PLAN_OVERRIDE_PRODUCT_ID,
  PLAN_LIMITS,
  evaluateQuotaState,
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
      const snapshot = await fetchRevenueCatCustomerInfo(customer.appUserId);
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

export async function getAccountUsage(userId: string, planOverride?: 'free' | 'pro'): Promise<BillingUsageSummary> {
  const db = getDb();
  const plan = planOverride ?? await getProjectedPlan(userId);
  const limits = PLAN_LIMITS[plan];
  const [habitsRow, eventsRow, phasesRow, storedRow, reservedRow, accountSchedulesRow, habitSchedulesRow] = await Promise.all([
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
    )).get(),
    db.select({ count: sql<number>`count(*)` }).from(reminderSchedules).where(and(
      eq(reminderSchedules.userId, userId),
      sql`${reminderSchedules.kind} NOT IN ('habit', 'resurfacing')`
    )).get(),
    db.select({ count: sql<number>`count(*)` }).from(reminderSchedules).where(and(
      eq(reminderSchedules.userId, userId),
      eq(reminderSchedules.kind, 'habit'), eq(reminderSchedules.enabled, 1),
      sql`EXISTS (SELECT 1 FROM habits WHERE habits.id=${reminderSchedules.habitId}
        AND habits.user_id=${reminderSchedules.userId} AND habits.archived_at IS NULL)`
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
    storageBytes: { usedBytes, reservedBytes, totalChargedBytes, limitBytes: limits.maxStorageBytes, isApproachingQuota: storageState.isApproachingQuota, isAtOrOverQuota: storageState.isAtOrOverQuota },
    reminderSchedules: {
      accountSchedulesUsed: accountSchedulesRow?.count ?? 0,
      accountSchedulesLimit: limits.maxAccountSchedules,
      habitSchedulesUsed: habitSchedulesRow?.count ?? 0,
      habitSchedulesLimit: activeHabits // compatibility field: one eligible reminder per active habit
    }
  };
}

function parseSubscriptions(value: string | null | undefined): NormalizedSubscription[] {
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function getAccountBillingStatus(userId: string, forceRefresh = false): Promise<BillingStatusResponse> {
  const config = getBillingConfig();
  const runtime = await getBillingRuntimeState();
  if (!runtime) throw createError({ statusCode: 503, statusMessage: 'Billing policy is temporarily unavailable' });
  const now = new Date();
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

  const fresh = isDevelopmentPlanOverride(entitlement) || isFresh(entitlement?.lastVerifiedAt, now.getTime());
  const confirmedPro = fresh && entitlementCurrentlyPro(entitlement, now.toISOString());
  const plan = confirmedPro ? 'pro' : 'free';
  const usage = await getAccountUsage(userId, plan);
  const limits = PLAN_LIMITS[plan];
  const accessStatus: BillingStatusResponse['accessStatus'] = verificationUnavailable
    ? 'verification_unavailable'
    : entitlement?.pendingSync
      ? 'purchase_pending'
      : confirmedPro
        ? 'confirmed_pro'
        : 'confirmed_free';

  return {
    quotaEnforcementEnabled: Boolean(runtime.quotaEnforcementEnabled),
    accessStatus,
    isPro: confirmedPro,
    plan,
    cadence: (entitlement?.cadence as BillingStatusResponse['cadence']) ?? null,
    source: (entitlement?.source as BillingStatusResponse['source']) ?? null,
    subscriptionState: (entitlement?.status as BillingStatusResponse['subscriptionState']) ?? null,
    trialEndsAt: entitlement?.trialEndsAt ?? null,
    currentPeriodEndsAt: entitlement?.currentPeriodEndsAt ?? null,
    cancelAtPeriodEnd: Boolean(entitlement?.cancelAtPeriodEnd),
    lastVerifiedAt: entitlement?.lastVerifiedAt === '1970-01-01T00:00:00.000Z' ? null : entitlement?.lastVerifiedAt ?? null,
    pendingSync: Boolean(entitlement?.pendingSync),
    subscriptions: parseSubscriptions(entitlement?.subscriptionsJson),
    hasUsedTrial: Boolean(entitlement?.trialEverStartedAt),
    purchaseChannels: getPurchaseChannelStatus(config, { hasUsedTrial: Boolean(entitlement?.trialEverStartedAt) }),
    usage,
    capabilities: {
      canCreateHabit: !runtime.quotaEnforcementEnabled || usage.activeHabits.used < limits.maxActiveHabits,
      canCreateStoryItem: !runtime.quotaEnforcementEnabled || usage.storyItems.used < limits.maxStoryItems,
      canCreateAccountSchedule: usage.reminderSchedules.accountSchedulesUsed < limits.maxAccountSchedules,
      canCreateHabitSchedule: usage.reminderSchedules.habitSchedulesUsed < usage.reminderSchedules.habitSchedulesLimit
    }
  };
}

function quotaValues(status: BillingStatusResponse, resource: QuotaResource) {
  if (resource === 'active_habits') return { used: status.usage.activeHabits.used, limit: status.usage.activeHabits.limit };
  if (resource === 'story_items') return { used: status.usage.storyItems.used, limit: status.usage.storyItems.limit };
  if (resource === 'storage_bytes') return { used: status.usage.storageBytes.totalChargedBytes, limit: status.usage.storageBytes.limitBytes };
  return { used: status.usage.reminderSchedules.accountSchedulesUsed, limit: status.usage.reminderSchedules.accountSchedulesLimit };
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
