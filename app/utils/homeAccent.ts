import type { HomeJournalCard, ResurfacingSourceKind } from '~~/lib/domain/home'
import type { JournalStatusSeries } from '~~/lib/domain/journal'
import { resolveJournalStatusTint } from '~~/lib/domain/journal'
import { journalSwatchColorValue } from '~/utils/journalUi'

export type HomeResurfacingAccent = 'journal' | 'story' | 'habit'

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
  if (sourceKind === 'story-event' || sourceKind === 'phase-start') return 'story'
  return 'journal'
}
