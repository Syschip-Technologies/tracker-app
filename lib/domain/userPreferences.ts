import { z } from 'zod';
import { dateKeySchema } from './appData';
import {
  createDefaultJournalStatusSeries,
  createDefaultJournalTags,
  journalStatusSeriesSchema,
  journalTagSchema
} from './journal';

export const themePreferenceSchema = z.enum(['system', 'light', 'dark']);
export const viewModeSchema = z.enum(['recent', 'none']);
export const journalLayoutSchema = z.enum(['calendar', 'month-flow', 'week-flow']);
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
export const neutralPaletteSchema = z.enum(['neutral', 'slate', 'gray', 'zinc', 'stone']);
export const weekStartsOnSchema = z.union([z.literal(0), z.literal(1)]).default(1);
export const habitChartRangeModeSchema = z.enum(['recent', 'calendar']);
export const habitChartRecentPresetSchema = z.enum(['1w', '1m', '3m', '6m', '1y', 'all']);
export const habitChartModalPreferenceSchema = z.object({
  mode: habitChartRangeModeSchema.default('recent'),
  recentPreset: habitChartRecentPresetSchema.default('3m'),
  calendarYear: z.number().int().min(1900).max(3000).nullable().default(null),
  showGoalLine: z.boolean().default(true)
});

const normalizeLegacyStoryPreferences = (raw: unknown) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const value = { ...(raw as Record<string, unknown>) };

  if (value.storyBirthDate == null && value.milestonesBirthDate != null) {
    value.storyBirthDate = value.milestonesBirthDate;
  }
  if (value.storyExpectedLifespanYears == null && value.milestonesExpectedLifespanYears != null) {
    value.storyExpectedLifespanYears = value.milestonesExpectedLifespanYears;
  }
  if (value.storyShowStats == null && value.milestonesShowStats != null) {
    value.storyShowStats = value.milestonesShowStats;
  }
  if (value.storyTimeZone == null && value.milestonesTimeZone != null) {
    value.storyTimeZone = value.milestonesTimeZone;
  }

  if (Array.isArray(value.journalTags)) {
    const LEGACY_REMOVED_TAG_IDS = new Set(['exercise', 'challenge', 'win', 'reflection']);
    const rawTags = (value.journalTags as unknown[]).filter((tag): tag is Record<string, unknown> => (
      !!tag && typeof tag === 'object' && !Array.isArray(tag)
    ));
    const filtered = rawTags.filter((tag) => {
      const id = typeof tag?.id === 'string' ? tag.id.trim().toLowerCase() : '';
      return !id || !LEGACY_REMOVED_TAG_IDS.has(id);
    });

    const hasPersonal = filtered.some((tag) => {
      const id = typeof tag?.id === 'string' ? tag.id.trim().toLowerCase() : '';
      const label = typeof tag?.label === 'string' ? tag.label.trim().toLowerCase() : '';
      return id === 'personal' || label === 'personal';
    });

    if (!hasPersonal && filtered.length < rawTags.length) {
      filtered.push({
        id: 'personal',
        label: 'Personal',
        swatch: 'amber',
        enabled: true,
        sortOrder: filtered.length
      });
    }

    value.journalTags = filtered.map((tag, index) => ({
      ...tag,
      sortOrder: index
    }));
  }

  return value;
};

const userPreferencesShape = z.object({
  journalLayout: journalLayoutSchema.default('calendar'),
  mode: viewModeSchema.default('recent'),
  showMonthFlowWeekSeparator: z.boolean().default(false),
  weekStartsOn: weekStartsOnSchema,
  expandMonthsWithData: z.boolean().default(false),
  habitsShowHistoryFooter: z.boolean().default(true),
  habitsSectionCollapse: z.boolean().default(false),
  habitsShowStreakPill: z.boolean().default(false),
  habitsUsePartialFill: z.boolean().default(false),
  storyBirthDate: dateKeySchema.nullable().default(null),
  storyExpectedLifespanYears: z.number().int().min(40).max(120).default(80),
  storyShowStats: z.boolean().default(true),
  storyTimeZone: z.string().min(1).max(64).nullable().default(null),
  sidebarPinned: z.boolean().default(true),
  theme: themePreferenceSchema.default('system'),
  bodyFont: bodyFontSchema.default('source-sans-3'),
  titleFont: titleFontSchema.default('outfit'),
  neutralPalette: neutralPaletteSchema.default('neutral'),
  tintJournalCards: z.boolean().default(false),
  journalStatusSeries: z.array(journalStatusSeriesSchema).default(createDefaultJournalStatusSeries()),
  journalTags: z.array(journalTagSchema).default(createDefaultJournalTags()),
  journalYear: z.number().int().min(1900).max(3000).default(CURRENT_YEAR),
  journalMonth: z.number().int().min(1).max(12).default(CURRENT_MONTH),
  journalShowMonths: z.boolean().default(true),
  habitChartModalByHabitId: z.record(z.string(), habitChartModalPreferenceSchema).default({}),
  // Internal: used for demo base dataset freshness/versioning; harmless for real users
  demoInternalVersion: z.number().int().default(0)
});

export const userPreferencesSchema = z.preprocess(normalizeLegacyStoryPreferences, userPreferencesShape);
export const userPreferencesPatchSchema = z.preprocess(normalizeLegacyStoryPreferences, userPreferencesShape.partial());

export type ThemePreference = z.infer<typeof themePreferenceSchema>;
export type ViewMode = z.infer<typeof viewModeSchema>;
export type JournalLayout = z.infer<typeof journalLayoutSchema>;
export type BodyFont = z.infer<typeof bodyFontSchema>;
export type TitleFont = z.infer<typeof titleFontSchema>;
export type NeutralPalette = z.infer<typeof neutralPaletteSchema>;
export type WeekStartsOn = z.infer<typeof weekStartsOnSchema>;
export type HabitChartRangeMode = z.infer<typeof habitChartRangeModeSchema>;
export type HabitChartRecentPreset = z.infer<typeof habitChartRecentPresetSchema>;
export type HabitChartModalPreference = z.infer<typeof habitChartModalPreferenceSchema>;
export type UserPreferences = z.infer<typeof userPreferencesSchema>;
