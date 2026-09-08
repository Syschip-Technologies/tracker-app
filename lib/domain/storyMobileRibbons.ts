import type { StoryPhase } from './story'
import type { StoryTimelineRow } from './storyMobileTimeline'
import { buildStoryRibbonModel, STORY_RIBBON_BAND_THICKNESS_PX } from './storySpineRouting'

export const MOBILE_STORY_RIBBON_SCALE = 9 / STORY_RIBBON_BAND_THICKNESS_PX
export const MOBILE_STORY_SPINE_X = 25

export type MeasuredStoryRow = { row: StoryTimelineRow; top: number; height: number }

/** Route in web coordinates; the SVG scales both axes back to CSS pixels. */
export function buildMobileStoryRibbons(rows: MeasuredStoryRow[], phases: StoryPhase[], birthDate: string, todayDate: string) {
  const scale = MOBILE_STORY_RIBBON_SCALE
  const dates = new Map<string, number>()
  const add = (date: string, y: number) => {
    const bounded = date < birthDate ? birthDate : date > todayDate ? todayDate : date
    if (!dates.has(bounded)) dates.set(bounded, y)
  }
  for (const { row, top, height } of rows) {
    if (row.kind === 'year') continue
    if (row.kind === 'gap') {
      add(`${row.newestYear}-12-31`, top)
      add(`${row.oldestYear}-01-01`, top + height)
    } else add(row.dateKey, top + 20)
  }
  const first = rows[0]
  const last = rows.at(-1)
  if (first) add(first.row.kind === 'year' ? `${first.row.year}-12-31` : first.row.dateKey, first.top)
  if (last) add(last.row.kind === 'year' ? `${last.row.year}-01-01` : last.row.dateKey, last.top + last.height)
  // Same-date cards share the first anchor. Enforce monotonic geometry even when
  // a year heading and a boundary represent the same date.
  let previousY = 0
  const anchors = [...dates].sort(([a], [b]) => b.localeCompare(a)).map(([dateKey, y]) => {
    previousY = Math.max(previousY, y)
    return { id: dateKey, dateKey, y: previousY / scale }
  })
  const newest = anchors[0]
  const oldest = anchors.at(-1)
  const model = buildStoryRibbonModel({
    birthDate, todayDate, phases, anchors, centerX: MOBILE_STORY_SPINE_X / scale,
    visibleDateRanges: newest && oldest ? [{
      id: 'mobile', startDate: oldest.dateKey, endDate: newest.dateKey,
      topY: newest.y, bottomY: oldest.y, clipTopY: newest.y, clipBottomY: oldest.y
    }] : []
  })
  const breaks = rows.flatMap(({ row, top, height }) => {
    if (row.kind !== 'gap' || !row.years.length) return []
    return row.disjointedYears.map((year) => {
      const index = row.years.indexOf(year)
      return top + ((index + 0.5) / row.years.length) * height
    })
  })
  return { model, anchors, breaks }
}
