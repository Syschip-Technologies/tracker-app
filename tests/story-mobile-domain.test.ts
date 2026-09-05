import assert from 'node:assert/strict'
import test from 'node:test'
import type { StoryEvent, StoryPhase } from '../lib/domain/story.ts'
import { buildStoryLifeArc } from '../lib/domain/storyLifeArc.ts'
import { assignStoryPhaseLanes, buildMobileStoryTimeline } from '../lib/domain/storyMobileTimeline.ts'
import { evaluateStoryPhaseRules } from '../lib/domain/storyPhaseRules.ts'
import { userPreferencesSchema } from '../lib/domain/userPreferences.ts'

const shared = {
  categoryId: null,
  colorKey: 'blue',
  description: null,
  media: [],
  revision: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
}

const phase = (id: string, startDate: string, endDate: string | null): StoryPhase => ({
  ...shared,
  id,
  title: id,
  startDate,
  endDate,
  sortOrder: 0
})

const memory = (id: string, eventDate: string): StoryEvent => ({
  ...shared,
  id,
  title: id,
  eventDate
})

test('assigns stable parallel lanes to overlapping phases', () => {
  const lanes = assignStoryPhaseLanes([
    phase('a', '2020-01-01', '2022-12-31'),
    phase('b', '2021-01-01', '2023-12-31'),
    phase('c', '2022-01-01', '2024-12-31')
  ], '2026-09-05')

  assert.deepEqual([...lanes.entries()], [['a', 0], ['b', 1], ['c', 2]])
})

test('compresses two or more empty years while keeping crossing phase rails', () => {
  const result = buildMobileStoryTimeline({
    phases: [phase('long', '2020-01-01', '2025-01-01')],
    events: [memory('trip', '2025-06-01')],
    birthDate: '1990-01-01',
    todayDate: '2026-09-05'
  })
  const gap = result.rows.find(row => row.kind === 'gap' && row.newestYear === 2024)

  assert.ok(gap && gap.kind === 'gap')
  assert.deepEqual(gap.years, [2024, 2023, 2022, 2021])
  assert.deepEqual(gap.lanes, [{ phaseId: 'long', lane: 0 }])

  const expanded = buildMobileStoryTimeline({
    phases: [phase('long', '2020-01-01', '2025-01-01')],
    events: [memory('trip', '2025-06-01')],
    birthDate: '1990-01-01',
    todayDate: '2026-09-05',
    expandedGapKeys: new Set([gap.key])
  })
  assert.equal(expanded.rows.some(row => row.key === gap.key), false)
  assert.ok(expanded.rows.some(row => row.kind === 'year' && row.year === 2023))
})

test('keeps a single empty year explicit and preserves same-date ordering', () => {
  const result = buildMobileStoryTimeline({
    phases: [phase('ending', '2024-01-01', '2025-06-01'), phase('starting', '2025-06-01', null)],
    events: [memory('memory', '2025-06-01')],
    birthDate: '2023-01-01',
    todayDate: '2026-09-05'
  })
  const sameDayKinds = result.rows.filter(row => row.dateKey === '2025-06-01').map(row => row.kind)

  assert.deepEqual(sameDayKinds, ['phase-end', 'memory', 'phase-start'])
  assert.ok(result.rows.some(row => row.kind === 'year' && row.year === 2023))
})

test('builds a life arc with current and estimated years', () => {
  const result = buildStoryLifeArc({
    birthDate: '1990-09-05',
    todayDate: '2026-09-05',
    lifespanYears: 80,
    phases: [phase('school', '2000-01-01', '2005-12-31')],
    events: [memory('birthday', '2000-09-05')]
  })

  assert.equal(result.currentAge, 36)
  assert.equal(result.years.length, 80)
  assert.equal(result.years[36]?.state, 'current')
  assert.equal(result.years[37]?.state, 'estimated')
  assert.ok(result.years[10]?.phases.some(item => item.id === 'school'))
  assert.ok(result.years[10]?.events.some(item => item.id === 'birthday'))
})

test('keeps the current year available after the lifespan estimate is exceeded', () => {
  const result = buildStoryLifeArc({
    birthDate: '1900-01-01',
    todayDate: '2000-01-01',
    lifespanYears: 80,
    phases: []
  })

  assert.equal(result.percent, 100)
  assert.equal(result.daysAhead, 0)
  assert.equal(result.years.at(-1)?.state, 'current')
})

test('allows old ongoing phases but rejects invalid future boundaries', () => {
  const oldOngoing = evaluateStoryPhaseRules({
    phases: [],
    draft: { startDate: '1995-01-01', endDate: null },
    todayDate: '2026-09-05'
  })
  assert.equal(oldOngoing.blockingMessage, null)

  const futureStart = evaluateStoryPhaseRules({
    phases: [],
    draft: { startDate: '2027-01-01', endDate: null },
    todayDate: '2026-09-05'
  })
  assert.match(futureStart.blockingMessage ?? '', /future/i)

  const reversed = evaluateStoryPhaseRules({
    phases: [],
    draft: { startDate: '2026-01-10', endDate: '2026-01-01' },
    todayDate: '2026-09-05'
  })
  assert.match(reversed.blockingMessage ?? '', /on or after/i)
})

test('blocks a fourth overlapping phase', () => {
  const result = evaluateStoryPhaseRules({
    phases: [
      phase('a', '2020-01-01', '2025-12-31'),
      phase('b', '2021-01-01', '2025-12-31'),
      phase('c', '2022-01-01', '2025-12-31')
    ],
    draft: { startDate: '2023-01-01', endDate: '2024-01-01' },
    todayDate: '2026-09-05'
  })

  assert.match(result.blockingMessage ?? '', /more than 3 overlapping phases/i)
})

test('keeps story card tint as the compatibility default', () => {
  const preferences = userPreferencesSchema.parse({})
  assert.equal(preferences.storyCardAccentMode, 'tint')
  assert.equal(userPreferencesSchema.parse({ storyCardAccentMode: 'dots' }).storyCardAccentMode, 'dots')
})
