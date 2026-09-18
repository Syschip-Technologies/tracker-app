import assert from 'node:assert/strict'
import test from 'node:test'
import {
  userPreferencesPatchSchema,
  userPreferencesSchema
} from '../lib/domain/userPreferences.ts'
import { getResurfacingExclusionIdentity } from '../lib/domain/home.ts'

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
  assert.equal(defaults.journalFontSizeWeb, 16)
  assert.equal(defaults.journalFontSizeMobile, 16)
  assert.deepEqual(userPreferencesPatchSchema.parse({ journalFontSizeWeb: 10 }), { journalFontSizeWeb: 10 })
  assert.deepEqual(userPreferencesPatchSchema.parse({ journalFontSizeWeb: 18 }), { journalFontSizeWeb: 18 })
  assert.deepEqual(userPreferencesPatchSchema.parse({ journalFontSizeMobile: 20 }), { journalFontSizeMobile: 20 })
  assert.throws(() => userPreferencesPatchSchema.parse({ journalFontSizeWeb: 9 }))
  assert.throws(() => userPreferencesPatchSchema.parse({ journalFontSizeMobile: 25 }))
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
