import type { ResurfacingCardPayload, ResurfacingLookbackKind, ResurfacingSourceKind } from './home'

export const analyticsEventNames = [
  'signup_completed',
  'day_logged',
  'first_journal_entry',
  'first_habit_created',
  'first_memory_saved',
  'on_this_day_viewed',
  'on_this_day_clicked',
  'storage_quota_hit'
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

export type AnalyticsSource = 'confirm' | 'habits' | 'home' | 'journal' | 'milestones'
export type AnalyticsResurfacingLayout =
  | 'landscape-snippet'
  | 'portrait-snippet'
  | 'portrait-text'
  | 'text-only'

export type OnThisDayAnalyticsProperties = {
  source: 'home'
  layout: AnalyticsResurfacingLayout
  lookbackKind: ResurfacingLookbackKind
  sourceKind: ResurfacingSourceKind
}

const resurfacingLayoutMap = {
  'landscape-photo-snippet': 'landscape-snippet',
  'portrait-photo-snippet': 'portrait-snippet',
  'portrait-photo-long-text': 'portrait-text',
  'long-text-only': 'text-only'
} as const satisfies Record<ResurfacingCardPayload['layout'], AnalyticsResurfacingLayout>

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
    layout: resurfacingLayoutMap[card.layout],
    lookbackKind: card.lookbackKind,
    sourceKind: card.sourceKind
  }
}
