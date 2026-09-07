import { and, eq, isNull, sql } from 'drizzle-orm';
import { createError } from 'h3';
import { getDb } from '../db/client';
import {
  habits,
  storyEvents,
  storyPhases,
  mediaStorageObjects,
  mediaUploadReservations,
  reminderSchedules
} from '../db/schema';
import {
  getOrCreateBillingCustomer,
  getBillingEntitlement,
  saveBillingEntitlement
} from '../db/repositories/billing';
import { fetchRevenueCatCustomerInfo } from './revenueCat';
import {
  PLAN_LIMITS,
  evaluateQuotaState,
  type BillingStatusResponse,
  type BillingUsageSummary,
  type QuotaResource
} from '~~/lib/domain/billing';

const REFRESH_COALESCE_MAP = new Map<string, Promise<any>>();
const MAX_STALENESS_MS = 5 * 60 * 1000; // 5 minutes

export async function refreshAccountEntitlement(
  userId: string
): Promise<any> {
  const existingPromise = REFRESH_COALESCE_MAP.get(userId);
  if (existingPromise) {
    return existingPromise;
  }

  const promise = (async () => {
    try {
      const customer = await getOrCreateBillingCustomer(userId);
      const snapshot = await fetchRevenueCatCustomerInfo(customer.appUserId);
      await saveBillingEntitlement(userId, snapshot);
      return snapshot;
    } finally {
      REFRESH_COALESCE_MAP.delete(userId);
    }
  })();

  REFRESH_COALESCE_MAP.set(userId, promise);
  return promise;
}

export async function getAccountUsage(userId: string, isPro: boolean): Promise<BillingUsageSummary> {
  const db = getDb();
  const limits = isPro ? PLAN_LIMITS.pro : PLAN_LIMITS.free;

  // Active habits count
  const habitsRow = await db
    .select({ count: sql<number>`count(*)` })
    .from(habits)
    .where(and(eq(habits.userId, userId), isNull(habits.archivedAt)))
    .get();
  const activeHabitsCount = habitsRow?.count ?? 0;

  // Story items count (events + phases)
  const eventsRow = await db
    .select({ count: sql<number>`count(*)` })
    .from(storyEvents)
    .where(eq(storyEvents.userId, userId))
    .get();
  const phasesRow = await db
    .select({ count: sql<number>`count(*)` })
    .from(storyPhases)
    .where(eq(storyPhases.userId, userId))
    .get();
  const storyItemsCount = (eventsRow?.count ?? 0) + (phasesRow?.count ?? 0);

  // Storage bytes (stored + reserved)
  const storedRow = await db
    .select({ total: sql<number>`coalesce(sum(${mediaStorageObjects.byteSize}), 0)` })
    .from(mediaStorageObjects)
    .where(and(eq(mediaStorageObjects.userId, userId), eq(mediaStorageObjects.status, 'stored')))
    .get();
  const usedBytes = storedRow?.total ?? 0;

  const nowIso = new Date().toISOString();
  const reservedRow = await db
    .select({ total: sql<number>`coalesce(sum(${mediaUploadReservations.expectedBytes}), 0)` })
    .from(mediaUploadReservations)
    .where(
      and(
        eq(mediaUploadReservations.userId, userId),
        eq(mediaUploadReservations.status, 'active'),
        sql`${mediaUploadReservations.leaseExpiresAt} > ${nowIso}`
      )
    )
    .get();
  const reservedBytes = reservedRow?.total ?? 0;
  const totalChargedBytes = usedBytes + reservedBytes;

  // Reminder schedules
  const accountSchedulesRow = await db
    .select({ count: sql<number>`count(*)` })
    .from(reminderSchedules)
    .where(
      and(
        eq(reminderSchedules.userId, userId),
        sql`${reminderSchedules.kind} != 'habit'`,
        eq(reminderSchedules.enabled, 1)
      )
    )
    .get();
  const accountSchedulesCount = accountSchedulesRow?.count ?? 0;

  const habitSchedulesRow = await db
    .select({ count: sql<number>`count(*)` })
    .from(reminderSchedules)
    .where(
      and(
        eq(reminderSchedules.userId, userId),
        eq(reminderSchedules.kind, 'habit'),
        eq(reminderSchedules.enabled, 1)
      )
    )
    .get();
  const habitSchedulesCount = habitSchedulesRow?.count ?? 0;

  const habitQuota = evaluateQuotaState(activeHabitsCount, limits.maxActiveHabits);
  const storyQuota = evaluateQuotaState(storyItemsCount, limits.maxStoryItems);
  const storageQuota = evaluateQuotaState(totalChargedBytes, limits.maxStorageBytes);

  return {
    activeHabits: {
      used: activeHabitsCount,
      limit: limits.maxActiveHabits,
      isApproachingQuota: habitQuota.isApproachingQuota,
      isAtOrOverQuota: habitQuota.isAtOrOverQuota
    },
    storyItems: {
      used: storyItemsCount,
      limit: limits.maxStoryItems,
      isApproachingQuota: storyQuota.isApproachingQuota,
      isAtOrOverQuota: storyQuota.isAtOrOverQuota
    },
    storageBytes: {
      usedBytes,
      reservedBytes,
      totalChargedBytes,
      limitBytes: limits.maxStorageBytes,
      isApproachingQuota: storageQuota.isApproachingQuota,
      isAtOrOverQuota: storageQuota.isAtOrOverQuota
    },
    reminderSchedules: {
      accountSchedulesUsed: accountSchedulesCount,
      accountSchedulesLimit: limits.maxAccountSchedules,
      habitSchedulesUsed: habitSchedulesCount,
      habitSchedulesLimit: limits.maxHabitSchedules
    }
  };
}

