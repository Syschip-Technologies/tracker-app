import assert from 'node:assert/strict'
import test from 'node:test'
import {
  bodyFontSchema,
  journalCardStatusColoringModeSchema,
  mobileJournalCardStatusColoringModeSchema,
  mobileStoryProgressModeSchema,
  neutralPaletteSchema,
  storyCardAccentModeSchema,
  storyDescriptionDisplayModeSchema,
  themePreferenceSchema,
  titleFontSchema,
  userPreferencesPatchSchema,
  userPreferencesSchema,
  weekStartsOnSchema
} from '../lib/domain/userPreferences.ts'
import { createDefaultJournalStatusSeries } from '../lib/domain/journal.ts'
import { getResurfacingExclusionIdentity } from '../lib/domain/home.ts'
import {
  OPTIONS_NAV_GROUPS,
  mobileSettingsSectionPath,
  normalizeOptionsSectionId,
  settingsSectionLabel
} from '../app/utils/optionsModal.ts'
import {
  APP_FONT_OPTIONS,
  MOBILE_JOURNAL_STATUS_COLORING_OPTIONS,
  MOBILE_STORY_PROGRESS_OPTIONS,
  NEUTRAL_PALETTE_OPTIONS,
  STORY_ACCENT_OPTIONS,
  STORY_DESCRIPTION_OPTIONS,
  THEME_OPTIONS,
  WEB_JOURNAL_STATUS_COLORING_OPTIONS,
  WEEK_START_OPTIONS,
  neutralPaletteOptionsForTheme,
  neutralPaletteSelectionForTheme,
  resolveJournalTintSeriesId
} from '../app/utils/settingsOptions.ts'

test('web and mobile settings share ordered sections and stable route aliases', () => {
  assert.deepEqual(OPTIONS_NAV_GROUPS.map(group => ({
    label: group.label,
    ids: group.items.map(item => item.id)
  })), [
    { label: 'Customise', ids: ['appearance', 'journal', 'habits', 'story'] },
    { label: 'Account', ids: ['account', 'reminders', 'billing', 'privacy'] }
  ])
  const sections = OPTIONS_NAV_GROUPS.flatMap(group => group.items)
  assert.equal(new Set(sections.map(item => item.id)).size, sections.length)
  for (const item of sections) {
    const routeSection = mobileSettingsSectionPath(item.id).split('/').at(-1)!
    assert.equal(normalizeOptionsSectionId(routeSection), item.id)
    assert.equal(settingsSectionLabel(item.id), item.label)
    assert.ok(item.icon.startsWith('i-'))
  }
  assert.equal(mobileSettingsSectionPath('account'), '/app/settings/profile')
  assert.equal(mobileSettingsSectionPath('reminders'), '/app/settings/notifications')
  assert.equal(settingsSectionLabel('account'), 'Account')
  assert.equal(settingsSectionLabel('reminders'), 'Notifications')
  assert.equal(settingsSectionLabel('billing'), 'Plan and usage')
  assert.equal(settingsSectionLabel('privacy'), 'Privacy')
})

test('settings normalize existing saved section identifiers without losing valid selections', () => {
  for (const id of ['journal', 'habits', 'story'] as const) {
    assert.equal(normalizeOptionsSectionId(`views:${id}`), id)
  }
  assert.equal(normalizeOptionsSectionId('profile'), 'account')
  assert.equal(normalizeOptionsSectionId('notifications'), 'reminders')
  assert.equal(normalizeOptionsSectionId('privacy'), 'privacy')
  assert.equal(normalizeOptionsSectionId('unknown'), 'appearance')
  assert.equal(normalizeOptionsSectionId(''), 'appearance')
})

test('preference patches preserve omission instead of materializing defaults', () => {
  assert.deepEqual(
    userPreferencesPatchSchema.parse({ journalCardStatusColoringMode: 'tint' }),
    { journalCardStatusColoringMode: 'tint' }
  )
  assert.deepEqual(
    userPreferencesPatchSchema.parse({ mobileStoryProgressMode: 'year' }),
    { mobileStoryProgressMode: 'year' }
  )
  assert.deepEqual(userPreferencesPatchSchema.parse({}), {})
})

test('preference patches preserve intentional nullable settings', () => {
  assert.deepEqual(
    userPreferencesPatchSchema.parse({ journalCardTintStatusSeriesId: null }),
    { journalCardTintStatusSeriesId: null }
  )
})

