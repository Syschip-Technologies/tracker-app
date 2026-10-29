/**
 * Invariants:
 * Mobile timeline geometry: one monotonic date map shared by every ribbon so boundaries and overlaps stay exact; preferred date-anchor distances with measured card heights, a 10px collision floor and a 96px cap on empty intervals (no elapsed-time padding after every card). Skipped-year markers keep their clearance and interrupt only the neutral pipe, never active phases.
 */
import type { StoryPhase } from './story'
import type { StoryTimelineRow } from './storyMobileTimeline'
import type { StoryRibbonDateAnchor, StoryRibbonModel } from './storySpineRouting'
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
export const MOBILE_STORY_MEMORY_MARKER_SIZE_PX = 10
export const MOBILE_STORY_YEAR_SLOT_HEIGHT_PX = 11
export const MOBILE_STORY_YEAR_DOT_RADIUS_PX = 1.5
const MOBILE_STORY_YEAR_DOT_CLEARANCE_PX = 8
const MOBILE_STORY_AXIS_EDGE_PX = 16
export const MOBILE_STORY_CARD_GAP_PX = 10
const MOBILE_STORY_GROUP_GAP_PX = MOBILE_STORY_CARD_GAP_PX
const MOBILE_STORY_TIME_PX_PER_YEAR = 180
const MOBILE_STORY_MAX_TIME_GAP_PX = 96
const DAY_MS = 86_400_000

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
}

