import type { ResurfacingCardPayload, ResurfacingLookbackKind, ResurfacingSourceKind } from './home'
import { semanticPlainText } from './weeklyReview'

export const analyticsEventNames = [
  'public_entry_viewed', 'signup_completed', 'activation_completed', 'story_viewed',
  'notification_permission_result', 'day_logged', 'first_journal_entry', 'first_habit_created',
  'first_memory_saved', 'on_this_day_viewed', 'on_this_day_clicked', 'storage_quota_hit',
  'life_setup_offered', 'life_setup_started', 'life_setup_source_selected', 'life_setup_extraction_result',
  'life_setup_review_opened', 'life_setup_committed', 'life_setup_discarded',
  'paywall_viewed', 'paywall_dismissed', 'billing_plan_selected', 'purchase_started', 'purchase_pending',
  'purchase_failed', 'purchase_restored', 'billing_trial_started', 'billing_trial_converted',
  'billing_verified_purchase', 'billing_renewed', 'billing_renewal_failed', 'billing_renewal_recovered',
  'billing_cancellation_requested', 'billing_cancellation_reversed', 'billing_entitlement_expired',
  'billing_refunded_or_revoked', 'billing_product_changed', 'billing_subscription_transfer',
  'billing_subscription_extended', 'quota_approaching', 'quota_hit', 'quota_upgrade_converted',
  'billing_usage_snapshot', 'notification_eligibility', 'notification_queued', 'notification_accepted',
  'notification_failed', 'notification_unknown', 'notification_received', 'notification_opened',
  'notification_preference_changed', 'weekly_review_viewed', 'weekly_reflection_saved',
  'retention_action_completed', 'notification_attributed_action',
  'dictation_capability', 'dictation_started', 'dictation_ended', 'dictation_completed'
] as const

export type AnalyticsEventName = typeof analyticsEventNames[number]
export type AnalyticsScalar = string | number | boolean | null
export type AnalyticsProperties = Record<string, AnalyticsScalar | undefined>
export type AnalyticsPropertyPolicy = {
  sources?: ReadonlySet<string>
  media?: ReadonlySet<string>
  campaigns?: ReadonlySet<string>
  productIds?: ReadonlySet<string>
  offeringIds?: ReadonlySet<string>
}

