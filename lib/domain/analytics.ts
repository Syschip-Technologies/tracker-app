import type { ResurfacingCardPayload, ResurfacingLookbackKind, ResurfacingSourceKind } from './home'
import { semanticPlainText } from './weeklyReview'

export const analyticsEventNames = [
  'signup_completed',
  'day_logged',
  'first_journal_entry',
  'first_habit_created',
  'first_memory_saved',
  'on_this_day_viewed',
  'on_this_day_clicked',
  'storage_quota_hit',
  'life_setup_offered',
  'life_setup_started',
  'life_setup_source_selected',
  'life_setup_extraction_result',
  'life_setup_review_opened',
  'life_setup_committed',
  'life_setup_discarded',
  'paywall_viewed',
  'paywall_dismissed',
  'billing_plan_selected',
  'purchase_started',
  'purchase_pending',
  'purchase_failed',
  'purchase_restored',
  'billing_trial_started',
  'billing_trial_converted',
  'billing_verified_purchase',
  'billing_renewed',
  'billing_renewal_failed',
  'billing_renewal_recovered',
  'billing_cancellation_requested',
  'billing_cancellation_reversed',
  'billing_entitlement_expired',
  'billing_refunded_or_revoked',
  'billing_product_changed',
  'billing_subscription_transfer',
  'billing_subscription_extended',
  'quota_approaching',
  'quota_hit',
  'quota_upgrade_converted',
  'billing_usage_snapshot',
  'notification_eligibility',
  'notification_queued',
  'notification_accepted',
  'notification_failed',
  'notification_unknown',
  'notification_received',
  'notification_opened',
  'notification_preference_changed',
  'weekly_review_viewed',
  'weekly_reflection_saved',
  'retention_action_completed',
  'notification_attributed_action'
] as const

export type AnalyticsEventName = typeof analyticsEventNames[number]
export type AnalyticsScalar = string | number | boolean | null
export type AnalyticsProperties = Record<string, AnalyticsScalar | undefined>

export const retentionAnalyticsEventNames = [
  'notification_eligibility', 'notification_queued', 'notification_accepted',
  'notification_failed', 'notification_unknown', 'notification_received',
  'notification_opened', 'notification_preference_changed', 'weekly_review_viewed', 'weekly_reflection_saved',
  'retention_action_completed', 'notification_attributed_action'
] as const satisfies readonly AnalyticsEventName[]

const retentionAnalyticsEvents = new Set<string>(retentionAnalyticsEventNames)
const retentionAnalyticsPropertyKeys = new Set([
  'category', 'platform', 'reason', 'source_kind', 'plan', 'review_activity_band',
  'review_count_band', 'timing_ms', 'delay_ms', 'occurrence_id', 'action_kind', 'stage'
])
const retentionEnumProperties: Record<string, ReadonlySet<string>> = {
  category: new Set(['master', 'checkin', 'habit', 'weekly_reflection', 'custom', 'resurfacing', 'reactivation']),
  platform: new Set(['ios', 'android', 'web', 'server', 'unknown']),
  plan: new Set(['free', 'pro']),
  review_activity_band: new Set(['unknown', '0-1', '2-3', '4-7']),
  review_count_band: new Set(['0', '1-3', '4-10']),
  action_kind: new Set(['journal', 'habit', 'story', 'media', 'review_view', 'reflection_save']),
  stage: new Set(['3', '7']),
  source_kind: new Set(['journal-day', 'media-day', 'story-event', 'phase-start', 'habit-milestone', 'habit-reminder']),
  reason: new Set([
    'enabled', 'disabled', 'eligible', 'not_eligible', 'opened', 'received', 'provider_accepted', 'suppressed',
    'account_opt_out', 'schedule_obsolete', 'quiet_hours', 'quiet_after_break', 'pro_required',
    'today_recently_active', 'checkin_already_complete', 'habit_missing', 'habit_not_active_or_due',
    'habit_period_satisfied', 'habit_has_no_goal', 'resurfacing_empty', 'resurfacing_low_confidence',
    'resurfacing_changed', 'resurfacing_seen', 'resurfacing_weekly_budget', 'resurfacing_source_cooldown',
    'weekly_insufficient_activity', 'weekly_activity_unknown', 'weekly_already_viewed', 'weekly_empty_review',
    'evaluation_unavailable', 'concurrent_priority', 'user_schedule_priority', 'daily_budget',
    'delivery_spacing', 'invalid_outbox_payload', 'reactivation_cycle_changed',
    'content_or_entitlement_changed', 'target_unavailable', 'submission_budget_or_lease',
    'opt_out_or_device_changed', 'transient_expired', 'all_tokens_invalid', 'occurrence_expired',
    'missing_credentials', 'unsupported_runtime', 'fcm_oauth_rejected', 'fcm_rejected',
    'fcm_oauth_timeout', 'fcm_oauth_failed', 'fcm_response_unknown', 'fcm_send_timeout',
    'fcm_transport_unknown', 'submission_worker_lost', 'dispatch_exception'
  ])
}

