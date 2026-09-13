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
  'weekly_review_viewed',
  'weekly_reflection_saved',
  'notification_attributed_action'
] as const

export type AnalyticsEventName = typeof analyticsEventNames[number]
export type AnalyticsScalar = string | number | boolean | null
export type AnalyticsProperties = Record<string, AnalyticsScalar | undefined>

export const retentionAnalyticsEventNames = [
  'notification_eligibility', 'notification_queued', 'notification_accepted',
  'notification_failed', 'notification_unknown', 'notification_received',
  'notification_opened', 'weekly_review_viewed', 'weekly_reflection_saved',
  'notification_attributed_action'
] as const satisfies readonly AnalyticsEventName[]

const retentionAnalyticsEvents = new Set<string>(retentionAnalyticsEventNames)
const retentionAnalyticsPropertyKeys = new Set([
  'category', 'platform', 'reason', 'source_kind', 'plan', 'review_activity_band',
  'review_count_band', 'timing_ms', 'delay_ms', 'occurrence_id', 'action_kind', 'stage'
])
const retentionEnumProperties: Record<string, ReadonlySet<string>> = {
  category: new Set(['checkin', 'habit', 'weekly_reflection', 'custom', 'resurfacing', 'reactivation']),
  platform: new Set(['ios', 'android', 'web', 'server', 'unknown']),
  plan: new Set(['free', 'pro']),
  review_activity_band: new Set(['unknown', '0-1', '2-3', '4-7']),
  review_count_band: new Set(['0', '1-3', '4-10']),
  action_kind: new Set(['journal', 'habit', 'story', 'media', 'review_view', 'reflection_save']),
  stage: new Set(['3', '7'])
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
    if (key === 'reason' || key === 'source_kind') {
      if (typeof value === 'string' && /^[a-z0-9_-]{1,64}$/.test(value)) result[key] = value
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
