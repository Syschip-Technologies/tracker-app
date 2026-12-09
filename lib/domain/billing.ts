import { z } from 'zod';

/** The paid plan RevenueCat verifies. `free` means "not paying", never a product (T0051). */
export const planIdSchema = z.enum(['free', 'pro']);
export type PlanId = z.infer<typeof planIdSchema>;

/** What the account can do now (T0051): paid Pro, the one-time free trial, or the read-only archive
 * after a trial that ended without a purchase. There is no permanent free plan. */
export const accessPlanSchema = z.enum(['pro', 'trial', 'archive']);
export type AccessPlan = z.infer<typeof accessPlanSchema>;

export const TRIAL_DURATION_DAYS = 7;
export const TRIAL_DURATION_MS = TRIAL_DURATION_DAYS * 24 * 60 * 60 * 1000;
/** The pre-expiry reminder goes out once, about this long before the trial ends. */
export const TRIAL_REMINDER_LEAD_MS = 24 * 60 * 60 * 1000;

export const billingCadenceSchema = z.enum(['monthly', 'annual']);
export type BillingCadence = z.infer<typeof billingCadenceSchema>;

/** 'promotional': Pro granted in RevenueCat (app testers), never a purchase. */
export const billingSourceSchema = z.enum(['web', 'apple', 'google', 'promotional', 'multiple']);
export type BillingSource = z.infer<typeof billingSourceSchema>;

export const billingAccessStatusSchema = z.enum([
  'trial',
  'archived',
  'confirmed_pro',
  'purchase_pending',
  'verification_unavailable'
]);
export type BillingAccessStatus = z.infer<typeof billingAccessStatusSchema>;

export const subscriptionLifecycleStateSchema = z.enum([
  'active',
  'trial',
  'grace',
  'billing_issue',
  'canceled',
  'expired',
  'refunded',
  'revoked'
]);
export type SubscriptionLifecycleState = z.infer<typeof subscriptionLifecycleStateSchema>;

export const quotaResourceSchema = z.enum([
  'active_habits',
  'story_items',
  'storage_bytes'
]);
export type QuotaResource = z.infer<typeof quotaResourceSchema>;

export const quotaExceededErrorSchema = z.object({
  code: z.literal('quota_exceeded'),
  resource: quotaResourceSchema,
  used: z.number().int().nonnegative(),
  limit: z.number().int().nonnegative(),
  requestedDelta: z.number().int().nonnegative(),
  remainingCapacity: z.number().int().nonnegative()
});
export type QuotaExceededErrorData = z.infer<typeof quotaExceededErrorSchema>;

/** A content write in the archive (trial ended, no purchase). */
export const accessArchivedErrorSchema = z.object({
  code: z.literal('access_archived'),
  message: z.string()
});
export type AccessArchivedErrorData = z.infer<typeof accessArchivedErrorSchema>;

export const billingUnavailableErrorSchema = z.object({
  code: z.literal('billing_unavailable'),
  message: z.string()
});
export type BillingUnavailableErrorData = z.infer<typeof billingUnavailableErrorSchema>;

/** Pro's counts are unlimited (owner, 2026-10-30). The enforcement path (server checks and D1 triggers, fed from
 * billing_plan_limits) stays in place with a ceiling no real archive can reach; show it as "Unlimited". */
export const UNLIMITED_COUNT = 1_000_000_000;
export const isUnlimitedCount = (limit: number) => limit >= UNLIMITED_COUNT;

export const PLAN_LIMITS = {
  pro: {
    maxActiveHabits: UNLIMITED_COUNT,
    maxStoryItems: UNLIMITED_COUNT,
    maxStorageBytes: 20_000_000_000 // 20 GB (decimal, including originals and previews)
  },
  /** Pro, with less storage to cap the cost of throwaway trial accounts. */
  trial: {
    maxActiveHabits: 200,
    maxStoryItems: 5_000,
    maxStorageBytes: 2_000_000_000 // 2 GB
  },
  /** Nothing new: the archive keeps everything viewable, exportable and deletable. */
  archive: {
    maxActiveHabits: 0,
    maxStoryItems: 0,
    maxStorageBytes: 0
  }
} as const;
// Reminders are not a plan limit: every plan gets one Check-in, one Memories schedule and one
// reminder per active habit (enforced as data integrity in the reminders repository and triggers).

export const BILLING_POLICY_VERSION = 1;
export const DEVELOPMENT_PLAN_OVERRIDE_PRODUCT_ID = 'allmydays_development_plan_override';

export type PlanLimits = typeof PLAN_LIMITS[AccessPlan];

export const billingUsageSummarySchema = z.object({
  activeHabits: z.object({
    used: z.number().int().nonnegative(),
    limit: z.number().int().nonnegative(),
    isApproachingQuota: z.boolean(),
    isAtOrOverQuota: z.boolean()
  }),
  storyItems: z.object({
    used: z.number().int().nonnegative(),
    limit: z.number().int().nonnegative(),
    isApproachingQuota: z.boolean(),
    isAtOrOverQuota: z.boolean()
  }),
  storageBytes: z.object({
    usedBytes: z.number().int().nonnegative(),
    reservedBytes: z.number().int().nonnegative(),
    totalChargedBytes: z.number().int().nonnegative(),
    limitBytes: z.number().int().nonnegative(),
    isApproachingQuota: z.boolean(),
    isAtOrOverQuota: z.boolean()
  })
});
export type BillingUsageSummary = z.infer<typeof billingUsageSummarySchema>;