/** Notification/retention analytics has a deliberately closed property surface.
 * Unknown keys and malformed values are discarded before any transport or queue. */
export function sanitizeAnalyticsProperties(
  eventName: AnalyticsEventName,
  properties?: AnalyticsProperties | null
) {
  if (!retentionAnalyticsEvents.has(eventName)) return compactAnalyticsProperties(properties)
  const result: Record<string, AnalyticsScalar> = {}
  for (const [key, value] of Object.entries(properties ?? {})) {
    if (!retentionAnalyticsPropertyKeys.has(key) || value === undefined || value === null) continue
    if (key === 'timing_ms' || key === 'delay_ms') {
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) result[key] = Math.min(value, 31 * 24 * 60 * 60_000)
      continue
    }
    if (key === 'occurrence_id') {
      if (typeof value === 'string' && /^[A-Za-z0-9:_-]{1,160}$/.test(value)) result[key] = value
      continue
    }
    if (typeof value === 'string' && retentionEnumProperties[key]?.has(value)) result[key] = value
  }
  return result
}

export type AnalyticsUserProperties = Partial<{
  entries_count: number
  memories_saved_count: number
  days_active_7d: number
  days_active_30d: number
}>

export type AnalyticsSource = 'confirm' | 'habits' | 'home' | 'journal' | 'story'
export type AnalyticsResurfacingLayout = ResurfacingCardPayload['layout']

export type OnThisDayAnalyticsProperties = {
  source: 'home'
  layout: AnalyticsResurfacingLayout
  lookbackKind: ResurfacingLookbackKind
  sourceKind: ResurfacingSourceKind
}

export function compactAnalyticsProperties(
  properties?: AnalyticsProperties | null
): Record<string, AnalyticsScalar> {
  const entries = Object.entries(properties ?? {}).filter(([, value]) => {
    if (typeof value === 'undefined') return false
    if (typeof value === 'number') return Number.isFinite(value)
    return true
  })

  return Object.fromEntries(entries) as Record<string, AnalyticsScalar>
}

export function compactAnalyticsUserProperties(
  properties?: AnalyticsUserProperties | null
): AnalyticsUserProperties {
  return compactAnalyticsProperties(properties) as AnalyticsUserProperties
}

export function hasJournalLikeContent(value: { journalEntry?: string | null; text?: string | null }) {
  return Boolean(semanticPlainText(value.text) || semanticPlainText(value.journalEntry))
}

export function toOnThisDayAnalyticsProperties(card: ResurfacingCardPayload): OnThisDayAnalyticsProperties {
  return {
    source: 'home',
    layout: card.layout,
    lookbackKind: card.lookbackKind,
    sourceKind: card.sourceKind
  }
}
