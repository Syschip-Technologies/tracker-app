import type { StoryPhase } from './story'
import type { StoryTimelineRow } from './storyMobileTimeline'
import type { StoryRibbonDateAnchor, StoryRibbonModel } from './storySpineRouting'
import { buildStoryRibbonModel, STORY_RIBBON_BAND_THICKNESS_PX, STORY_RIBBON_TRACK_PITCH_PX } from './storySpineRouting'
import { STORY_PHASE_MAX_SIMULTANEOUS } from './storyPhaseRules'
import { parseDateKeyToUTC } from './storyLayout'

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
export const MOBILE_STORY_YEAR_SLOT_HEIGHT_PX = 11
export const MOBILE_STORY_YEAR_DOT_RADIUS_PX = 1.5
const MOBILE_STORY_YEAR_DOT_CLEARANCE_PX = 8
const MOBILE_STORY_AXIS_EDGE_PX = 16
const MOBILE_STORY_CARD_GAP_PX = 10
const MOBILE_STORY_MIN_YEAR_HEIGHT_PX = 72
const MOBILE_STORY_MAX_YEAR_HEIGHT_PX = 180
const DAY_MS = 86_400_000
const DAYS_PER_YEAR = 365.2425

export type MobileStoryYearBreak = { year: number; y: number }
export type MobileStoryPositionedRow = {
  row: Exclude<StoryTimelineRow, { kind: 'year' | 'gap' }>
  top: number
  height: number
  dateY: number
  cardAnchorY: number
  spacerBefore: number
}
export type MobileStoryTimelineLayout = {
  rows: MobileStoryPositionedRow[]
  anchors: StoryRibbonDateAnchor[]
  breaks: MobileStoryYearBreak[]
  yearAnchors: Array<{ year: number; y: number }>
  height: number
  axisTop: number
  axisBottom: number
  pixelsPerDay: number
}