const eventNames = new Set<string>(analyticsEventNames)
const propertyContracts: Record<AnalyticsEventName, readonly string[]> = {
  public_entry_viewed: ['surface', 'source', 'medium', 'campaign'],
  signup_completed: ['source', 'medium', 'campaign'],
  activation_completed: ['activation_version', 'hours_to_activation', 'story_count_band'],
  story_viewed: ['source', 'occurrence_id', 'story_count_band'],
  notification_permission_result: ['platform', 'result'],
  day_logged: ['source'], first_journal_entry: ['source'], first_habit_created: ['source'], first_memory_saved: ['source'],
  on_this_day_viewed: ['source', 'layout', 'lookbackKind', 'sourceKind'],
  on_this_day_clicked: ['source', 'layout', 'lookbackKind', 'sourceKind'],
  storage_quota_hit: ['resource', 'usage', 'limit', 'requested_delta', 'platform'],
  life_setup_offered: ['platform'],
  life_setup_started: ['platform', 'outcome_code'],
  life_setup_source_selected: ['platform', 'source_kind'],
  life_setup_extraction_result: ['source_kind', 'outcome_code', 'proposal_count', 'issue_count', 'token_count', 'model', 'prompt_version', 'duration_bucket'],
  life_setup_review_opened: ['platform', 'source_kind', 'proposal_count'],
  life_setup_committed: ['source_kind', 'proposal_count', 'selected_count', 'excluded_count', 'edit_count', 'issue_count', 'duration_bucket', 'outcome_code'],
  life_setup_discarded: ['outcome_code'],
  paywall_viewed: ['trigger', 'resource', 'platform'], paywall_dismissed: ['trigger', 'resource', 'platform'],
  billing_plan_selected: ['cadence', 'product_id', 'offering_id', 'eligible_trial', 'platform'],
  purchase_started: ['cadence', 'product_id', 'offering_id', 'eligible_trial', 'platform'],
  purchase_pending: ['cadence', 'platform'], purchase_failed: ['cadence', 'platform', 'reason'],
  purchase_restored: ['provider', 'cadence', 'platform'],
  billing_trial_started: ['provider', 'cadence', 'product_id', 'platform', 'attributed_resource'],
  billing_trial_converted: ['provider', 'cadence', 'product_id', 'platform', 'attributed_resource'],
  billing_verified_purchase: ['provider', 'cadence', 'product_id', 'platform', 'attributed_resource'],
  billing_renewed: ['provider', 'cadence', 'product_id', 'platform', 'attributed_resource'],
  billing_renewal_failed: ['provider', 'cadence', 'product_id', 'platform', 'attributed_resource'],
  billing_renewal_recovered: ['provider', 'cadence', 'product_id', 'platform', 'attributed_resource'],
  billing_cancellation_requested: ['provider', 'cadence', 'product_id', 'platform', 'attributed_resource'],
  billing_cancellation_reversed: ['provider', 'cadence', 'product_id', 'platform', 'attributed_resource'],
  billing_entitlement_expired: ['provider', 'cadence', 'product_id', 'platform', 'attributed_resource'],
  billing_refunded_or_revoked: ['provider', 'cadence', 'product_id', 'platform', 'attributed_resource'],
  billing_product_changed: ['provider', 'cadence', 'product_id', 'platform', 'attributed_resource'],
  billing_subscription_transfer: ['provider', 'cadence', 'product_id', 'platform', 'attributed_resource'],
  billing_subscription_extended: ['provider', 'cadence', 'product_id', 'platform', 'attributed_resource'],
  quota_approaching: ['resource', 'usage', 'limit', 'platform'],
  quota_hit: ['resource', 'usage', 'limit', 'requested_delta', 'platform'],
  quota_upgrade_converted: ['resource', 'platform'],
  billing_usage_snapshot: ['active_habits', 'story_items', 'storage_used_bytes', 'storage_reserved_bytes'],
  notification_eligibility: ['category', 'platform', 'reason', 'source_kind', 'plan', 'review_activity_band', 'review_count_band', 'occurrence_id', 'stage'],
  notification_queued: ['category', 'platform', 'reason', 'source_kind', 'plan', 'occurrence_id', 'stage'],
  notification_accepted: ['category', 'platform', 'reason', 'source_kind', 'occurrence_id', 'timing_ms', 'delay_ms', 'stage'],
  notification_failed: ['category', 'platform', 'reason', 'source_kind', 'occurrence_id', 'timing_ms', 'delay_ms', 'stage'],
  notification_unknown: ['category', 'platform', 'reason', 'source_kind', 'occurrence_id', 'timing_ms', 'delay_ms', 'stage'],
  notification_received: ['category', 'platform', 'reason', 'source_kind', 'occurrence_id', 'delay_ms', 'stage'],
  notification_opened: ['category', 'platform', 'reason', 'source_kind', 'occurrence_id', 'delay_ms', 'stage'],
  notification_preference_changed: ['category', 'platform', 'reason', 'plan'],
  weekly_review_viewed: ['review_activity_band', 'review_count_band'],
  weekly_reflection_saved: ['review_activity_band', 'review_count_band', 'action_kind'],
  retention_action_completed: ['action_kind'],
  notification_attributed_action: ['category', 'source_kind', 'occurrence_id', 'action_kind', 'delay_ms'],
  dictation_capability: ['platform', 'capability'],
  dictation_started: ['surface', 'platform', 'language_category'],
  dictation_ended: ['surface', 'platform', 'language_category', 'duration_bucket', 'outcome', 'failure'],
  dictation_completed: ['surface', 'platform', 'language_category', 'duration_bucket']
}

