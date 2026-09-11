import type { StoryPhase } from './story'
import type { StoryTimelineRow } from './storyMobileTimeline'
import type { StoryRibbonModel } from './storySpineRouting'
import { buildStoryRibbonModel, STORY_RIBBON_BAND_THICKNESS_PX, STORY_RIBBON_TRACK_PITCH_PX } from './storySpineRouting'
import { STORY_PHASE_MAX_SIMULTANEOUS } from './storyPhaseRules'
import { parseDateKeyToUTC, utcDateToDateKey } from './storyLayout'

export const MOBILE_STORY_RIBBON_SCALE = 9 / STORY_RIBBON_BAND_THICKNESS_PX
export const MOBILE_STORY_RIBBON_BAND_THICKNESS_PX = STORY_RIBBON_BAND_THICKNESS_PX * MOBILE_STORY_RIBBON_SCALE
const MOBILE_STORY_RIBBON_TRACK_PITCH_PX = STORY_RIBBON_TRACK_PITCH_PX * MOBILE_STORY_RIBBON_SCALE
export const MOBILE_STORY_RIBBON_ENVELOPE_WIDTH_PX = MOBILE_STORY_RIBBON_BAND_THICKNESS_PX
  + ((STORY_PHASE_MAX_SIMULTANEOUS - 1) * MOBILE_STORY_RIBBON_TRACK_PITCH_PX)
export const MOBILE_STORY_SPINE_X = MOBILE_STORY_RIBBON_ENVELOPE_WIDTH_PX / 2
export const MOBILE_STORY_CONNECTOR_SIZE_PX = 9
const MOBILE_STORY_CONNECTOR_CLEARANCE_PX = 4
export const MOBILE_STORY_RIBBON_COLUMN_WIDTH_PX = MOBILE_STORY_RIBBON_ENVELOPE_WIDTH_PX
  + MOBILE_STORY_CONNECTOR_SIZE_PX
  + (MOBILE_STORY_CONNECTOR_CLEARANCE_PX * 2)
export const MOBILE_STORY_CARD_ANCHOR_Y_PX = 20
export const MOBILE_STORY_MEMORY_MARKER_SIZE_PX = 10
export const MOBILE_STORY_GAP_PADDING_Y_PX = 8
// Empty calendar years stay compact; years crossed by an active phase retain a
// consistent time scale so ribbon length remains meaningful.
export const MOBILE_STORY_ACTIVE_YEAR_SLOT_HEIGHT_PX = 56
export const MOBILE_STORY_YEAR_SLOT_HEIGHT_PX = 11
export const MOBILE_STORY_YEAR_DOT_RADIUS_PX = 1.5
const MOBILE_STORY_YEAR_DOT_CLEARANCE_PX = 8

export type MeasuredStoryRow = { row: StoryTimelineRow; top: number; height: number }
export type MobileStoryYearBreak = { year: number; y: number }

export function mobileStoryYearSlotHeight(
  row: Extract<StoryTimelineRow, { kind: 'gap' }>,
  year: number,
  birthDate?: string,
  todayDate?: string
) {
  if (row.disjointedYears.includes(year)) return MOBILE_STORY_YEAR_SLOT_HEIGHT_PX
  if (!birthDate || !todayDate) return MOBILE_STORY_ACTIVE_YEAR_SLOT_HEIGHT_PX

  const yearStart = parseDateKeyToUTC(`${year}-01-01`).getTime()
  const nextYearStart = parseDateKeyToUTC(`${year + 1}-01-01`).getTime()
  const visibleStart = Math.max(yearStart, parseDateKeyToUTC(birthDate).getTime())
  const visibleEnd = Math.min(nextYearStart, parseDateKeyToUTC(todayDate).getTime() + 86_400_000)
  const visibleFraction = Math.max(0, visibleEnd - visibleStart) / (nextYearStart - yearStart)
  return MOBILE_STORY_ACTIVE_YEAR_SLOT_HEIGHT_PX * visibleFraction
}

function gapYearSlots(row: Extract<StoryTimelineRow, { kind: 'gap' }>, top: number, height: number, birthDate: string, todayDate: string) {
  const contentHeight = Math.max(0, height - (MOBILE_STORY_GAP_PADDING_Y_PX * 2))
  const slotHeights = row.years.map(year => mobileStoryYearSlotHeight(row, year, birthDate, todayDate))
  const slotsHeight = slotHeights.reduce((sum, slotHeight) => sum + slotHeight, 0)
  const slotsTop = top + MOBILE_STORY_GAP_PADDING_Y_PX + (Math.max(0, contentHeight - slotsHeight) / 2)
  let offset = 0

  return row.years.map((year, index) => {
    const yearStart = `${year}-01-01`
    const yearEnd = `${year}-12-31`
    const startDate = yearStart < birthDate ? birthDate : yearStart
    const endDate = yearEnd > todayDate ? todayDate : yearEnd
    const startTime = parseDateKeyToUTC(startDate).getTime()
    const endTime = parseDateKeyToUTC(endDate).getTime()

    const slotHeight = slotHeights[index] ?? MOBILE_STORY_YEAR_SLOT_HEIGHT_PX
    const slot = {
      year,
      dateKey: utcDateToDateKey(new Date(startTime + ((endTime - startTime) / 2))),
      y: slotsTop + offset + (slotHeight / 2)
    }
    offset += slotHeight
    return slot
  })
}