test('platform preference defaults remain independent', () => {
  const defaults = userPreferencesSchema.parse({})
  assert.equal(defaults.journalCardStatusColoringMode, 'dots')
  assert.equal(defaults.mobileJournalCardStatusColoringMode, 'tint')
  assert.equal(defaults.mobileStoryProgressMode, 'none')
  assert.equal(defaults.habitsSectionCollapse, false)
  assert.equal(defaults.mobileHabitsDivideIntoSections, true)
  assert.equal(defaults.storyShowStats, true)
  assert.equal(defaults.journalFontSizeWeb, 16)
  assert.equal(defaults.journalFontSizeMobile, 16)
  assert.deepEqual(userPreferencesPatchSchema.parse({ journalFontSizeWeb: 10 }), { journalFontSizeWeb: 10 })
  assert.deepEqual(userPreferencesPatchSchema.parse({ journalFontSizeWeb: 18 }), { journalFontSizeWeb: 18 })
  assert.deepEqual(userPreferencesPatchSchema.parse({ journalFontSizeMobile: 20 }), { journalFontSizeMobile: 20 })
  assert.throws(() => userPreferencesPatchSchema.parse({ journalFontSizeWeb: 9 }))
  assert.throws(() => userPreferencesPatchSchema.parse({ journalFontSizeMobile: 25 }))
})

test('shared settings options stay inside their persisted contracts', () => {
  for (const item of THEME_OPTIONS) themePreferenceSchema.parse(item.value)
  for (const item of APP_FONT_OPTIONS) {
    bodyFontSchema.parse(item.value)
    titleFontSchema.parse(item.value)
  }
  for (const item of NEUTRAL_PALETTE_OPTIONS) neutralPaletteSchema.parse(item.value)
  for (const item of WEEK_START_OPTIONS) weekStartsOnSchema.parse(item.value)
  for (const item of WEB_JOURNAL_STATUS_COLORING_OPTIONS) journalCardStatusColoringModeSchema.parse(item.value)
  for (const item of MOBILE_JOURNAL_STATUS_COLORING_OPTIONS) mobileJournalCardStatusColoringModeSchema.parse(item.value)
  for (const item of STORY_DESCRIPTION_OPTIONS) storyDescriptionDisplayModeSchema.parse(item.value)
  for (const item of STORY_ACCENT_OPTIONS) storyCardAccentModeSchema.parse(item.value)
  for (const item of MOBILE_STORY_PROGRESS_OPTIONS) mobileStoryProgressModeSchema.parse(item.value)

  assert.deepEqual(MOBILE_JOURNAL_STATUS_COLORING_OPTIONS.map(item => item.value), ['dots', 'tint', 'none'])
  assert.deepEqual(WEB_JOURNAL_STATUS_COLORING_OPTIONS.map(item => item.value), ['dots', 'tint', 'both', 'none'])
})

test('settings presentation helpers preserve stored values and resolve safe fallbacks', () => {
  assert.equal(neutralPaletteSelectionForTheme('neutral', 'light'), 'slate')
  assert.equal(neutralPaletteSelectionForTheme('neutral', 'dark'), 'neutral')
  assert.equal(neutralPaletteOptionsForTheme('light').find(item => item.value === 'neutral')?.disabled, true)
  assert.equal(neutralPaletteOptionsForTheme('dark').find(item => item.value === 'neutral')?.disabled, false)

  const series = createDefaultJournalStatusSeries()
  const enabled = series.filter(item => item.enabled)
  const selected = enabled.at(-1)?.id
  assert.ok(selected)
  assert.equal(resolveJournalTintSeriesId(selected, enabled), selected)
  assert.equal(resolveJournalTintSeriesId('missing', enabled), enabled[0]?.id)
  assert.equal(resolveJournalTintSeriesId(null, []), undefined)
})

test('resurfacing exclusions normalize whole journal and Story sources', () => {
  assert.deepEqual(getResurfacingExclusionIdentity('media-day', 'day:2026-01-02'), {
    sourceKind: 'journal-day',
    sourceId: '2026-01-02'
  })
  assert.deepEqual(getResurfacingExclusionIdentity('story-event', 'event:event-id'), {
    sourceKind: 'story-event',
    sourceId: 'event-id'
  })
  assert.deepEqual(getResurfacingExclusionIdentity('phase-start', 'phase:phase-id:start'), {
    sourceKind: 'story-phase',
    sourceId: 'phase-id'
  })
  assert.equal(getResurfacingExclusionIdentity('habit-milestone', 'habit:id'), null)
})