export async function getAccountBillingStatus(
  userId: string,
  forceRefresh = false
): Promise<BillingStatusResponse> {
  let entitlement = await getBillingEntitlement(userId);
  let verificationUnavailable = false;

  const isStale =
    !entitlement ||
    Date.now() - new Date(entitlement.lastVerifiedAt).getTime() > MAX_STALENESS_MS;

  if (forceRefresh || isStale) {
    try {
      await refreshAccountEntitlement(userId);
      entitlement = await getBillingEntitlement(userId);
    } catch {
      // If refresh failed and no cached entitlement, mark verification unavailable
      if (!entitlement) {
        verificationUnavailable = true;
      }
    }
  }

  const isPro = entitlement ? Boolean(entitlement.isPro) : false;
  const usage = await getAccountUsage(userId, isPro);
  const limits = isPro ? PLAN_LIMITS.pro : PLAN_LIMITS.free;

  let accessStatus: BillingStatusResponse['accessStatus'] = 'confirmed_free';
  if (verificationUnavailable) {
    accessStatus = 'verification_unavailable';
  } else if (isPro) {
    accessStatus = 'confirmed_pro';
  } else {
    accessStatus = 'confirmed_free';
  }

  return {
    accessStatus,
    isPro,
    plan: isPro ? 'pro' : 'free',
    cadence: entitlement?.cadence as any || null,
    source: entitlement?.source as any || null,
    subscriptionState: entitlement?.status as any || null,
    trialEndsAt: entitlement?.trialEndsAt || null,
    currentPeriodEndsAt: entitlement?.currentPeriodEndsAt || null,
    cancelAtPeriodEnd: Boolean(entitlement?.cancelAtPeriodEnd),
    lastVerifiedAt: entitlement?.lastVerifiedAt || null,
    usage,
    capabilities: {
      canCreateHabit: usage.activeHabits.used < limits.maxActiveHabits,
      canCreateStoryItem: usage.storyItems.used < limits.maxStoryItems,
      canCreateAccountSchedule: usage.reminderSchedules.accountSchedulesUsed < limits.maxAccountSchedules,
      canCreateHabitSchedule: isPro && usage.reminderSchedules.habitSchedulesUsed < limits.maxHabitSchedules
    }
  };
}

export async function assertQuotaAvailable(
  userId: string,
  resource: QuotaResource,
  requestedDelta = 1
) {
  const status = await getAccountBillingStatus(userId);
  const limits = status.isPro ? PLAN_LIMITS.pro : PLAN_LIMITS.free;

  let used = 0;
  let limit = 0;

  if (resource === 'active_habits') {
    used = status.usage.activeHabits.used;
    limit = limits.maxActiveHabits;
  } else if (resource === 'story_items') {
    used = status.usage.storyItems.used;
    limit = limits.maxStoryItems;
  } else if (resource === 'storage_bytes') {
    used = status.usage.storageBytes.totalChargedBytes;
    limit = limits.maxStorageBytes;
  } else if (resource === 'reminder_schedules') {
    used = status.usage.reminderSchedules.accountSchedulesUsed;
    limit = limits.maxAccountSchedules;
  }

  const evalState = evaluateQuotaState(used, limit, requestedDelta);
  if (!evalState.allowed) {
    throw createError({
      statusCode: 409,
      statusMessage: `Quota exceeded for ${resource}`,
      data: {
        code: 'quota_exceeded',
        resource,
        used,
        limit,
        requestedDelta,
        remainingCapacity: evalState.remainingCapacity
      }
    });
  }
}

export function mapQuotaError(error: unknown, _resourceFallback: QuotaResource = 'active_habits'): never {
  const parts: string[] = [];
  let curr: any = error;
  while (curr && parts.length < 5) {
    if (curr.message) parts.push(String(curr.message));
    curr = curr.cause;
  }
  const message = parts.join(' ') || String(error);

  if (message.includes('quota_exceeded:active_habits')) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Active habits quota exceeded',
      data: {
        code: 'quota_exceeded',
        resource: 'active_habits'
      }
    });
  }

  if (message.includes('quota_exceeded:story_items')) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Story items quota exceeded',
      data: {
        code: 'quota_exceeded',
        resource: 'story_items'
      }
    });
  }

  if (message.includes('quota_exceeded:storage_bytes')) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Storage quota exceeded',
      data: {
        code: 'quota_exceeded',
        resource: 'storage_bytes'
      }
    });
  }

  if (message.includes('quota_exceeded:reminder_schedules')) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Reminder schedules quota exceeded',
      data: {
        code: 'quota_exceeded',
        resource: 'reminder_schedules'
      }
    });
  }

  throw error;
}
