import type {
  BodyFont,
  JournalCardStatusColoringMode,
  MobileStoryProgressMode,
  NeutralPalette,
  StoryCardAccentMode,
  StoryDescriptionDisplayMode,
  ThemePreference,
  WeekStartsOn
} from '../../lib/domain/userPreferences'
import type { JournalStatusSeries } from '../../lib/domain/journal'

type SettingOption<T> = { label: string, value: T }

export const THEME_OPTIONS: Array<SettingOption<ThemePreference>> = [
  { label: 'System', value: 'system' },
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' }
]

export const WEEK_START_OPTIONS: Array<SettingOption<WeekStartsOn>> = [
  { label: 'Monday', value: 1 },
  { label: 'Sunday', value: 0 }
]

export const NEUTRAL_PALETTE_OPTIONS: Array<SettingOption<NeutralPalette>> = [
  { label: 'Neutral', value: 'neutral' },
  { label: 'Slate', value: 'slate' },
  { label: 'Gray', value: 'gray' },
  { label: 'Zinc', value: 'zinc' },
  { label: 'Stone', value: 'stone' }
]

export const APP_FONT_OPTIONS: Array<SettingOption<BodyFont>> = [
  { label: 'IBM Plex Sans', value: 'ibm-plex-sans' },
  { label: 'Outfit', value: 'outfit' },
  { label: 'Source Sans 3', value: 'source-sans-3' },
  { label: 'Figtree', value: 'figtree' },
  { label: 'Inter', value: 'inter' },
  { label: 'Geist', value: 'geist' }
]

export const WEB_JOURNAL_STATUS_COLORING_OPTIONS: Array<SettingOption<JournalCardStatusColoringMode>> = [
  { label: 'Dots', value: 'dots' },
  { label: 'Tint', value: 'tint' },
  { label: 'Dots + tint', value: 'both' },
  { label: 'None', value: 'none' }
]

export const MOBILE_JOURNAL_STATUS_COLORING_OPTIONS: Array<SettingOption<'dots' | 'tint' | 'none'>> = [
  { label: 'Dots', value: 'dots' },
  { label: 'Tint', value: 'tint' },
  { label: 'None', value: 'none' }
]

export const STORY_DESCRIPTION_OPTIONS: Array<SettingOption<StoryDescriptionDisplayMode>> = [
  { label: 'Events + phases', value: 'both' },
  { label: 'Events only', value: 'events' },
  { label: 'Phases only', value: 'phases' },
  { label: 'None', value: 'neither' }
]

export const STORY_ACCENT_OPTIONS: Array<SettingOption<StoryCardAccentMode>> = [
  { label: 'Dots', value: 'dots' },
  { label: 'Tint', value: 'tint' },
  { label: 'None', value: 'none' }
]

export const MOBILE_STORY_PROGRESS_OPTIONS: Array<SettingOption<MobileStoryProgressMode>> = [
  { label: 'Life progress', value: 'life' },
  { label: 'Year progress', value: 'year' },
  { label: 'None', value: 'none' }
]

export const neutralPaletteOptionsForTheme = (theme: 'light' | 'dark') => (
  NEUTRAL_PALETTE_OPTIONS.map(option => ({
    ...option,
    disabled: theme === 'light' && option.value === 'neutral'
  }))
)

export const neutralPaletteSelectionForTheme = (
  palette: NeutralPalette,
  theme: 'light' | 'dark'
): NeutralPalette => theme === 'light' && palette === 'neutral' ? 'slate' : palette

export const resolveJournalTintSeriesId = (
  selected: string | null | undefined,
  enabledSeries: JournalStatusSeries[]
) => selected && enabledSeries.some(series => series.id === selected)
  ? selected
  : enabledSeries[0]?.id
