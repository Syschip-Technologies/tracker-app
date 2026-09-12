import type { ResurfacingCardPayload, ResurfacingLookbackKind, ResurfacingSourceKind } from './home'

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
  'billing_usage_snapshot'
] as const

export type AnalyticsEventName = typeof analyticsEventNames[number]
export type AnalyticsScalar = string | number | boolean | null
export type AnalyticsProperties = Record<string, AnalyticsScalar | undefined>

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
  return Boolean((value.text ?? '').trim() || (value.journalEntry ?? '').trim())
}

export function toOnThisDayAnalyticsProperties(card: ResurfacingCardPayload): OnThisDayAnalyticsProperties {
  return {
    source: 'home',
    layout: card.layout,
    lookbackKind: card.lookbackKind,
    sourceKind: card.sourceKind
  }
}
