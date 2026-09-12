import assert from 'node:assert/strict'
import test from 'node:test'
import { storyEventSchema, storyEventUpdateSchema, type StoryEvent, type StoryEventMediaItem, type StoryPhase } from '../lib/domain/story.ts'
import { buildStoryLifeArc, storyYearProgressPercent } from '../lib/domain/storyLifeArc.ts'
import { storyMediaMosaicLayout, storyMediaOrientation } from '../lib/domain/storyMediaLayout.ts'
import { storyExportCoverAspectRatio, storyExportExcerpt, storyMediaCollectionLabel } from '../lib/domain/storyExport.ts'
import { assignStoryPhaseLanes, buildMobileStoryTimeline, type StoryTimelineRow } from '../lib/domain/storyMobileTimeline.ts'
import { evaluateStoryPhaseRules } from '../lib/domain/storyPhaseRules.ts'
import { userPreferencesSchema } from '../lib/domain/userPreferences.ts'
import {
  buildMobileStoryRibbons,
  MOBILE_STORY_ACTIVE_YEAR_SLOT_HEIGHT_PX,
  MOBILE_STORY_GAP_PADDING_Y_PX,
  MOBILE_STORY_RIBBON_SCALE,
  MOBILE_STORY_YEAR_SLOT_HEIGHT_PX,
  mobileStoryYearSlotHeight
} from '../lib/domain/storyMobileRibbons.ts'

