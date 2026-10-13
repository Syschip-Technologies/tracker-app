/**
 * Invariants:
 * Resurfacing source kind maps to a fixed semantic accent (journal / story / phase / habit) with matching --home-resurfacing-* tint; neutral palettes and media orientation never change it. Journal card accents resolve from status selections through resolveJournalStatusTint; never flatten either to a palette color or reimplement the color-mix locally.
 */
import type { HomeJournalCard, ResurfacingSourceKind } from '~~/lib/domain/home'
import type { JournalStatusSeries } from '~~/lib/domain/journal'
import { resolveJournalStatusTint } from '~~/lib/domain/journal'
import { journalSwatchColorValue } from '~/utils/journalUi'

export type HomeResurfacingAccent = 'journal' | 'story' | 'phase' | 'habit'

export const resolveHomeJournalAccent = (value: {
  color?: HomeJournalCard['color'] | null
  statusSeries: JournalStatusSeries[]
  statusSelections?: unknown
  preferredSeriesId?: string | null
}) => {
  const tint = resolveJournalStatusTint(value)
  return tint
    ? { ...tint, colorValue: journalSwatchColorValue(tint.swatch) }
    : null
}

export type HomeJournalAccent = NonNullable<ReturnType<typeof resolveHomeJournalAccent>>

export const resolveHomeResurfacingAccent = (
  sourceKind: ResurfacingSourceKind
): HomeResurfacingAccent => {
  if (sourceKind === 'habit-milestone') return 'habit'
  if (sourceKind === 'phase-start') return 'phase'
  if (sourceKind === 'story-event') return 'story'
  return 'journal'
}
