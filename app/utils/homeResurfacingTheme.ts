import type { ResurfacingSourceKind } from '~~/lib/domain/home'
import { appIcons } from '~/utils/appIcons'

export type HomeResurfacingTheme = {
  label: string
  detailLabel: string
  icon: string
  supportingLabel: string
}

const HOME_RESURFACING_THEMES: Record<ResurfacingSourceKind, HomeResurfacingTheme> = {
  'journal-day': {
    label: 'Journal Entry',
    detailLabel: 'From your journal',
    icon: 'i-lucide-notebook-pen',
    supportingLabel: 'Journal memory'
  },
  'media-day': {
    label: 'Journal Media',
    detailLabel: 'Captured that day',
    icon: appIcons.media,
    supportingLabel: 'Saved memory'
  },
  'story-event': {
    label: 'Story Event',
    detailLabel: 'Saved in My Story',
    icon: appIcons.event,
    supportingLabel: 'Story event'
  },
  'phase-start': {
    label: 'Phase Start',
    detailLabel: 'A new phase began',
    icon: 'i-lucide-signpost',
    supportingLabel: 'Story marker'
  },
  'habit-milestone': {
    label: 'Habit Achievement',
    detailLabel: 'A consistency achievement',
    icon: 'i-lucide-sparkles',
    supportingLabel: 'Achievement'
  }
}

export const resolveHomeResurfacingTheme = (
  sourceKind: ResurfacingSourceKind
): HomeResurfacingTheme => HOME_RESURFACING_THEMES[sourceKind]
