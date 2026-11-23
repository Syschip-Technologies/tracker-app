import { z } from 'zod';
import { dateKeySchema } from './appData';
import { exampleDismissalsSchema } from './firstLoadExamples';
import {
  coerceJournalSwatch,
  createDefaultJournalStatusSeries,
  createDefaultJournalTags,
  JOURNAL_MOOD_SERIES_ID,
  journalStatusSeriesSchema,
  journalTagSchema
} from './journal';
import {
  createDefaultStoryCategories,
  storyCategorySchema
} from './story';

export const themePreferenceSchema = z.enum(['system', 'light', 'dark']);
export const viewModeSchema = z.enum(['recent', 'none']);
export const journalLayoutSchema = z.enum(['calendar', 'month-flow', 'week-flow']);
export const journalMobileViewSchema = z.enum(['list', 'calendar']);
export const journalSortOrderSchema = z.enum(['desc', 'asc']);
const JOURNAL_CARD_STATUS_COLORING_MODES = ['none', 'dots', 'tint', 'both'] as const;
const coerceFont = (v: unknown) => (v === 'source-sans-pro' ? 'source-sans-3' : v);
const CURRENT_YEAR = new Date().getFullYear();
const CURRENT_MONTH = new Date().getMonth() + 1;
export const bodyFontSchema = z.preprocess(
  coerceFont,
  z.enum(['ibm-plex-sans', 'outfit', 'source-sans-3', 'figtree', 'inter', 'geist'])
);
export const titleFontSchema = z.preprocess(
  coerceFont,
  z.enum(['ibm-plex-sans', 'outfit', 'source-sans-3', 'figtree', 'inter', 'geist'])
);
export const journalFontSchema = z.enum([
  'source-sans-3',
  'ibm-plex-sans',
  'inter',
  'outfit',
  'figtree',
  'geist',
  'calibri',
  'arial',
  'georgia',
  'times-new-roman'
]);
export const JOURNAL_FONT_SIZE_MIN = 10;
export const JOURNAL_FONT_SIZE_MAX = 24;
export const JOURNAL_FONT_SIZE_WEB_DEFAULT = 16;
export const JOURNAL_FONT_SIZE_MOBILE_DEFAULT = 16;
export const journalFontSizeSchema = z.number().int().min(JOURNAL_FONT_SIZE_MIN).max(JOURNAL_FONT_SIZE_MAX);
export const neutralPaletteSchema = z.enum(['neutral', 'slate', 'gray', 'zinc', 'stone']);
export const weekStartsOnSchema = z.union([z.literal(0), z.literal(1)]).default(1);
export const journalCardStatusColoringModeSchema = z.enum(JOURNAL_CARD_STATUS_COLORING_MODES);
export const mobileJournalCardStatusColoringModeSchema = z.enum(['dots', 'tint', 'none']);
export const storyDescriptionDisplayModeSchema = z.enum(['both', 'events', 'phases', 'neither']);
export const storyCardAccentModeSchema = z.enum(['dots', 'tint', 'none']);
export const mobileStoryProgressModeSchema = z.enum(['life', 'year', 'none']);
export const habitChartRangeModeSchema = z.enum(['recent', 'calendar']);
export const habitChartRecentPresetSchema = z.enum(['1w', '1m', '3m', '6m', '1y', 'all']);
export const habitChartModalPreferenceSchema = z.object({
  mode: habitChartRangeModeSchema.default('recent'),
  recentPreset: habitChartRecentPresetSchema.default('3m'),
  calendarYear: z.number().int().min(1900).max(3000).nullable().default(null),
  mobileMode: habitChartRangeModeSchema.default('recent'),
  mobileRecentPreset: habitChartRecentPresetSchema.default('1m'),
  mobileCalendarYear: z.number().int().min(1900).max(3000).nullable().default(null),
  showGoalLine: z.boolean().default(true),
  showBarColors: z.boolean().default(true)
});
export const dailyReminderTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default('20:30');
export const displayNameSchema = z.preprocess((value) => {
  if (typeof value !== 'string') return value == null ? null : value;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  return trimmed.length > 0 ? trimmed : null;
}, z.string().min(1).max(80).nullable().default(null));