const enums: Record<string, ReadonlySet<string>> = {
  surface: new Set(['landing', 'pricing', 'auth']),
  source: new Set(['confirm', 'habits', 'home', 'journal', 'story', 'landing', 'pricing', 'auth', 'direct', 'other', 'unknown']),
  platform: new Set(['ios', 'android', 'web', 'server', 'unknown']),
  result: new Set(['granted', 'denied', 'unknown']),
  story_count_band: new Set(['3', '4-7', '8+']),
  layout: new Set(['photo-full-caption', 'photo-duo', 'text-feature', 'story-feature', 'habit-metric']),
  lookbackKind: new Set(['recent-day', 'recent-two-days', 'recent-three-days', 'exact-year', 'exact-half-year', 'exact-week-test', 'exact-month-test', 'exact-quarter-test', 'week-year', 'elapsed-anniversary']),
  sourceKind: new Set(['journal-day', 'media-day', 'story-event', 'phase-start', 'habit-milestone']),
  source_kind: new Set(['life_setup_text', 'life_setup_audio', 'journal-day', 'media-day', 'story-event', 'phase-start', 'habit-milestone', 'habit-reminder']),
  outcome_code: new Set(['new', 'resumed', 'review', 'late_review', 'late_committed', 'late_discarded', 'late_expired', 'committed', 'discarded', 'provider_quota', 'provider_unavailable', 'provider_rejected', 'provider_response_too_large', 'invalid_provider_response', 'context_limit', 'no_items', 'unsupported_audio', 'token_limit', 'refused', 'truncated', 'invalid_output', 'provider_timeout', 'extraction_failed']),
  duration_bucket: new Set(['under_5s', '5_to_15s', '15_to_30s', '30s_plus', 'under_15s', '15s_plus', 'under_10m', '10m_to_1h', '1h_plus']),
  model: new Set(['gemini-2.5-flash', 'gemini-3.8-flash']), prompt_version: new Set(['life-setup-v1']),
  trigger: new Set(['contextual', 'acquisition']),
  resource: new Set(['active_habits', 'story_items', 'storage_bytes', 'reminder_schedules']),
  cadence: new Set(['monthly', 'annual']), provider: new Set(['paddle', 'apple', 'google', 'multiple']),
  reason: new Set(['cancelled', 'pending', 'account_mismatch', 'failed', 'enabled', 'disabled', 'eligible', 'not_eligible', 'opened', 'received', 'provider_accepted', 'suppressed', 'account_opt_out', 'schedule_obsolete', 'quiet_hours', 'quiet_after_break', 'pro_required', 'today_recently_active', 'checkin_already_complete', 'habit_missing', 'habit_not_active_or_due', 'habit_period_satisfied', 'habit_has_no_goal', 'resurfacing_empty', 'resurfacing_low_confidence', 'resurfacing_changed', 'resurfacing_seen', 'resurfacing_weekly_budget', 'resurfacing_source_cooldown', 'weekly_insufficient_activity', 'weekly_activity_unknown', 'weekly_already_viewed', 'weekly_empty_review', 'evaluation_unavailable', 'concurrent_priority', 'user_schedule_priority', 'daily_budget', 'delivery_spacing', 'invalid_outbox_payload', 'reactivation_cycle_changed', 'content_or_entitlement_changed', 'target_unavailable', 'submission_budget_or_lease', 'opt_out_or_device_changed', 'transient_expired', 'all_tokens_invalid', 'occurrence_expired', 'missing_credentials', 'unsupported_runtime', 'fcm_oauth_rejected', 'fcm_rejected', 'fcm_oauth_timeout', 'fcm_oauth_failed', 'fcm_response_unknown', 'fcm_send_timeout', 'fcm_transport_unknown', 'submission_worker_lost', 'dispatch_exception']),
  plan: new Set(['free', 'pro']),
  review_activity_band: new Set(['unknown', '0-1', '2-3', '4-7']), review_count_band: new Set(['0', '1-3', '4-10']),
  action_kind: new Set(['journal', 'habit', 'story', 'media', 'review_view', 'reflection_save']), stage: new Set(['3', '7']),
  category: new Set(['master', 'checkin', 'habit', 'weekly_reflection', 'custom', 'resurfacing', 'reactivation']),
  attributed_resource: new Set(['active_habits', 'story_items', 'storage_bytes', 'reminder_schedules']),
  capability: new Set(['available', 'unavailable']),
  outcome: new Set(['completed', 'failed', 'cancelled', 'no_speech', 'interrupted']),
  failure: new Set(['permission_denied', 'unavailable', 'unsupported_language', 'network', 'busy', 'start_timeout', 'cleanup_timeout', 'native_error']),
  language_category: new Set(['ar', 'bn', 'de', 'en', 'es', 'fa', 'fr', 'hi', 'id', 'it', 'ja', 'ko', 'mr', 'pt', 'ru', 'ta', 'te', 'th', 'tr', 'ur', 'vi', 'zh', 'other', 'unknown'])
}

const dictationSurfaces = new Set(['today_summary', 'journal_summary', 'journal_entry', 'story_description', 'weekly_reflection'])