const shared = {
  categoryId: null,
  colorKey: 'blue',
  description: null,
  detailPromptDismissed: false,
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

const media = (id: string, width: number | null, height: number | null, aspectRatio: number | null = null): StoryEventMediaItem => ({
  id,
  mediaKind: 'image',
  source: 'phone',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  originalContentType: 'image/jpeg',
  thumbContentType: 'image/jpeg',
  originalFilename: `${id}.jpg`,
  originalUrl: `/media/${id}.jpg`,
  thumbUrl: `/media/${id}-thumb.jpg`,
  width,
  height,
  aspectRatio,
  durationMs: null,
  posterTimeMs: null
})

test('mobile ribbons preserve overlapping phases across compressed years at mobile scale', () => {
  const phases = [phase('a', '2020-01-01', '2025-01-01'), phase('b', '2021-01-01', null)]
  const timeline = buildMobileStoryTimeline({ phases, events: [memory('m', '2025-06-01')], birthDate: '2019-01-01', todayDate: '2026-09-06' })
  const measured = timeline.rows.map((row, index) => ({ row, top: index * 80, height: 80 }))
  const result = buildMobileStoryRibbons(measured, phases, '2019-01-01', '2026-09-06')
  assert.equal(result.model.bandThickness * MOBILE_STORY_RIBBON_SCALE, 9)
  assert.equal(result.breaks.length, 0)
  for (const id of ['a', 'b']) assert.ok(result.model.fillPaths.some(path => path.phaseId === id))
  assert.ok(result.model.fillPaths.every(path => !/NaN|Infinity/.test(path.d)))
  assert.ok(result.anchors.every((anchor, index) => !index || anchor.y >= result.anchors[index - 1]!.y))
})

test('same-date mobile cards share one anchor and partial rendering stays bounded', () => {
  const phases = [phase('ongoing', '2020-01-01', null)]
  const timeline = buildMobileStoryTimeline({ phases, events: [memory('one', '2025-06-01'), memory('two', '2025-06-01')], birthDate: '2019-01-01', todayDate: '2026-09-06' })
  let top = 0
  const rows = timeline.rows.slice(0, 5).map((row) => {
    const height = row.kind === 'gap'
      ? (MOBILE_STORY_GAP_PADDING_Y_PX * 2) + row.years.reduce(
          (sum, year) => sum + mobileStoryYearSlotHeight(row, year, '2019-01-01', '2026-09-06'),
          0
        )
      : 80
    const measured = { row, top, height }
    top += height
    return measured
  })
  const result = buildMobileStoryRibbons(rows, phases, '2019-01-01', '2026-09-06')
  assert.equal(result.anchors.filter(anchor => anchor.dateKey === '2025-06-01').length, 1)
  assert.ok(result.model.routeEndY * MOBILE_STORY_RIBBON_SCALE <= top)
  assert.equal(result.model.phaseStartAnchors.some(anchor => anchor.phaseId === 'ongoing'), false)
})

test('assigns stable parallel lanes to overlapping phases', () => {
  const lanes = assignStoryPhaseLanes([
    phase('a', '2020-01-01', '2022-12-31'),
    phase('b', '2021-01-01', '2023-12-31'),
    phase('c', '2022-01-01', '2024-12-31')
  ], '2026-09-05')

  assert.deepEqual([...lanes.entries()], [['a', 0], ['b', 1], ['c', 2]])
})

test('groups skipped years while keeping one anchor dot per year', () => {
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
  assert.deepEqual(gap.disjointedYears, [])

  assert.equal(gap.years.length, 4)
})

test('marks only years outside active phases as disjointed', () => {
  const result = buildMobileStoryTimeline({
    phases: [phase('long', '2022-01-01', '2024-12-31')],
    events: [memory('recent', '2025-06-01')],
    birthDate: '2020-01-01',
    todayDate: '2026-09-05'
  })
  const gaps = result.rows.filter(row => row.kind === 'gap')
  const disjointedYears = gaps.flatMap(row => row.disjointedYears)
  const measured = result.rows.map((row, index) => ({ row, top: index * 20, height: 20 }))
  const ribbons = buildMobileStoryRibbons(measured, [phase('long', '2022-01-01', '2024-12-31')], '2020-01-01', '2026-09-05')

  assert.deepEqual(disjointedYears, [2026, 2021])
  assert.equal(disjointedYears.includes(2023), false)
  assert.equal(ribbons.breaks.length, 2)
})

test('keeps phase-covered years proportional while compressing years without data', () => {
  const result = buildMobileStoryTimeline({
    phases: [phase('long', '2022-01-01', '2024-12-31')],
    events: [memory('recent', '2025-06-01')],
    birthDate: '2020-01-01',
    todayDate: '2026-09-05'
  })
  const gaps = result.rows.filter((row): row is Extract<StoryTimelineRow, { kind: 'gap' }> => row.kind === 'gap')
  const activeGap = gaps.find(row => row.years.includes(2023))
  const emptyGap = gaps.find(row => row.years.includes(2021))

  assert.ok(activeGap)
  assert.ok(emptyGap)
  assert.equal(mobileStoryYearSlotHeight(activeGap, 2023), MOBILE_STORY_ACTIVE_YEAR_SLOT_HEIGHT_PX)
  assert.equal(mobileStoryYearSlotHeight(emptyGap, 2021), MOBILE_STORY_YEAR_SLOT_HEIGHT_PX)
})

test('keeps a single empty year explicit and renders every phase only once', () => {
  const result = buildMobileStoryTimeline({
    phases: [phase('ending', '2024-01-01', '2025-06-01'), phase('starting', '2025-06-01', null)],
    events: [memory('memory', '2025-06-01')],
    birthDate: '2023-01-01',
    todayDate: '2026-09-05'
  })
  const sameDayKinds = result.rows.filter(row => row.dateKey === '2025-06-01').map(row => row.kind)

  assert.deepEqual(sameDayKinds, ['memory', 'phase-start'])
  assert.equal(result.rows.filter(row => row.kind === 'phase-start' && row.phase.id === 'ending').length, 1)
  assert.equal(result.rows.filter(row => row.kind === 'phase-start' && row.phase.id === 'starting').length, 1)
  assert.ok(result.rows.some(row => row.kind === 'chronology-marker' && row.marker === 'birth' && row.year === 2023))
})

test('uses one birth marker when birth falls on a decade boundary', () => {
  const result = buildMobileStoryTimeline({
    phases: [],
    events: [memory('recent', '2025-06-01')],
    birthDate: '1990-04-12',
    todayDate: '2026-09-05'
  })
  const birthMarkers = result.rows.filter(row => row.kind === 'chronology-marker' && row.year === 1990)

  assert.equal(birthMarkers.length, 1)
  assert.equal(birthMarkers[0]?.kind === 'chronology-marker' && birthMarkers[0].marker, 'birth')
  assert.equal(result.rows.some(row => row.kind === 'gap' && row.years.includes(1990)), false)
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

test('selects stable story media layouts from source orientation', () => {
  const portrait = media('portrait', 900, 1600)
  const landscape = media('landscape', 1600, 900)
  const square = media('square', null, null, 1)

  assert.equal(storyMediaOrientation(portrait), 'portrait')
  assert.equal(storyMediaOrientation(landscape), 'landscape')
  assert.equal(storyMediaMosaicLayout([portrait]), 'single-portrait')
  assert.equal(storyMediaMosaicLayout([portrait, media('portrait-2', 900, 1600)]), 'pair-columns')
  assert.equal(storyMediaMosaicLayout([landscape, media('landscape-2', 1600, 900)]), 'pair-stacked')
  assert.equal(storyMediaMosaicLayout([square, portrait]), 'pair-mixed')
  assert.equal(storyMediaMosaicLayout([portrait, landscape, square]), 'trio-portrait-lead')
})

test('builds predictable Story export crops and visible copy', () => {
  const portrait = media('portrait', 900, 1600)
  const landscape = media('landscape', 2400, 1000)
  const videos = [{ ...portrait, id: 'video', mediaKind: 'video' as const }]

  assert.equal(storyExportCoverAspectRatio(portrait, 'fill'), 4 / 5)
  assert.equal(storyExportCoverAspectRatio(portrait, 'full'), 3 / 4)
  assert.equal(storyExportCoverAspectRatio(landscape, 'fill'), 2)
  assert.equal(storyExportExcerpt('A short description', true), 'A short description')
  assert.equal(storyExportExcerpt('A short description', false), '')
  assert.match(storyExportExcerpt('word '.repeat(100), true, 32), /…$/)
  assert.equal(storyMediaCollectionLabel([portrait, landscape]), 'View all 2 photos')
  assert.equal(storyMediaCollectionLabel(videos), 'View all 1 video')
  assert.equal(storyMediaCollectionLabel([portrait, ...videos]), 'View all 2 photos and videos')
})

test('calculates calendar-year progress without timezone drift', () => {
  assert.equal(storyYearProgressPercent('2026-01-01'), 0)
  assert.equal(storyYearProgressPercent('2026-12-31'), 100)
  assert.equal(storyYearProgressPercent('not-a-date'), 0)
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
  assert.equal(preferences.mobileStoryProgressMode, 'life')
  assert.equal(userPreferencesSchema.parse({ storyCardAccentMode: 'dots' }).storyCardAccentMode, 'dots')
  assert.equal(userPreferencesSchema.parse({ mobileStoryProgressMode: 'year' }).mobileStoryProgressMode, 'year')
  assert.equal(userPreferencesSchema.parse({ mobileStoryProgressMode: 'none' }).mobileStoryProgressMode, 'none')
})

test('story detail prompt dismissal is durable and one-way', () => {
  const parsed = storyEventSchema.parse({
    ...memory('memory', '2026-01-01'),
    detailPromptDismissed: undefined
  })
  assert.equal(parsed.detailPromptDismissed, false)
  assert.equal(storyEventUpdateSchema.parse({ detailPromptDismissed: true }).detailPromptDismissed, true)
  assert.equal(storyEventUpdateSchema.safeParse({ detailPromptDismissed: false }).success, false)
})