export function coerceJournalCardStatusColoringMode(value: unknown): typeof JOURNAL_CARD_STATUS_COLORING_MODES[number] {
  if (value && typeof value === 'object') {
    const objectValue = value as Record<string, unknown>;
    if ('value' in objectValue) return coerceJournalCardStatusColoringMode(objectValue.value);
    if ('id' in objectValue) return coerceJournalCardStatusColoringMode(objectValue.id);
    if ('label' in objectValue) return coerceJournalCardStatusColoringMode(objectValue.label);
  }

  const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (raw === 'none' || raw === 'neither') return 'none';
  if (raw === 'dots' || raw === 'dot') return 'dots';
  if (raw === 'tint') return 'tint';
  if (raw === 'both' || raw === 'dots+tint' || raw === 'dots + tint' || raw === 'dots and tint') return 'both';
  return 'dots';
}

const normalizeLegacyStoryPreferences = (raw: unknown) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const value = { ...(raw as Record<string, unknown>) };

  const legacyJournalSortOrder = journalSortOrderSchema.safeParse(value.journalSortOrder);
  if (legacyJournalSortOrder.success) {
    value.journalListSortOrder ??= legacyJournalSortOrder.data;
    value.journalCalendarSortOrder ??= legacyJournalSortOrder.data;
  }

  if (value.storyBirthDate == null && value.milestonesBirthDate != null) {
    value.storyBirthDate = value.milestonesBirthDate;
  }
  if (value.storyTimeZone == null && value.milestonesTimeZone != null) {
    value.storyTimeZone = value.milestonesTimeZone;
  }

  if (Array.isArray(value.journalStatusSeries)) {
    const defaultSeries = createDefaultJournalStatusSeries();
    const defaultSeriesById = new Map(defaultSeries.map((series) => [series.id, series]));

    value.journalStatusSeries = (value.journalStatusSeries as unknown[]).map((seriesLike) => {
      if (!seriesLike || typeof seriesLike !== 'object' || Array.isArray(seriesLike)) return seriesLike;
      const series = { ...(seriesLike as Record<string, unknown>) };
      const defaultSeriesMatch = typeof series.id === 'string' ? defaultSeriesById.get(series.id) : null;

      if (Array.isArray(series.options)) {
        series.options = (series.options as unknown[]).map((optionLike, index) => {
          if (!optionLike || typeof optionLike !== 'object' || Array.isArray(optionLike)) return optionLike;
          const option = { ...(optionLike as Record<string, unknown>) };
          const defaultOption = defaultSeriesMatch?.options[index];
          option.swatch = coerceJournalSwatch(option.swatch, defaultOption?.swatch ?? 'blue');
          if (series.id === JOURNAL_MOOD_SERIES_ID && option.id === 'great' && option.swatch === 'emerald') {
            option.swatch = 'green';
          }
          return option;
        });
      }

      return series;
    });
  }

  if (Array.isArray(value.journalTags)) {
    const defaultTags = createDefaultJournalTags();
    const defaultTagById = new Map(defaultTags.map((tag) => [tag.id, tag]));
    const rawTags = (value.journalTags as unknown[]).filter((tag): tag is Record<string, unknown> => (
      !!tag && typeof tag === 'object' && !Array.isArray(tag)
    ));
    value.journalTags = rawTags.map((tag, index) => ({
      ...tag,
      swatch: coerceJournalSwatch(
        tag.swatch,
        typeof tag.id === 'string' ? (defaultTagById.get(tag.id)?.swatch ?? 'blue') : 'blue'
      ),
      sortOrder: index
    }));
  }

  if (Array.isArray(value.storyCategories)) {
    const defaultCategories = createDefaultStoryCategories();
    const defaultCategoryById = new Map(defaultCategories.map((category) => [category.id, category]));
    const rawCategories = (value.storyCategories as unknown[]).filter((category): category is Record<string, unknown> => (
      !!category && typeof category === 'object' && !Array.isArray(category)
    ));
    value.storyCategories = rawCategories.map((category, index) => ({
      ...category,
      swatch: coerceJournalSwatch(
        category.swatch,
        typeof category.id === 'string' ? (defaultCategoryById.get(category.id)?.swatch ?? 'blue') : 'blue'
      ),
      enabled: category.enabled !== false,
      sortOrder: index
    }));
  }

  if (value.journalCardStatusColoringMode != null) {
    value.journalCardStatusColoringMode = coerceJournalCardStatusColoringMode(value.journalCardStatusColoringMode);
  } else if (typeof value.tintJournalCards === 'boolean') {
    value.journalCardStatusColoringMode = value.tintJournalCards ? 'both' : 'dots';
  }
  delete value.tintJournalCards;
  return value;
};

