import { z } from 'zod';

export const planIdSchema = z.enum(['free', 'pro']);
export type PlanId = z.infer<typeof planIdSchema>;

export const billingCadenceSchema = z.enum(['monthly', 'annual']);
export type BillingCadence = z.infer<typeof billingCadenceSchema>;

export const billingSourceSchema = z.enum(['paddle', 'apple', 'google', 'multiple']);
export type BillingSource = z.infer<typeof billingSourceSchema>;

export const billingAccessStatusSchema = z.enum([
  'confirmed_free',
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
  'storage_bytes',
  'reminder_schedules'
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

export const billingUnavailableErrorSchema = z.object({
  code: z.literal('billing_unavailable'),
  message: z.string()
});
export type BillingUnavailableErrorData = z.infer<typeof billingUnavailableErrorSchema>;

export const PLAN_LIMITS = {
  free: {
    maxActiveHabits: 3,
    maxStoryItems: 8,
    maxStorageBytes: 250_000_000, // 250 MB
    maxAccountSchedules: 1,
    maxHabitSchedules: 3, // one per habit; retained habits remain eligible after downgrade
    allowCustomSchedules: false,
    allowHabitSchedules: true,
    maxDailyResurfacingNotifications: 1,
    maxWeeklyResurfacingNotifications: 3
  },
  pro: {
    maxActiveHabits: 200, // safety cap
    maxStoryItems: 5_000, // safety cap
    maxStorageBytes: 20_000_000_000, // 20 GB (decimal, including originals and previews)
    maxAccountSchedules: 5,
    maxHabitSchedules: 200, // follows the active-habit safety cap, not a separate quota
    allowCustomSchedules: true,
    allowHabitSchedules: true,
    maxDailyResurfacingNotifications: 1,
    maxWeeklyResurfacingNotifications: 3
  }
} as const;

export const BILLING_POLICY_VERSION = 1;
export const DEVELOPMENT_PLAN_OVERRIDE_PRODUCT_ID = 'allmydays_development_plan_override';

export type PlanLimits = typeof PLAN_LIMITS[PlanId];

export function getPlanLimits(isPro: boolean): PlanLimits {
  return isPro ? PLAN_LIMITS.pro : PLAN_LIMITS.free;
}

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
  }),
  reminderSchedules: z.object({
    accountSchedulesUsed: z.number().int().nonnegative(),
    accountSchedulesLimit: z.number().int().nonnegative(),
    habitSchedulesUsed: z.number().int().nonnegative(),
    habitSchedulesLimit: z.number().int().nonnegative()
  })
});
export type BillingUsageSummary = z.infer<typeof billingUsageSummarySchema>;

export const billingStatusResponseSchema = z.object({
  quotaEnforcementEnabled: z.boolean(),
  accessStatus: billingAccessStatusSchema,
  isPro: z.boolean(),
  plan: planIdSchema,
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
    source: z.enum(['paddle', 'apple', 'google']),
    productId: z.string(),
    cadence: billingCadenceSchema,
    state: subscriptionLifecycleStateSchema,
    currentPeriodEndsAt: z.string().nullable(),
    cancelAtPeriodEnd: z.boolean(),
    isActive: z.boolean()
  })),
  purchaseChannels: z.object({
    paddle: z.object({ enabled: z.boolean(), reason: z.string().nullable() }),
    apple: z.object({ enabled: z.boolean(), reason: z.string().nullable() }),
    google: z.object({ enabled: z.boolean(), reason: z.string().nullable() })
  }),
  usage: billingUsageSummarySchema,
  capabilities: z.object({
    canCreateHabit: z.boolean(),
    canCreateStoryItem: z.boolean(),
    canCreateAccountSchedule: z.boolean(),
    canCreateHabitSchedule: z.boolean()
  })
});
export type BillingStatusResponse = z.infer<typeof billingStatusResponseSchema>;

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