function splitDefaultTimePaths(model: StoryRibbonModel, breaks: MobileStoryYearBreak[]): StoryRibbonModel {
  if (!breaks.length) return model

  const cutHalfHeight = (
    (MOBILE_STORY_RIBBON_BAND_THICKNESS_PX / 2)
    + MOBILE_STORY_YEAR_DOT_RADIUS_PX
    + MOBILE_STORY_YEAR_DOT_CLEARANCE_PX
  ) / MOBILE_STORY_RIBBON_SCALE
  const cuts = breaks
    .map(({ y }) => ({ start: (y / MOBILE_STORY_RIBBON_SCALE) - cutHalfHeight, end: (y / MOBILE_STORY_RIBBON_SCALE) + cutHalfHeight }))
    .sort((left, right) => left.start - right.start)
    .reduce<{ start: number; end: number }[]>((merged, cut) => {
      const previous = merged.at(-1)
      if (previous && cut.start <= previous.end) previous.end = Math.max(previous.end, cut.end)
      else merged.push({ ...cut })
      return merged
    }, [])

  const fillPaths = model.fillPaths.flatMap((path) => {
    if (model.phaseDisplayColorKeyById[path.phaseId] !== 'default-time') return [path]
    if (!path.defaultTimeSpan) return [path]
    const { x, startY, endY } = path.defaultTimeSpan
    const top = Math.min(startY, endY)
    const bottom = Math.max(startY, endY)
    const pathCuts = cuts.filter(cut => cut.end > top && cut.start < bottom)
    if (!pathCuts.length) return [path]

    const spans: Array<{ start: number; end: number }> = []
    let cursor = top
    pathCuts.forEach((cut) => {
      const cutStart = Math.max(top, cut.start)
      const cutEnd = Math.min(bottom, cut.end)
      if (cutStart - cursor > 0.01) spans.push({ start: cursor, end: cutStart })
      cursor = Math.max(cursor, cutEnd)
    })
    if (bottom - cursor > 0.01) spans.push({ start: cursor, end: bottom })

    return spans.map((span, index) => ({
      ...path,
      id: `${path.id}-mobile-break-${index}`,
      defaultTimeSpan: { x, startY: span.start, endY: span.end },
      d: `M ${x} ${span.start} L ${x} ${span.end}`,
      linecap: 'round' as const
    }))
  })

  return { ...model, fillPaths }
}

/** Route in web coordinates; the SVG scales both axes back to CSS pixels. */
export function buildMobileStoryRibbons(rows: MeasuredStoryRow[], phases: StoryPhase[], birthDate: string, todayDate: string) {
  const scale = MOBILE_STORY_RIBBON_SCALE
  const dates = new Map<string, number>()
  const yearSlots: Array<MobileStoryYearBreak & { disjointed: boolean; dateKey: string }> = []
  const add = (date: string, y: number) => {
    const bounded = date < birthDate ? birthDate : date > todayDate ? todayDate : date
    if (!dates.has(bounded)) dates.set(bounded, y)
  }
  for (const { row, top, height } of rows) {
    if (row.kind === 'year') {
      add(`${row.year}-12-31`, top)
      continue
    }
    if (row.kind === 'gap') {
      add(`${row.newestYear}-12-31`, top)
      add(`${row.oldestYear}-01-01`, top + height)
      const disjointedYears = new Set(row.disjointedYears)
      gapYearSlots(row, top, height, birthDate, todayDate).forEach((slot) => {
        add(slot.dateKey, slot.y)
        yearSlots.push({ ...slot, disjointed: disjointedYears.has(slot.year) })
      })
    } else add(row.dateKey, top + MOBILE_STORY_CARD_ANCHOR_Y_PX)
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
  const routedModel = buildStoryRibbonModel({
    birthDate, todayDate, phases, anchors, centerX: MOBILE_STORY_SPINE_X / scale,
    visibleDateRanges: newest && oldest ? [{
      id: 'mobile', startDate: oldest.dateKey, endDate: newest.dateKey,
      topY: newest.y, bottomY: oldest.y, clipTopY: newest.y, clipBottomY: oldest.y
    }] : []
  })
  const breaks: MobileStoryYearBreak[] = yearSlots
    .filter(slot => slot.disjointed)
    .map(({ year, y }) => ({ year, y }))
  return { model: splitDefaultTimePaths(routedModel, breaks), anchors, breaks }
}