const userPreferencesShape = z.object({
  displayName: displayNameSchema,
  journalLayout: journalLayoutSchema.default('calendar'),
  journalMobileView: journalMobileViewSchema.default('list'),
  journalListSortOrder: journalSortOrderSchema.default('asc'),
  journalCalendarSortOrder: journalSortOrderSchema.default('asc'),
  // Kept for older clients; current mobile clients store an order per view.
  journalSortOrder: journalSortOrderSchema.default('asc'),
  journalCurrentMonthSummaryOpen: z.boolean().default(true),
  mode: viewModeSchema.default('recent'),
  showMonthFlowWeekSeparator: z.boolean().default(false),
  weekStartsOn: weekStartsOnSchema,
  expandMonthsWithData: z.boolean().default(false),
  habitsShowHistoryFooter: z.boolean().default(true),
  habitsSectionCollapse: z.boolean().default(false),
  mobileHabitsDivideIntoSections: z.boolean().default(true),
  habitsShowStreakPill: z.boolean().default(true),
  habitsUsePartialFill: z.boolean().default(false),
  homeHabitsShowStatusFilters: z.boolean().default(true),
  storyBirthDate: dateKeySchema.nullable().default(null),
  storyTimeZone: z.string().min(1).max(64).nullable().default(null),
  storyShowStats: z.boolean().default(true),
  mobileStoryProgressMode: mobileStoryProgressModeSchema.default('none'),
  storyLifeExpectancyYears: z.number().int().min(40).max(130).default(80),
  storyDescriptionDisplayMode: storyDescriptionDisplayModeSchema.default('both'),
  storyCardAccentMode: storyCardAccentModeSchema.default('tint'),
  sidebarPinned: z.boolean().default(true),
  theme: themePreferenceSchema.default('dark'),
  bodyFont: bodyFontSchema.default('source-sans-3'),
  titleFont: titleFontSchema.default('outfit'),
  journalFont: journalFontSchema.default('source-sans-3'),
  journalFontSizeWeb: journalFontSizeSchema.default(JOURNAL_FONT_SIZE_WEB_DEFAULT),
  journalFontSizeMobile: journalFontSizeSchema.default(JOURNAL_FONT_SIZE_MOBILE_DEFAULT),
  neutralPalette: neutralPaletteSchema.default('neutral'),
  journalCardStatusColoringMode: journalCardStatusColoringModeSchema.default('dots'),
  mobileJournalCardStatusColoringMode: mobileJournalCardStatusColoringModeSchema.default('tint'),
  journalCardTintStatusSeriesId: z.string().min(1).max(48).nullable().default(JOURNAL_MOOD_SERIES_ID),
  journalStatusSeries: z.array(journalStatusSeriesSchema).default(createDefaultJournalStatusSeries()),
  journalTags: z.array(journalTagSchema).default(createDefaultJournalTags()),
  storyCategories: z.array(storyCategorySchema).default(createDefaultStoryCategories()),
  journalYear: z.number().int().min(1900).max(3000).default(CURRENT_YEAR),
  journalMonth: z.number().int().min(1).max(12).default(CURRENT_MONTH),
  journalShowMonths: z.boolean().default(true),
  habitChartModalByHabitId: z.record(z.string(), habitChartModalPreferenceSchema).default({}),
  notificationsEnabled: z.boolean().default(false),
  dailyReminderEnabled: z.boolean().default(false),
  dailyReminderTime: dailyReminderTimeSchema,
  examplesDismissed: exampleDismissalsSchema,
  lifeSetupDismissed: z.boolean().default(false),
  // Set when the one-time first-run Life Setup step or the post-setup next-step card is actually shown (T0049).
  lifeSetupFirstRunOffered: z.boolean().default(false),
  lifeSetupNextStepShown: z.boolean().default(false),
  // T0051: the mobile Today "days left" row was closed; sticky per account. The web header reminder and the
  // trial-ended notices ignore it (both persistent).
  trialNoticeDismissed: z.boolean().default(false),
  examplesFirstLoadedDate: dateKeySchema.nullable().default(null),
  // T0053: the mobile number last used for web checkout (international form), offered again next time.
  billingPhone: z.string().regex(/^\+[1-9]\d{6,14}$/).nullable().default(null)
});