type TimeSegment = {
  year: number
  newerDate: string
  olderDate: string
  newerTime: number
  olderTime: number
  compressed: boolean
  top: number
  bottom: number
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function rowDateBounds(row: StoryTimelineRow) {
  if (row.kind === 'gap') return { newer: `${row.newestYear}-12-31`, older: `${row.oldestYear}-01-01` }
  if (row.kind === 'year') return { newer: `${row.year}-12-31`, older: `${row.year}-01-01` }
  return { newer: row.dateKey, older: row.dateKey }
}

function timelineBounds(rows: StoryTimelineRow[], birthDate: string, todayDate: string) {
  if (!rows.length) return { newer: todayDate, older: birthDate }
  let newer = birthDate
  let older = todayDate
  for (const row of rows) {
    const bounds = rowDateBounds(row)
    if (bounds.newer > newer) newer = bounds.newer
    if (bounds.older < older) older = bounds.older
  }
  return {
    newer: clampDate(newer, birthDate, todayDate),
    older: clampDate(older, birthDate, todayDate)
  }
}

function clampDate(value: string, min: string, max: string) {
  return value < min ? min : value > max ? max : value
}

function buildSegments(args: {
  newerDate: string
  olderDate: string
  compressedYears: Set<number>
  pixelsPerDay: number
}) {
  const segments: TimeSegment[] = []
  const newestYear = Number(args.newerDate.slice(0, 4))
  const oldestYear = Number(args.olderDate.slice(0, 4))
  let cursor = MOBILE_STORY_AXIS_EDGE_PX

  for (let year = newestYear; year >= oldestYear; year -= 1) {
    const newerDate = year === newestYear ? args.newerDate : `${year + 1}-01-01`
    const olderDate = year === oldestYear ? args.olderDate : `${year}-01-01`
    const newerTime = parseDateKeyToUTC(newerDate).getTime()
    const olderTime = parseDateKeyToUTC(olderDate).getTime()
    const durationDays = Math.max(1, (newerTime - olderTime) / DAY_MS)
    const compressed = args.compressedYears.has(year)
    const height = compressed ? MOBILE_STORY_YEAR_SLOT_HEIGHT_PX : durationDays * args.pixelsPerDay
    segments.push({ year, newerDate, olderDate, newerTime, olderTime, compressed, top: cursor, bottom: cursor + height })
    cursor += height
  }
  return segments
}

function locateDateY(dateKey: string, segments: TimeSegment[]) {
  const segment = segments.find(candidate => dateKey <= candidate.newerDate && dateKey >= candidate.olderDate)
    ?? (dateKey >= (segments[0]?.newerDate ?? dateKey) ? segments[0] : segments.at(-1))
  if (!segment) return MOBILE_STORY_AXIS_EDGE_PX
  const span = Math.max(1, segment.newerTime - segment.olderTime)
  const dateTime = clamp(parseDateKeyToUTC(dateKey).getTime(), segment.olderTime, segment.newerTime)
  return segment.top + (((segment.newerTime - dateTime) / span) * (segment.bottom - segment.top))
}

function measuredHeight(row: StoryTimelineRow, rowHeights: ReadonlyMap<string, number>) {
  return Math.max(1, rowHeights.get(row.key) ?? (row.kind === 'chronology-marker' ? 40 : 82))
}

export function buildMobileStoryTimelineLayout(args: {
  rows: StoryTimelineRow[]
  phases: StoryPhase[]
  rowHeights: ReadonlyMap<string, number>
  birthDate: string
  todayDate: string
  viewportHeight: number
}) {
  const { rows, phases, rowHeights, birthDate, todayDate } = args
  const bounds = timelineBounds(rows, birthDate, todayDate)
  const currentYear = Number(todayDate.slice(0, 4))
  const birthYear = Number(birthDate.slice(0, 4))
  const memoryYears = new Set(rows.flatMap(row => row.kind === 'memory' ? [Number(row.dateKey.slice(0, 4))] : []))
  const compressedYears = new Set<number>()
  for (let year = Number(bounds.newer.slice(0, 4)); year >= Number(bounds.older.slice(0, 4)); year -= 1) {
    if (year === currentYear || year === birthYear || memoryYears.has(year)) continue
    const yearStart = `${year}-01-01`
    const yearEnd = `${year}-12-31`
    const coveredByPhase = phases.some(phase => phase.startDate <= yearEnd && (phase.endDate ?? todayDate) >= yearStart)
    if (!coveredByPhase) compressedYears.add(year)
  }

  const oldestTime = parseDateKeyToUTC(bounds.older).getTime()
  const newestTime = parseDateKeyToUTC(bounds.newer).getTime()
  const totalDays = Math.max(1, (newestTime - oldestTime) / DAY_MS)
  const compressedDays = [...compressedYears].reduce((sum, year) => {
    const start = Math.max(oldestTime, parseDateKeyToUTC(`${year}-01-01`).getTime())
    const end = Math.min(newestTime, parseDateKeyToUTC(`${year + 1}-01-01`).getTime())
    return sum + Math.max(0, (end - start) / DAY_MS)
  }, 0)
  const uncompressedDays = Math.max(1, totalDays - compressedDays)
  const baseScale = MOBILE_STORY_MIN_YEAR_HEIGHT_PX / DAYS_PER_YEAR
  const maxScale = MOBILE_STORY_MAX_YEAR_HEIGHT_PX / DAYS_PER_YEAR
  const viewportTarget = Math.max(360, args.viewportHeight * 0.72)
  const viewportScale = (viewportTarget - (compressedYears.size * MOBILE_STORY_YEAR_SLOT_HEIGHT_PX)) / uncompressedDays
  const contentByYear = new Map<number, number>()
  rows.forEach((row) => {
    if (row.kind !== 'memory' && row.kind !== 'phase-start') return
    const year = Number(row.dateKey.slice(0, 4))
    contentByYear.set(year, (contentByYear.get(year) ?? 0) + measuredHeight(row, rowHeights) + MOBILE_STORY_CARD_GAP_PX)
  })
  const contentScale = Math.max(0, ...[...contentByYear.values()].map(height => (height * 0.72) / DAYS_PER_YEAR))
  const pixelsPerDay = clamp(Math.max(baseScale, viewportScale, contentScale), baseScale, maxScale)
  const segments = buildSegments({ newerDate: bounds.newer, olderDate: bounds.older, compressedYears, pixelsPerDay })
  const anchors = segments.flatMap(segment => [
    { id: `mobile:${segment.newerDate}`, dateKey: segment.newerDate, y: segment.top / MOBILE_STORY_RIBBON_SCALE },
    { id: `mobile:${segment.olderDate}`, dateKey: segment.olderDate, y: segment.bottom / MOBILE_STORY_RIBBON_SCALE }
  ])
  const dedupedAnchors = anchors.filter((anchor, index) => !index || anchor.dateKey !== anchors[index - 1]!.dateKey)
  const breaks = segments.filter(segment => segment.compressed).map(segment => ({ year: segment.year, y: (segment.top + segment.bottom) / 2 }))
  const yearAnchors = segments.map(segment => ({ year: segment.year, y: (segment.top + segment.bottom) / 2 }))

  let flowBottom = 0
  const positionedRows = rows
    .filter((row): row is Exclude<StoryTimelineRow, { kind: 'year' | 'gap' }> => row.kind !== 'year' && row.kind !== 'gap')
    .map((row) => {
      const height = measuredHeight(row, rowHeights)
      const dateY = locateDateY(row.dateKey, segments)
      const anchorOffset = row.kind === 'chronology-marker' ? height / 2 : Math.min(MOBILE_STORY_CARD_ANCHOR_Y_PX, height / 2)
      const top = Math.max(flowBottom, dateY - anchorOffset)
      const spacerBefore = top - flowBottom
      const cardAnchorY = top + anchorOffset
      flowBottom = top + height + MOBILE_STORY_CARD_GAP_PX
      return { row, top, height, dateY, cardAnchorY, spacerBefore }
    })
  const axisTop = segments[0]?.top ?? MOBILE_STORY_AXIS_EDGE_PX
  const axisBottom = segments.at(-1)?.bottom ?? axisTop
  const height = Math.max(axisBottom + MOBILE_STORY_AXIS_EDGE_PX, flowBottom - MOBILE_STORY_CARD_GAP_PX)

  return { rows: positionedRows, anchors: dedupedAnchors, breaks, yearAnchors, height, axisTop, axisBottom, pixelsPerDay } satisfies MobileStoryTimelineLayout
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
export function buildMobileStoryRibbons(layout: MobileStoryTimelineLayout, phases: StoryPhase[], birthDate: string, todayDate: string) {
  const scale = MOBILE_STORY_RIBBON_SCALE
  const newest = layout.anchors[0]
  const oldest = layout.anchors.at(-1)
  const routedModel = buildStoryRibbonModel({
    birthDate, todayDate, phases, anchors: layout.anchors, centerX: MOBILE_STORY_SPINE_X / scale,
    visibleDateRanges: newest && oldest ? [{
      id: 'mobile', startDate: oldest.dateKey, endDate: newest.dateKey,
      topY: newest.y, bottomY: oldest.y, clipTopY: newest.y, clipBottomY: oldest.y
    }] : []
  })
  return { model: splitDefaultTimePaths(routedModel, layout.breaks), anchors: layout.anchors, breaks: layout.breaks }
}