type MobileStoryDateGroup = {
  dateKey: string
  rows: Array<Exclude<StoryTimelineRow, { kind: 'year' | 'gap' }>>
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

function elapsedDistance(newerDate: string, olderDate: string) {
  const elapsedDays = Math.max(
    0,
    (parseDateKeyToUTC(newerDate).getTime() - parseDateKeyToUTC(olderDate).getTime()) / DAY_MS
  )
  return elapsedDays / 365.2425 * MOBILE_STORY_TIME_PX_PER_YEAR
}

function groupRowsByDate(rows: StoryTimelineRow[]) {
  const groups: MobileStoryDateGroup[] = []
  rows.forEach((row) => {
    if (row.kind === 'year' || row.kind === 'gap') return
    const previous = groups.at(-1)
    if (previous?.dateKey === row.dateKey) previous.rows.push(row)
    else groups.push({ dateKey: row.dateKey, rows: [row] })
  })
  return groups
}

function dateInsideInterval(dateKey: string, newerDate: string, olderDate: string) {
  return dateKey < newerDate && dateKey > olderDate
}

function intervalSpacing(newerDate: string, olderDate: string, disjointedYears: number[]) {
  if (newerDate <= olderDate) return MOBILE_STORY_GROUP_GAP_PX
  const skippedYears = disjointedYears.filter(year => dateInsideInterval(`${year}-07-02`, newerDate, olderDate))
  const skippedYearSpace = skippedYears.length
    ? ((skippedYears.length + 1) * MOBILE_STORY_YEAR_SLOT_HEIGHT_PX) + (MOBILE_STORY_YEAR_DOT_CLEARANCE_PX * 2)
    : 0
  return Math.max(MOBILE_STORY_GROUP_GAP_PX, skippedYearSpace)
}

function locateDateY(dateKey: string, anchors: StoryRibbonDateAnchor[]) {
  if (!anchors.length) return MOBILE_STORY_AXIS_EDGE_PX
  const cssAnchors = anchors.map(anchor => ({ ...anchor, y: anchor.y * MOBILE_STORY_RIBBON_SCALE }))
  const bounded = clampDate(dateKey, cssAnchors.at(-1)!.dateKey, cssAnchors[0]!.dateKey)
  if (bounded >= cssAnchors[0]!.dateKey) return cssAnchors[0]!.y
  if (bounded <= cssAnchors.at(-1)!.dateKey) return cssAnchors.at(-1)!.y

  for (let index = 0; index < cssAnchors.length - 1; index += 1) {
    const newer = cssAnchors[index]!
    const older = cssAnchors[index + 1]!
    if (bounded > newer.dateKey || bounded < older.dateKey) continue
    const span = Math.max(1, parseDateKeyToUTC(newer.dateKey).getTime() - parseDateKeyToUTC(older.dateKey).getTime())
    const offset = parseDateKeyToUTC(newer.dateKey).getTime() - parseDateKeyToUTC(bounded).getTime()
    return newer.y + ((older.y - newer.y) * clamp(offset / span, 0, 1))
  }
  return cssAnchors.at(-1)!.y
}

export function mobileStoryDateAtY(layout: MobileStoryTimelineLayout, y: number) {
  if (!layout.anchors.length) return null
  const cssAnchors = layout.anchors.map(anchor => ({ dateKey: anchor.dateKey, y: anchor.y * MOBILE_STORY_RIBBON_SCALE }))
  const boundedY = clamp(y, cssAnchors[0]!.y, cssAnchors.at(-1)!.y)
  for (let index = 0; index < cssAnchors.length - 1; index += 1) {
    const newer = cssAnchors[index]!
    const older = cssAnchors[index + 1]!
    if (boundedY < newer.y || boundedY > older.y) continue
    const span = Math.max(1, older.y - newer.y)
    const ratio = clamp((boundedY - newer.y) / span, 0, 1)
    const newerTime = parseDateKeyToUTC(newer.dateKey).getTime()
    const olderTime = parseDateKeyToUTC(older.dateKey).getTime()
    return utcDateToDateKey(new Date(newerTime - ((newerTime - olderTime) * ratio)))
  }
  return cssAnchors.at(-1)!.dateKey
}

function measuredHeight(row: StoryTimelineRow, rowHeights: ReadonlyMap<string, number>) {
  return Math.max(1, rowHeights.get(row.key) ?? (row.kind === 'chronology-marker' ? 40 : 82))
}

export function buildMobileStoryTimelineLayout(args: {
  rows: StoryTimelineRow[]
  rowHeights: ReadonlyMap<string, number>
  /** Optional card centres when a row also contains an attached guide. */
  rowAnchorOffsets?: ReadonlyMap<string, number>
  birthDate: string
  todayDate: string
}) {
  const { rows, rowHeights, birthDate, todayDate } = args
  const bounds = timelineBounds(rows, birthDate, todayDate)
  const groups = groupRowsByDate(rows)
  const disjointedYears = rows
    .flatMap(row => row.kind === 'gap' ? row.disjointedYears : [])
    .filter((year, index, values) => (
      values.indexOf(year) === index
      && `${year}-01-01` >= birthDate
      && `${year}-12-31` <= todayDate
    ))
  const positionedRows: MobileStoryPositionedRow[] = []
  const groupAnchors: Array<{ dateKey: string; y: number }> = []
  let renderedBottom = 0
  let previousDate = bounds.newer
  let previousAnchorY = MOBILE_STORY_AXIS_EDGE_PX

  groups.forEach((group) => {
    const heights = group.rows.map(row => measuredHeight(row, rowHeights))
    const anchorOffsets = group.rows.map((row, index) => clamp(args.rowAnchorOffsets?.get(row.key) ?? heights[index]! / 2, 0, heights[index]!))
    const groupHeight = heights.reduce((sum, height) => sum + height, 0)
      + (heights.length - 1) * MOBILE_STORY_CARD_GAP_PX
    const anchorOffset = (anchorOffsets[0]! + groupHeight - heights.at(-1)! + anchorOffsets.at(-1)!) / 2
    const minimumTop = renderedBottom + intervalSpacing(previousDate, group.dateKey, disjointedYears)
    // Time places the group centre; card height consumes that distance before
    // any whitespace is added. Dense entries therefore retain the collision gap.
    const preferredTop = previousAnchorY + elapsedDistance(previousDate, group.dateKey) - anchorOffset
    const groupTop = Math.max(minimumTop, Math.min(preferredTop, renderedBottom + MOBILE_STORY_MAX_TIME_GAP_PX))
    let rowTop = groupTop
    const cardAnchors: number[] = []
    group.rows.forEach((row, index) => {
      const height = measuredHeight(row, rowHeights)
      if (index > 0) rowTop += MOBILE_STORY_CARD_GAP_PX
      const cardAnchorY = rowTop + anchorOffsets[index]!
      cardAnchors.push(cardAnchorY)
      positionedRows.push({
        row,
        top: rowTop,
        height,
        dateY: 0,
        cardAnchorY,
        spacerBefore: rowTop - renderedBottom
      })
      renderedBottom = rowTop + height
      rowTop = renderedBottom
    })
    groupAnchors.push({
      dateKey: group.dateKey,
      y: ((cardAnchors[0] ?? groupTop) + (cardAnchors.at(-1) ?? groupTop)) / 2
    })
    previousAnchorY = groupTop + anchorOffset
    previousDate = group.dateKey
  })

  const tailSpacing = Math.max(
    intervalSpacing(previousDate, bounds.older, disjointedYears),
    Math.min(MOBILE_STORY_MAX_TIME_GAP_PX, previousAnchorY + elapsedDistance(previousDate, bounds.older) - renderedBottom)
  )
  const axisBottom = Math.max(MOBILE_STORY_AXIS_EDGE_PX, renderedBottom + tailSpacing)
  const anchorByDate = new Map<string, number>([
    [bounds.newer, MOBILE_STORY_AXIS_EDGE_PX],
    [bounds.older, axisBottom]
  ])
  groupAnchors.forEach(anchor => anchorByDate.set(anchor.dateKey, anchor.y))
  const anchors = [...anchorByDate]
    .sort(([left], [right]) => right.localeCompare(left))
    .map(([dateKey, y]) => ({ id: `mobile:${dateKey}`, dateKey, y: y / MOBILE_STORY_RIBBON_SCALE }))

  const dateYByKey = new Map(groupAnchors.map(anchor => [anchor.dateKey, anchor.y]))
  positionedRows.forEach((placement) => {
    placement.dateY = dateYByKey.get(placement.row.dateKey) ?? placement.cardAnchorY
  })
  const breaks = disjointedYears
    .map(year => ({ year, y: locateDateY(`${year}-07-02`, anchors) }))
    .filter(item => item.y > MOBILE_STORY_AXIS_EDGE_PX && item.y < axisBottom)
    .sort((left, right) => left.y - right.y)
  const newestYear = Number(bounds.newer.slice(0, 4))
  const oldestYear = Number(bounds.older.slice(0, 4))
  const yearAnchors = Array.from({ length: Math.max(1, newestYear - oldestYear + 1) }, (_, index) => {
    const year = newestYear - index
    const dateKey = clampDate(`${year}-07-02`, bounds.older, bounds.newer)
    return { year, y: locateDateY(dateKey, anchors) }
  })
  const axisTop = anchors[0]?.y != null ? anchors[0].y * MOBILE_STORY_RIBBON_SCALE : MOBILE_STORY_AXIS_EDGE_PX
  const height = Math.max(axisBottom + MOBILE_STORY_AXIS_EDGE_PX, renderedBottom)

  return { rows: positionedRows, anchors, breaks, yearAnchors, height, axisTop, axisBottom } satisfies MobileStoryTimelineLayout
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