export const userPreferencesSchema = z.preprocess(normalizeLegacyStoryPreferences, userPreferencesShape);
const rawUserPreferencesPatchSchema = z.preprocess(
  normalizeLegacyStoryPreferences,
  z.record(z.string(), z.unknown())
);

// Validate only keys supplied by the caller. Parsing a partial object made from
// defaulted field schemas materializes those defaults and turns a one-field
// update into a full-record replacement.
export const userPreferencesPatchSchema = rawUserPreferencesPatchSchema.transform((raw, context) => {
  const patch: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    const schema = userPreferencesShape.shape[key as keyof typeof userPreferencesShape.shape];
    if (!schema) continue;
    const parsed = schema.safeParse(value);
    if (parsed.success) {
      patch[key] = parsed.data;
      continue;
    }
    for (const issue of parsed.error.issues) {
      context.addIssue({ ...issue, path: [key, ...issue.path] });
    }
  }
  return patch as Partial<z.infer<typeof userPreferencesShape>>;
});

export type ThemePreference = z.infer<typeof themePreferenceSchema>;
export type ViewMode = z.infer<typeof viewModeSchema>;
export type JournalLayout = z.infer<typeof journalLayoutSchema>;
export type JournalMobileView = z.infer<typeof journalMobileViewSchema>;
export type JournalSortOrder = z.infer<typeof journalSortOrderSchema>;
export type BodyFont = z.infer<typeof bodyFontSchema>;
export type TitleFont = z.infer<typeof titleFontSchema>;
export type JournalFont = z.infer<typeof journalFontSchema>;
export type JournalFontSize = z.infer<typeof journalFontSizeSchema>;
export type NeutralPalette = z.infer<typeof neutralPaletteSchema>;
export type WeekStartsOn = z.infer<typeof weekStartsOnSchema>;
export type JournalCardStatusColoringMode = z.infer<typeof journalCardStatusColoringModeSchema>;
export type StoryDescriptionDisplayMode = z.infer<typeof storyDescriptionDisplayModeSchema>;
export type StoryCardAccentMode = z.infer<typeof storyCardAccentModeSchema>;
export type MobileStoryProgressMode = z.infer<typeof mobileStoryProgressModeSchema>;
export type HabitChartRangeMode = z.infer<typeof habitChartRangeModeSchema>;
export type HabitChartRecentPreset = z.infer<typeof habitChartRecentPresetSchema>;
export type HabitChartModalPreference = z.infer<typeof habitChartModalPreferenceSchema>;
export type UserPreferences = z.infer<typeof userPreferencesSchema>;
