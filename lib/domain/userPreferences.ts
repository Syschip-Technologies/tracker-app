import { z } from 'zod';

export const themePreferenceSchema = z.enum(['system', 'light', 'dark']);
export const viewModeSchema = z.enum(['recent', 'none']);
export const diaryLayoutSchema = z.enum(['calendar', 'month-flow', 'week-flow']);
export const bodyFontSchema = z.enum(['ibm-plex-sans', 'outfit', 'source-sans-pro', 'figtree']);
export const titleFontSchema = z.enum(['ibm-plex-sans', 'outfit', 'source-sans-pro', 'figtree']);

export const userPreferencesSchema = z.object({
  diaryLayout: diaryLayoutSchema.default('calendar'),
  mode: viewModeSchema.default('recent'),
  showMonthFlowWeekSeparator: z.boolean().default(false),
  expandMonthsWithData: z.boolean().default(false),
  theme: themePreferenceSchema.default('system'),
  bodyFont: bodyFontSchema.default('source-sans-pro'),
  titleFont: titleFontSchema.default('outfit')
});

export const userPreferencesPatchSchema = userPreferencesSchema.partial();

export type ThemePreference = z.infer<typeof themePreferenceSchema>;
export type ViewMode = z.infer<typeof viewModeSchema>;
export type DiaryLayout = z.infer<typeof diaryLayoutSchema>;
export type BodyFont = z.infer<typeof bodyFontSchema>;
export type TitleFont = z.infer<typeof titleFontSchema>;
export type UserPreferences = z.infer<typeof userPreferencesSchema>;