const numericBounds: Record<string, number> = {
  activation_version: 1,
  hours_to_activation: 168,
  proposal_count: 1_000,
  selected_count: 1_000,
  excluded_count: 1_000,
  edit_count: 1_000,
  issue_count: 1_000,
  token_count: 1_000_000,
  usage: 100 * 1024 ** 4,
  limit: 100 * 1024 ** 4,
  requested_delta: 100 * 1024 ** 4,
  active_habits: 1_000_000,
  story_items: 1_000_000,
  storage_used_bytes: 100 * 1024 ** 4,
  storage_reserved_bytes: 100 * 1024 ** 4,
  timing_ms: 31 * 24 * 60 * 60_000,
  delay_ms: 31 * 24 * 60 * 60_000
}

export function isOpaqueAnalyticsId(value: unknown) {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
}

export function isAnalyticsEventName(value: unknown): value is AnalyticsEventName {
  return typeof value === 'string' && eventNames.has(value)
}

export function sanitizeAnalyticsProperties(eventName: AnalyticsEventName, properties?: AnalyticsProperties | null, policy: AnalyticsPropertyPolicy = {}) {
  if (!isAnalyticsEventName(eventName)) return {}
  const allowed = new Set(propertyContracts[eventName])
  const result: Record<string, AnalyticsScalar> = {}
  for (const [key, value] of Object.entries(properties ?? {})) {
    if (!allowed.has(key) || value === undefined || value === null) continue
    if (eventName.startsWith('dictation_') && key === 'surface') {
      if (typeof value === 'string' && dictationSurfaces.has(value)) result[key] = value
      continue
    }
    if (eventName.startsWith('dictation_') && key === 'platform') {
      if (value === 'android' || value === 'ios' || value === 'unknown') result[key] = value
      continue
    }
    if (eventName.startsWith('dictation_') && key === 'duration_bucket') {
      if (value === 'under_5s' || value === '5_to_15s' || value === '15_to_30s' || value === '30s_plus') result[key] = value
      continue
    }
    if (numericBounds[key] !== undefined) {
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
        if (key === 'activation_version') {
          if (value === 1) result[key] = 1
          continue
        }
        const bounded = Math.min(Math.trunc(value), numericBounds[key])
        result[key] = bounded
      }
      continue
    }
    if (key === 'eligible_trial') {
      if (typeof value === 'boolean') result[key] = value
      continue
    }
    if (key === 'occurrence_id') {
      if (isOpaqueAnalyticsId(value)) result[key] = value
      continue
    }
    const configured = key === 'medium' ? policy.media : key === 'campaign' ? policy.campaigns
      : key === 'product_id' ? policy.productIds : key === 'offering_id' ? policy.offeringIds
      : undefined
    if (configured) {
      if (value === 'unknown' || (typeof value === 'string' && configured.has(value))) result[key] = value
      continue
    }
    if (key === 'source' && (eventName === 'public_entry_viewed' || eventName === 'signup_completed') && policy.sources) {
      if (typeof value === 'string' && (['direct', 'other', 'unknown'].includes(value) || policy.sources.has(value))) result[key] = value
      continue
    }
    if (typeof value === 'string' && enums[key]?.has(value)) result[key] = value
  }
  if (eventName === 'dictation_ended' && result.outcome !== 'failed') delete result.failure
  return result
}

export type AnalyticsUserProperties = Partial<{ entries_count: number; memories_saved_count: number; days_active_7d: number; days_active_30d: number }>
export type AnalyticsSource = 'confirm' | 'habits' | 'home' | 'journal' | 'story'
export type AnalyticsResurfacingLayout = ResurfacingCardPayload['layout']
export type OnThisDayAnalyticsProperties = { source: 'home'; layout: AnalyticsResurfacingLayout; lookbackKind: ResurfacingLookbackKind; sourceKind: ResurfacingSourceKind }

export function compactAnalyticsProperties(properties?: AnalyticsProperties | null) {
  void properties
  return {} as Record<string, AnalyticsScalar>
}
export function compactAnalyticsUserProperties(properties?: AnalyticsUserProperties | null) {
  void properties
  return {} as AnalyticsUserProperties
}
export function hasJournalLikeContent(value: { journalEntry?: string | null; text?: string | null }) {
  return Boolean(semanticPlainText(value.text) || semanticPlainText(value.journalEntry))
}
export function toOnThisDayAnalyticsProperties(card: ResurfacingCardPayload): OnThisDayAnalyticsProperties {
  return { source: 'home', layout: card.layout, lookbackKind: card.lookbackKind, sourceKind: card.sourceKind }
}