export const billingStatusResponseSchema = z.object({
  quotaEnforcementEnabled: z.boolean(),
  accessStatus: billingAccessStatusSchema,
  isPro: z.boolean(),
  plan: accessPlanSchema,
  /** The account's one free trial; null only before it starts. */
  trial: z.object({ startsAt: z.string(), endsAt: z.string() }).nullable(),
  cadence: billingCadenceSchema.nullable(),
  source: billingSourceSchema.nullable(),
  subscriptionState: subscriptionLifecycleStateSchema.nullable(),
  trialEndsAt: z.string().nullable(),
  hasUsedTrial: z.boolean(),
  currentPeriodEndsAt: z.string().nullable(),
  cancelAtPeriodEnd: z.boolean(),
  lastVerifiedAt: z.string().nullable(),
  pendingSync: z.boolean(),
  subscriptions: z.array(z.object({
    source: z.enum(['web', 'apple', 'google', 'promotional']),
    /** 'sandbox' on production marks operator-approved test access (T0034), never revenue. */
    providerEnvironment: z.enum(['sandbox', 'production']),
    productId: z.string(),
    /** Null for granted (promotional) Pro. */
    cadence: billingCadenceSchema.nullable(),
    state: subscriptionLifecycleStateSchema,
    currentPeriodEndsAt: z.string().nullable(),
    cancelAtPeriodEnd: z.boolean(),
    isActive: z.boolean(),
    paid: z.boolean().optional()
  })),
  purchaseChannels: z.object({
    web: z.object({ enabled: z.boolean(), reason: z.string().nullable() }),
    apple: z.object({ enabled: z.boolean(), reason: z.string().nullable() }),
    google: z.object({ enabled: z.boolean(), reason: z.string().nullable() })
  }),
  usage: billingUsageSummarySchema,
  capabilities: z.object({
    /** False in the archive while enforcement is on: content can be viewed, exported and deleted only. */
    canWrite: z.boolean(),
    canCreateHabit: z.boolean(),
    canCreateStoryItem: z.boolean()
  })
});
export type BillingStatusResponse = z.infer<typeof billingStatusResponseSchema>;

/** Verified as not paying (in the trial or the archive), so a purchase may start. `isPro` stays
 * paid-only: trial access must never read as a confirmed purchase (T0051). */
export function isPurchasableAccess(accessStatus: BillingAccessStatus | null | undefined) {
  return accessStatus === 'trial' || accessStatus === 'archived';
}

/** A subscription the account paid for, for archive copy ("Pro ended" vs "Trial ended"). Mirrors the server's
 * trial-consumption rule (trialConsumingEvidence): grants and unpaid store trials are not purchases, a refund is. */
export function isPaidSubscription(item: BillingStatusResponse['subscriptions'][number]) {
  return item.source !== 'promotional' && (item.state === 'refunded' || (item.state !== 'trial' && item.paid !== false));
}

export const QUOTA_WARNING_RATIO = 0.8;

export function evaluateQuotaState(used: number, limit: number, requestedDelta = 0) {
  const remainingCapacity = Math.max(0, limit - used);
  const allowed = used + requestedDelta <= limit;
  const isApproachingQuota = limit > 0 && used / limit >= QUOTA_WARNING_RATIO;
  const isAtOrOverQuota = used >= limit;

  return {
    allowed,
    remainingCapacity,
    isApproachingQuota,
    isAtOrOverQuota
  };
}

export function formatBytes(bytes: number, decimals = 1): string {
  if (bytes <= 0) return '0 B';
  const k = 1000;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const value = (bytes / Math.pow(k, i)).toFixed(decimals);
  return `${Number.parseFloat(value)} ${sizes[i]}`;
}

/** Annual-offer framing (T0049): the monthly equivalent of the annual price, and the saving against
 * 12 monthly payments, worked out from the offers' numeric amounts (never hard-coded). The saving is
 * null when the monthly offer is missing, the currencies differ, or the annual plan saves nothing. */
export function annualPlanFraming(
  annual: { amount: number; currency: string } | null | undefined,
  monthly: { amount: number; currency: string } | null | undefined,
  locale?: string
) {
  if (!annual || !(annual.amount > 0)) return null;
  const comparable = monthly && monthly.currency === annual.currency && monthly.amount > 0;
  const saving = comparable ? Math.round((1 - annual.amount / (monthly.amount * 12)) * 100) : 0;
  const savingPercent = saving > 0 ? saving : null;
  const perMonth = annual.amount / 12;
  // Large-unit currencies (₹166.58) read better whole; cents stay for $4.17.
  const digits = perMonth >= 100 ? 0 : 2;
  const monthlyEquivalent = new Intl.NumberFormat(locale, {
    style: 'currency', currency: annual.currency, minimumFractionDigits: digits, maximumFractionDigits: digits
  }).format(perMonth);
  return { monthlyEquivalent, savingPercent };
}
