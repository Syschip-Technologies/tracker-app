import type { StoryPhase } from './story';
import { STORY_PHASE_MAX_SIMULTANEOUS } from './storyPhaseRules';
import { addDaysUTC, parseDateKeyToUTC, utcDateToDateKey } from './storyLayout';

export type StoryRibbonDateAnchor = {
  id: string;
  dateKey: string;
  y: number;
};

export type StoryRibbonVisibleDateRange = {
  id: string;
  startDate: string;
  endDate: string;
  topY: number;
  bottomY: number;
  clipTopY?: number;
  clipBottomY?: number;
};

export type StoryRibbonFillPath = {
  id: string;
  phaseId: string;
  d: string;
  zIndex: number;
  render: 'fill' | 'stroke';
  strokeWidth?: number;
  linecap?: 'round' | 'butt' | 'square';
  linejoin?: 'round' | 'miter' | 'bevel';
  fillOpacity?: number;
  /** Straight neutral-time span, exposed for platform-specific discontinuities. */
  defaultTimeSpan?: { x: number; startY: number; endY: number };
  gradient?: {
    id: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    startOpacity: number;
    endOpacity: number;
  };
};

export type StoryRibbonHitPath = {
  id: string;
  phaseId: string;
  d: string;
  strokeWidth: number;
};

export type StoryRibbonPhaseStartAnchor = {
  phaseId: string;
  x: number;
  y: number;
  connectorSide: 'left' | 'right';
  connectorTargetX: number;
  connectorTargetY: number;
};

export type StoryRibbonModel = {
  bandThickness: number;
  routeStartY: number;
  routeEndY: number;
  fillPaths: StoryRibbonFillPath[];
  hitPaths: StoryRibbonHitPath[];
  phaseStartAnchors: StoryRibbonPhaseStartAnchor[];
  phaseDisplayColorKeyById: Record<string, string>;
};

type RibbonSlice = {
  id: string;
  rangeId: string;
  startDate: string;
  endDateExclusive: string;
  startY: number;
  endY: number;
  activePhases: StoryPhase[];
  orderIds: string[];
};

type RibbonEdgePoint = {
  x: number;
  y: number;
};

type RibbonCenterlinePoint = RibbonEdgePoint & {
  offset: number;
};

type PhaseRouteSegment = {
  rangeId: string;
  startY: number;
  endY: number;
  points: RibbonCenterlinePoint[];
};

type RenderedPipeSegment = {
  id: string;
  phaseId: string;
  points: RibbonCenterlinePoint[];
  zIndex: number;
  kind: 'stable' | 'transition';
  role: 'stable' | 'through' | 'start' | 'end';
  underpaintPx?: number;
};

function laneIndex(orderIds: string[], phaseId: string): number | null {
  const index = orderIds.indexOf(phaseId);
  return index >= 0 ? index : null;
}

function stableSegmentZIndex(params: { laneIndex: number; phaseIndex: number }) {
  // Stable segments shouldn't affect transition precedence, but need deterministic stacking to
  // avoid anti-alias seams. Lane index dominates, phaseIndex breaks ties.
  return 1_000 + (params.laneIndex * 100) + params.phaseIndex;
}

function transitionSegmentZIndex(params: { role: 'through' | 'start' | 'end'; laneIndex: number; phaseIndex: number }) {
  // Contract:
  // - Through (present on both sides of the boundary) must always paint above start/end segments.
  // - Lane index dominates within each role so dense clusters are stable (rightmost paints last).
  // - phaseIndex breaks ties deterministically.
  const roleBase = params.role === 'through' ? 3_000 : 2_000;
  return roleBase + (params.laneIndex * 100) + params.phaseIndex;
}

const MAX_PHASE_PIPES = STORY_PHASE_MAX_SIMULTANEOUS;
const DEFAULT_TIME_PHASE_ID = '__story-default-time__';
export const STORY_RIBBON_BAND_THICKNESS_PX = 12;
const BAND_THICKNESS_PX = STORY_RIBBON_BAND_THICKNESS_PX;
// Independent SVG strokes that touch exactly edge-to-edge can reveal a subpixel
// background seam. Use a tiny geometric overlap while keeping the visual lane
// width constant.
const TRACK_EDGE_OVERLAP_PX = 0.35;
const TRACK_GAP_PX = -TRACK_EDGE_OVERLAP_PX;
export const STORY_RIBBON_TRACK_PITCH_PX = BAND_THICKNESS_PX + TRACK_GAP_PX;
const TRACK_PITCH_PX = STORY_RIBBON_TRACK_PITCH_PX;
const PRESENT_FADE_EXTENSION_PX = BAND_THICKNESS_PX * 1.7;
const LANE_TRANSITION_HALF_PX = Math.max(2.5, BAND_THICKNESS_PX * 0.24);
const MIN_DEFAULT_VISUAL_GAP_PX = Math.max(2, BAND_THICKNESS_PX * 0.16);
const MIN_STABLE_BODY_PX = BAND_THICKNESS_PX * 2.1;
// Small vertical overlap between stable and transition overlay strokes to avoid AA seams at the
// boundary where we switch between slice-local overlays.
const OVERLAY_SEAM_OVERLAP_PX = Math.max(1.1, BAND_THICKNESS_PX * 0.16);
const THROUGH_SEGMENT_UNDERPAINT_PX = 0;
const PHASE_DISPLAY_TONE_ORDER = [500, 200, 800, 300, 700] as const;
const clampNumber = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const compareDateDesc = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);

const phaseSort = (left: StoryPhase, right: StoryPhase) => {
  if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
  if (left.startDate !== right.startDate) return left.startDate.localeCompare(right.startDate);
  return left.title.localeCompare(right.title);
};

function normalizePhaseColorFamily(colorKey: string | null | undefined) {
  const safe = (colorKey || 'violet').toLowerCase().replace(/[^a-z0-9-]/g, '');
  const [family] = safe.split('-');
  return family || 'violet';
}

function phaseDisplayColorKey(colorFamily: string, tone: (typeof PHASE_DISPLAY_TONE_ORDER)[number]) {
  return `${colorFamily}-${tone}`;
}

function addTouchAdjacencyForOrder(args: {
  orderIds: string[];
  phaseById: Map<string, StoryPhase>;
  adjacencyById: Map<string, Set<string>>;
}) {
  const { orderIds, phaseById, adjacencyById } = args;
  for (let index = 0; index < orderIds.length - 1; index += 1) {
    const leftId = orderIds[index]!;
    const rightId = orderIds[index + 1]!;
    const leftPhase = phaseById.get(leftId);
    const rightPhase = phaseById.get(rightId);
    if (!leftPhase || !rightPhase) continue;
    if (normalizePhaseColorFamily(leftPhase.colorKey) !== normalizePhaseColorFamily(rightPhase.colorKey)) continue;
    const leftNeighbors = adjacencyById.get(leftId) ?? new Set<string>();
    const rightNeighbors = adjacencyById.get(rightId) ?? new Set<string>();
    leftNeighbors.add(rightId);
    rightNeighbors.add(leftId);
    adjacencyById.set(leftId, leftNeighbors);
    adjacencyById.set(rightId, rightNeighbors);
  }
}

function resolvePhaseDisplayColorKeys(args: {
  phases: StoryPhase[];
  slices: RibbonSlice[];
  boundaries: Array<{ leftOrder: string[]; rightOrder: string[] }>;
}) {
  const { phases, slices, boundaries } = args;
  const phaseById = new Map(phases.map((phase) => [phase.id, phase]));
  const adjacencyById = new Map<string, Set<string>>();

  slices.forEach((slice) => {
    if (slice.orderIds.length > 1) {
      addTouchAdjacencyForOrder({
        orderIds: slice.orderIds,
        phaseById,
        adjacencyById
      });
    }
  });

  boundaries.forEach((boundary) => {
    const boundaryOrder = transitionPhaseOrder(boundary.leftOrder, boundary.rightOrder);
    if (boundaryOrder.length > 1) {
      addTouchAdjacencyForOrder({
        orderIds: boundaryOrder,
        phaseById,
        adjacencyById
      });
    }
  });

  const phasesByFamily = new Map<string, StoryPhase[]>();
  phases.forEach((phase) => {
    const family = normalizePhaseColorFamily(phase.colorKey);
    const familyPhases = phasesByFamily.get(family) ?? [];
    familyPhases.push(phase);
    phasesByFamily.set(family, familyPhases);
  });

  const resolved: Record<string, string> = {};
  phasesByFamily.forEach((familyPhases, family) => {
    const orderedPhases = [...familyPhases].sort((left, right) => {
      const byCoreSort = phaseSort(left, right);
      if (byCoreSort !== 0) return byCoreSort;
      return left.id.localeCompare(right.id);
    });

    const toneIndexById = new Map<string, number>();
    orderedPhases.forEach((phase) => {
      const neighborToneIndexes = new Set(
        [...(adjacencyById.get(phase.id) ?? new Set<string>())]
          .map((neighborId) => toneIndexById.get(neighborId))
          .filter((value): value is number => value != null)
      );

      let toneIndex = PHASE_DISPLAY_TONE_ORDER.findIndex((_, index) => !neighborToneIndexes.has(index));
      if (toneIndex === -1) toneIndex = 0;
      toneIndexById.set(phase.id, toneIndex);
      resolved[phase.id] = phaseDisplayColorKey(family, PHASE_DISPLAY_TONE_ORDER[toneIndex]!);
    });
  });

  phases.forEach((phase) => {
    if (!resolved[phase.id]) {
      resolved[phase.id] = phaseDisplayColorKey(normalizePhaseColorFamily(phase.colorKey), PHASE_DISPLAY_TONE_ORDER[0]);
    }
  });

  return resolved;
}

function getLaneCenters(order: string[]) {
  const laneCount = Math.max(1, order.length);
  const stackHeight = BAND_THICKNESS_PX + ((laneCount - 1) * TRACK_PITCH_PX);
  return order.map((_, index) => ((-stackHeight / 2) + (BAND_THICKNESS_PX / 2) + (index * TRACK_PITCH_PX)));
}

function clampPhaseIds(ids: string[]) {
  return ids.slice(0, MAX_PHASE_PIPES);
}

function resolveStablePhaseOrder(prev: string[], active: StoryPhase[]) {
  const activeIds = clampPhaseIds(active.map((phase) => phase.id));
  if (activeIds.length <= 1) return activeIds;

  const kept = prev.filter((id) => activeIds.includes(id));
  const keptSet = new Set(kept);
  const added = active
    .filter((phase) => activeIds.includes(phase.id) && !keptSet.has(phase.id))
    .sort(phaseSort)
    .map((phase) => phase.id);
  return clampPhaseIds([...kept, ...added]);
}

function transitionPhaseOrder(leftIds: string[], rightIds: string[]) {
  const ordered = [...leftIds];
  rightIds.forEach((id) => {
    if (!ordered.includes(id)) ordered.push(id);
  });
  return ordered;
}

function buildTrackPath(points: RibbonEdgePoint[]) {
  if (points.length < 2) return '';
  const parts = [`M ${points[0]!.x} ${points[0]!.y}`];
  for (let index = 1; index < points.length; index += 1) {
    const point = points[index]!;
    parts.push(`L ${point.x} ${point.y}`);
  }
  return parts.join(' ');
}

function laneOffset(orderIds: string[], phaseId: string) {
  const index = orderIds.indexOf(phaseId);
  if (index < 0) return null;
  return getLaneCenters(orderIds)[index] ?? 0;
}

function ordersMatch(left: string[], right: string[]) {
  if (left.length !== right.length) return false;
  return left.every((phaseId, index) => phaseId === right[index]);
}

function shouldCutStableAtBoundary(args: {
  newerSlice: RibbonSlice;
  olderSlice: RibbonSlice;
  phaseId: string;
}) {
  const { newerSlice, olderSlice, phaseId } = args;
  if (newerSlice.rangeId !== olderSlice.rangeId) return false;
  if (!newerSlice.orderIds.length || !olderSlice.orderIds.length) return false;
  if (ordersMatch(newerSlice.orderIds, olderSlice.orderIds)) return false;
  return newerSlice.orderIds.includes(phaseId) || olderSlice.orderIds.includes(phaseId);
}

function boundaryTransitionHalfPx(newerSlice: RibbonSlice, olderSlice: RibbonSlice) {
  const newerSpan = Math.max(0, newerSlice.endY - newerSlice.startY);
  const olderSpan = Math.max(0, olderSlice.endY - olderSlice.startY);
  return Math.min(
    LANE_TRANSITION_HALF_PX,
    Math.max(0, newerSpan * 0.42),
    Math.max(0, olderSpan * 0.42)
  );
}

function reserveDefaultGapPx(slice: RibbonSlice) {
  if (slice.orderIds.length > 0) return 0;
  const span = Math.max(0, slice.endY - slice.startY);
  if (span <= 0.01) return 0;
  return Math.min(span * 0.5, MIN_DEFAULT_VISUAL_GAP_PX);
}

function reserveDefaultCapBoundaryPx(slice: RibbonSlice | undefined) {
  if (!slice || slice.orderIds.length > 0) return 0;
  return reserveDefaultGapPx(slice);
}

function boundaryTransitionBounds(newerSlice: RibbonSlice, olderSlice: RibbonSlice) {
  const transitionHalf = boundaryTransitionHalfPx(newerSlice, olderSlice);
  if (transitionHalf <= 0.01) return null;

  const newerDefaultReserve = reserveDefaultGapPx(newerSlice);
  const olderDefaultReserve = reserveDefaultGapPx(olderSlice);
  const startY = Math.max(
    newerSlice.startY,
    newerSlice.endY - transitionHalf - OVERLAY_SEAM_OVERLAP_PX + newerDefaultReserve
  );
  const endY = Math.min(
    olderSlice.endY,
    olderSlice.startY + transitionHalf + OVERLAY_SEAM_OVERLAP_PX - olderDefaultReserve
  );

  if (endY - startY <= 0.01) return null;
  return { startY, endY, transitionHalf };
}

function appendCenterlinePoint(points: RibbonCenterlinePoint[], point: RibbonCenterlinePoint) {
  const previous = points[points.length - 1];
  if (
    previous
    && Math.abs(previous.x - point.x) <= 0.01
    && Math.abs(previous.y - point.y) <= 0.01
    && Math.abs(previous.offset - point.offset) <= 0.01
  ) {
    return;
  }
  points.push(point);
}

function appendCenterlinePoints(points: RibbonCenterlinePoint[], nextPoints: RibbonCenterlinePoint[]) {
  nextPoints.forEach((point) => appendCenterlinePoint(points, point));
}

function normalizeCenterlinePoints(points: RibbonCenterlinePoint[]) {
  const sorted = [...points].sort((left, right) => {
    if (Math.abs(left.y - right.y) > 0.01) return left.y - right.y;
    return left.x - right.x;
  });
  const normalized: RibbonCenterlinePoint[] = [];
  sorted.forEach((point) => appendCenterlinePoint(normalized, point));
  return normalized;
}

function appendPhaseRouteSegment(
  segmentsByPhase: Map<string, PhaseRouteSegment[]>,
  phaseId: string,
  rangeId: string,
  rawPoints: RibbonCenterlinePoint[]
) {
  const points = normalizeCenterlinePoints(rawPoints);
  if (points.length < 2) return;
  const existing = segmentsByPhase.get(phaseId) ?? [];
  existing.push({
    rangeId,
    startY: points[0]!.y,
    endY: points[points.length - 1]!.y,
    points
  });
  segmentsByPhase.set(phaseId, existing);
}

function mergePhaseRouteSegments(segments: PhaseRouteSegment[]) {
  const merged: RibbonCenterlinePoint[] = [];
  [...segments]
    .sort((left, right) => {
      if (Math.abs(left.startY - right.startY) > 0.01) return left.startY - right.startY;
      return left.endY - right.endY;
    })
    .forEach((segment) => appendCenterlinePoints(merged, segment.points));
  return normalizeCenterlinePoints(merged);
}

function mergePhaseRouteSegmentsByRange(segments: PhaseRouteSegment[]) {
  const byRangeId = new Map<string, PhaseRouteSegment[]>();
  segments.forEach((segment) => {
    const existing = byRangeId.get(segment.rangeId) ?? [];
    existing.push(segment);
    byRangeId.set(segment.rangeId, existing);
  });

  return [...byRangeId.entries()]
    .map(([rangeId, rangeSegments]) => {
      const points = mergePhaseRouteSegments(rangeSegments);
      return {
        rangeId,
        startY: points[0]?.y ?? 0,
        endY: points[points.length - 1]?.y ?? 0,
        points
      };
    })
    .filter((segment) => segment.points.length >= 2)
    .sort((left, right) => left.startY - right.startY);
}

function buildStrokeFadeExtension(args: {
  points: RibbonCenterlinePoint[];
  lengthPx: number;
}) {
  const points = normalizeCenterlinePoints(args.points);
  if (points.length < 2) return null;
  const start = points[0]!;
  const next = points[1]!;
  const dx = next.x - start.x;
  const dy = next.y - start.y;
  const length = Math.hypot(dx, dy) || 1;
  const tx = dx / length;
  const ty = dy / length;
  const tip = {
    x: start.x - (tx * args.lengthPx),
    y: start.y - (ty * args.lengthPx)
  };

  return {
    d: `M ${tip.x} ${tip.y} L ${start.x} ${start.y}`,
    gradient: {
      x1: tip.x,
      y1: tip.y,
      x2: start.x,
      y2: start.y,
      startOpacity: 0,
      endOpacity: 0.42
    }
  };
}

function uniqueAnchors(anchors: StoryRibbonDateAnchor[]) {
  const sorted = [...anchors].sort((left, right) => {
    const byDate = compareDateDesc(left.dateKey, right.dateKey);
    if (byDate !== 0) return byDate;
    return left.y - right.y;
  });

  const deduped: StoryRibbonDateAnchor[] = [];
  for (const anchor of sorted) {
    const prev = deduped[deduped.length - 1];
    if (prev?.dateKey === anchor.dateKey) continue;
    deduped.push(anchor);
  }
  return deduped;
}

function locateDateY(dateKey: string, anchors: StoryRibbonDateAnchor[]) {
  const clamped = anchors.length
    ? clampDate(dateKey, anchors[anchors.length - 1]!.dateKey, anchors[0]!.dateKey)
    : dateKey;
  if (!anchors.length) return 0;
  if (clamped >= anchors[0]!.dateKey) return anchors[0]!.y;
  if (clamped <= anchors[anchors.length - 1]!.dateKey) return anchors[anchors.length - 1]!.y;

  for (let index = 0; index < anchors.length - 1; index += 1) {
    const newer = anchors[index]!;
    const older = anchors[index + 1]!;
    if (clamped > newer.dateKey || clamped < older.dateKey) continue;
    const newerMs = parseDateKeyToUTC(newer.dateKey).getTime();
    const olderMs = parseDateKeyToUTC(older.dateKey).getTime();
    const targetMs = parseDateKeyToUTC(clamped).getTime();
    const span = Math.max(1, newerMs - olderMs);
    const t = clampNumber((newerMs - targetMs) / span, 0, 1);
    return newer.y + ((older.y - newer.y) * t);
  }

  return anchors[anchors.length - 1]!.y;
}

function clampDate(dateKey: string, min: string, max: string) {
  if (dateKey < min) return min;
  if (dateKey > max) return max;
  return dateKey;
}

function pipePoint(args: { y: number; offset: number; centerX: number }) {
  return {
    x: args.centerX + args.offset,
    y: args.y,
    offset: args.offset
  } satisfies RibbonCenterlinePoint;
}

function pointInwardFromPhaseStart(points: RibbonCenterlinePoint[], runPx: number) {
  const startPoint = points[points.length - 1]!;
  let cursor = startPoint;
  let remaining = Math.max(0, runPx);

  for (let index = points.length - 2; index >= 0; index -= 1) {
    const next = points[index]!;
    const dx = next.x - cursor.x;
    const dy = next.y - cursor.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= 0.01) {
      cursor = next;
      continue;
    }
    if (remaining <= distance) {
      const t = remaining / distance;
      return {
        x: cursor.x + (dx * t),
        y: cursor.y + (dy * t)
      };
    }
    remaining -= distance;
    cursor = next;
  }

  return {
    x: cursor.x,
    y: cursor.y
  };
}

function phaseStartSideSignal(points: RibbonCenterlinePoint[], centerX: number) {
  const sampleRuns = [0, 0.8, 1.6, 2.4, 3.2].map((multiplier) => BAND_THICKNESS_PX * multiplier);
  return sampleRuns.reduce((bestSignal, runPx) => {
    const point = runPx <= 0
      ? points[points.length - 1]!
      : pointInwardFromPhaseStart(points, runPx);
    const signal = point.x - centerX;
    return Math.abs(signal) > Math.abs(bestSignal) ? signal : bestSignal;
  }, 0);
}

function phaseStartConnectorAnchor(args: {
  points: RibbonCenterlinePoint[];
  centerX: number;
  phaseIndex: number;
}) {
  const startPoint = args.points[args.points.length - 1]!;
  const targetPoint = pointInwardFromPhaseStart(args.points, BAND_THICKNESS_PX * 1.1);
  const offsetThreshold = BAND_THICKNESS_PX * 0.16;
  const sampledSideSignal = phaseStartSideSignal(args.points, args.centerX);
  const sideSignal = Math.abs(sampledSideSignal) > offsetThreshold
    ? sampledSideSignal
    : startPoint.x - args.centerX;
  const connectorSide: 'left' | 'right' = sideSignal < -0.5
    ? 'left'
    : sideSignal > 0.5
      ? 'right'
      : (args.phaseIndex % 2 === 0 ? 'left' : 'right');
  return {
    x: startPoint.x,
    y: startPoint.y,
    connectorSide,
    connectorTargetX: targetPoint.x,
    connectorTargetY: targetPoint.y
  };
}

function samplePipeSpanPoints(args: {
  startY: number;
  endY: number;
  offset: number;
  centerX: number;
}) {
  return [
    pipePoint({ y: args.startY, offset: args.offset, centerX: args.centerX }),
    pipePoint({ y: args.endY, offset: args.offset, centerX: args.centerX })
  ];
}

function samplePipeTransitionPoints(args: {
  startY: number;
  endY: number;
  startOffset: number;
  endOffset: number;
  centerX: number;
}) {
  return [
    pipePoint({ y: args.startY, offset: args.startOffset, centerX: args.centerX }),
    pipePoint({ y: args.endY, offset: args.endOffset, centerX: args.centerX })
  ];
}

export function buildStoryRibbonModel(params: {
  birthDate: string;
  todayDate: string;
  phases: StoryPhase[];
  anchors: StoryRibbonDateAnchor[];
  visibleDateRanges: StoryRibbonVisibleDateRange[];
  centerX: number;
}) {
  const { birthDate, todayDate, phases, centerX } = params;
  const anchors = uniqueAnchors(params.anchors);
  if (!anchors.length) {
    return {
      bandThickness: BAND_THICKNESS_PX,
      routeStartY: 0,
      routeEndY: 0,
      fillPaths: [],
      hitPaths: [],
      phaseStartAnchors: [],
      phaseDisplayColorKeyById: {}
    } satisfies StoryRibbonModel;
  }

  const routeStartY = anchors[0]!.y;
  const routeEndY = anchors[anchors.length - 1]!.y;
  const rangeMin = birthDate;
  const rangeMax = todayDate;
  const visibleRanges = [...params.visibleDateRanges]
    .filter((range) => range.startDate <= range.endDate)
    .sort((left, right) => compareDateDesc(left.endDate, right.endDate));

  const phaseIntervals = phases.map((phase) => ({
    phase,
    startDate: clampDate(phase.startDate, rangeMin, rangeMax),
    endExclusive: phase.endDate
      ? clampDate(utcDateToDateKey(addDaysUTC(parseDateKeyToUTC(phase.endDate), 1)), rangeMin, utcDateToDateKey(addDaysUTC(parseDateKeyToUTC(rangeMax), 1)))
      : utcDateToDateKey(addDaysUTC(parseDateKeyToUTC(rangeMax), 1))
  }));

  const isDateVisible = (dateKey: string) => visibleRanges.some((range) => dateKey >= range.startDate && dateKey <= range.endDate);
  const slices: RibbonSlice[] = [];

  visibleRanges.forEach((range) => {
    const boundaryKeys = new Set<string>();
    boundaryKeys.add(range.endDate);
    boundaryKeys.add(range.startDate);
    phaseIntervals.forEach(({ startDate, endExclusive }) => {
      if (startDate >= range.startDate && startDate <= range.endDate) {
        boundaryKeys.add(startDate);
      }
      if (endExclusive >= range.startDate && endExclusive <= range.endDate) {
        boundaryKeys.add(endExclusive);
      }
    });

    const orderedDatesDesc = [...boundaryKeys].sort(compareDateDesc);
    const rawBoundaryYs = orderedDatesDesc.map((dateKey) => {
      if (dateKey === range.endDate) return range.topY;
      if (dateKey === range.startDate) return range.bottomY;
      return locateDateY(dateKey, anchors);
    });
    const boundaryYByDate = new Map(orderedDatesDesc.map((dateKey, index) => [dateKey, rawBoundaryYs[index] ?? routeStartY]));
    const rangeSlices: RibbonSlice[] = [];

    for (let index = 0; index < orderedDatesDesc.length - 1; index += 1) {
      const newerDate = orderedDatesDesc[index]!;
      const olderDate = orderedDatesDesc[index + 1]!;
      if (newerDate <= olderDate) continue;

      const newerMs = parseDateKeyToUTC(newerDate).getTime();
      const olderMs = parseDateKeyToUTC(olderDate).getTime();
      const midMs = Math.floor((newerMs + olderMs) / 2);
      const midDate = utcDateToDateKey(new Date(midMs));
      const activePhases = phaseIntervals
        .filter(({ startDate, endExclusive }) => startDate <= midDate && endExclusive > midDate)
        .map(({ phase }) => phase)
        .sort(phaseSort)
        .slice(0, MAX_PHASE_PIPES);

      const startY = boundaryYByDate.get(newerDate) ?? locateDateY(newerDate, anchors);
      const endY = boundaryYByDate.get(olderDate) ?? locateDateY(olderDate, anchors);
      rangeSlices.push({
        id: `slice-${range.id}-${index}`,
        rangeId: range.id,
        startDate: newerDate,
        endDateExclusive: utcDateToDateKey(addDaysUTC(parseDateKeyToUTC(olderDate), 1)),
        startY,
        endY,
        activePhases,
        orderIds: []
      });
    }

    let previousOrder: string[] = [];
    for (let index = 0; index < rangeSlices.length; index += 1) {
      const slice = rangeSlices[index]!;
      slice.orderIds = slice.activePhases.length > 0
        ? resolveStablePhaseOrder(previousOrder, slice.activePhases)
        : [];
      if (slice.orderIds.length > 0) previousOrder = slice.orderIds;
    }
    if (rangeSlices.length) {
      slices.push(...rangeSlices);
    }
  });

  const phaseDisplayColorKeyById = resolvePhaseDisplayColorKeys({
    phases,
    slices,
    boundaries: slices.slice(0, -1).map((slice, index) => ({
      leftOrder: slice.orderIds,
      rightOrder: slices[index + 1]?.rangeId === slice.rangeId ? (slices[index + 1]?.orderIds ?? []) : []
    })).filter((boundary) => boundary.leftOrder.length > 0 || boundary.rightOrder.length > 0)
  });

  const segmentsByPhase = new Map<string, PhaseRouteSegment[]>();
  const overlayPipeSegments: RenderedPipeSegment[] = [];
  const phaseIndexById = new Map(phases.map((phase, index) => [phase.id, index]));

  for (let sliceIndex = 0; sliceIndex < slices.length; sliceIndex += 1) {
    const slice = slices[sliceIndex]!;
    if (!slice.orderIds.length) continue;

    const previousSlice = slices[sliceIndex - 1]?.rangeId === slice.rangeId ? slices[sliceIndex - 1] : undefined;
    const nextSlice = slices[sliceIndex + 1]?.rangeId === slice.rangeId ? slices[sliceIndex + 1] : undefined;

    slice.orderIds.forEach((phaseId) => {
      const baseOffset = laneOffset(slice.orderIds, phaseId);
      if (baseOffset == null) return;

      const cutsAtTop = Boolean(previousSlice && shouldCutStableAtBoundary({
        newerSlice: previousSlice,
        olderSlice: slice,
        phaseId
      }));
      const cutsAtBottom = Boolean(nextSlice && shouldCutStableAtBoundary({
        newerSlice: slice,
        olderSlice: nextSlice,
        phaseId
      }));

      const previousOffset = previousSlice?.orderIds.includes(phaseId)
        ? laneOffset(previousSlice.orderIds, phaseId)
        : null;
      const nextOffset = nextSlice?.orderIds.includes(phaseId)
        ? laneOffset(nextSlice.orderIds, phaseId)
        : null;
      const entersAtTop = previousSlice && !previousSlice.orderIds.includes(phaseId);
      const exitsAtBottom = nextSlice && !nextSlice.orderIds.includes(phaseId);
      const movesAtTop = previousOffset != null && Math.abs(previousOffset - baseOffset) > 0.01;
      const movesAtBottom = nextOffset != null && Math.abs(nextOffset - baseOffset) > 0.01;
      const disjointActiveTop = Boolean(
        previousSlice
        && previousSlice.orderIds.length > 0
        && !previousSlice.orderIds.some((id) => slice.orderIds.includes(id))
      );
      const disjointActiveBottom = Boolean(
        nextSlice
        && nextSlice.orderIds.length > 0
        && !slice.orderIds.some((id) => nextSlice.orderIds.includes(id))
      );

      let topTrim = previousSlice && (entersAtTop || movesAtTop)
        ? Math.max(0, boundaryTransitionHalfPx(previousSlice, slice) - OVERLAY_SEAM_OVERLAP_PX)
        : 0;
      let bottomTrim = nextSlice && (exitsAtBottom || movesAtBottom)
        ? Math.max(0, boundaryTransitionHalfPx(slice, nextSlice) - OVERLAY_SEAM_OVERLAP_PX)
        : 0;
      let overlayTopTrim = previousSlice && cutsAtTop
        ? Math.max(0, boundaryTransitionHalfPx(previousSlice, slice) - OVERLAY_SEAM_OVERLAP_PX)
        : topTrim;
      let overlayBottomTrim = nextSlice && cutsAtBottom
        ? Math.max(0, boundaryTransitionHalfPx(slice, nextSlice) - OVERLAY_SEAM_OVERLAP_PX)
        : bottomTrim;

      const defaultTopReserve = reserveDefaultCapBoundaryPx(previousSlice);
      const defaultBottomReserve = reserveDefaultCapBoundaryPx(nextSlice);
      if (defaultTopReserve > 0) {
        topTrim = Math.max(topTrim, defaultTopReserve);
        overlayTopTrim = Math.max(overlayTopTrim, defaultTopReserve);
      }
      if (defaultBottomReserve > 0) {
        bottomTrim = Math.max(bottomTrim, defaultBottomReserve);
        overlayBottomTrim = Math.max(overlayBottomTrim, defaultBottomReserve);
      }
      if (disjointActiveTop) {
        topTrim = Math.max(topTrim, MIN_DEFAULT_VISUAL_GAP_PX / 2);
        overlayTopTrim = Math.max(overlayTopTrim, MIN_DEFAULT_VISUAL_GAP_PX / 2);
      }
      if (disjointActiveBottom) {
        bottomTrim = Math.max(bottomTrim, MIN_DEFAULT_VISUAL_GAP_PX / 2);
        overlayBottomTrim = Math.max(overlayBottomTrim, MIN_DEFAULT_VISUAL_GAP_PX / 2);
      }

      const sliceHeight = Math.max(0, slice.endY - slice.startY);
      const maxTrim = Math.max(0, sliceHeight - Math.min(MIN_STABLE_BODY_PX, sliceHeight * 0.72));
      const totalTrim = topTrim + bottomTrim;
      if (totalTrim > maxTrim && totalTrim > 0.01) {
        const trimScale = maxTrim / totalTrim;
        topTrim *= trimScale;
        bottomTrim *= trimScale;
      }
      const overlayTotalTrim = overlayTopTrim + overlayBottomTrim;
      if (overlayTotalTrim > maxTrim && overlayTotalTrim > 0.01) {
        const trimScale = maxTrim / overlayTotalTrim;
        overlayTopTrim *= trimScale;
        overlayBottomTrim *= trimScale;
      }

      const startY = slice.startY + topTrim;
      const endY = slice.endY - bottomTrim;
      if (endY - startY <= 0.01) return;

      const points = samplePipeSpanPoints({
        startY,
        endY,
        offset: baseOffset,
        centerX
      });
      const laneIdx = laneIndex(slice.orderIds, phaseId) ?? 0;
      const phaseIdx = phaseIndexById.get(phaseId) ?? 0;
      // At a topology-changing boundary the transition stroke owns the junction pill.
      // Keep the stable overlay rounded, but move its endpoint inward by one cap radius
      // so the cap's outer edge lands on the transition join instead of protruding past it.
      const overlayCapInsetPx = BAND_THICKNESS_PX / 2;
      const overlayStartY = slice.startY + overlayTopTrim + (cutsAtTop ? overlayCapInsetPx : 0);
      const overlayEndY = slice.endY - overlayBottomTrim - (cutsAtBottom ? overlayCapInsetPx : 0);
      appendPhaseRouteSegment(segmentsByPhase, phaseId, slice.rangeId, points);
      if (overlayEndY - overlayStartY > 0.01) {
        const overlayPoints = samplePipeSpanPoints({
          startY: overlayStartY,
          endY: overlayEndY,
          offset: baseOffset,
          centerX
        });
        overlayPipeSegments.push({
          id: `pipe-stable-${slice.id}-${phaseId}`,
          phaseId,
          points: overlayPoints,
          zIndex: stableSegmentZIndex({ laneIndex: laneIdx, phaseIndex: phaseIdx }),
          kind: 'stable',
          role: 'stable'
        });
      }
    });
  }

  for (let sliceIndex = 0; sliceIndex < slices.length - 1; sliceIndex += 1) {
    const newerSlice = slices[sliceIndex]!;
    const olderSlice = slices[sliceIndex + 1]!;
    if (newerSlice.rangeId !== olderSlice.rangeId) continue;
    if (!newerSlice.orderIds.length || !olderSlice.orderIds.length) continue;

    const transitionBounds = boundaryTransitionBounds(newerSlice, olderSlice);
    if (!transitionBounds) continue;
    const { startY, endY } = transitionBounds;

    const sharedPhaseIds = newerSlice.orderIds.filter((phaseId) => olderSlice.orderIds.includes(phaseId));
    const newerOnlyPhaseIds = newerSlice.orderIds.filter((phaseId) => !olderSlice.orderIds.includes(phaseId));
    const olderOnlyPhaseIds = olderSlice.orderIds.filter((phaseId) => !newerSlice.orderIds.includes(phaseId));

    sharedPhaseIds.forEach((phaseId) => {
      const startOffset = laneOffset(newerSlice.orderIds, phaseId);
      const endOffset = laneOffset(olderSlice.orderIds, phaseId);
      if (startOffset == null || endOffset == null) return;

      const laneIdx = Math.max(
        laneIndex(newerSlice.orderIds, phaseId) ?? 0,
        laneIndex(olderSlice.orderIds, phaseId) ?? 0
      );
      const phaseIdx = phaseIndexById.get(phaseId) ?? 0;

      const moved = Math.abs(startOffset - endOffset) > 0.01;
      const points = moved ? samplePipeTransitionPoints({
        startY,
        endY,
        startOffset,
        endOffset,
        centerX
      }) : samplePipeSpanPoints({
        startY,
        endY,
        offset: startOffset,
        centerX
      });
      if (points.length < 2) return;
      appendPhaseRouteSegment(segmentsByPhase, phaseId, newerSlice.rangeId, points);
      overlayPipeSegments.push({
        id: `pipe-transition-through-${sliceIndex}-${phaseId}`,
        phaseId,
        points,
        zIndex: transitionSegmentZIndex({ role: 'through', laneIndex: laneIdx, phaseIndex: phaseIdx }),
        kind: 'transition',
        role: 'through',
        underpaintPx: moved ? THROUGH_SEGMENT_UNDERPAINT_PX : undefined
      });
    });

    olderOnlyPhaseIds.forEach((phaseId) => {
      const endOffset = laneOffset(olderSlice.orderIds, phaseId);
      if (endOffset == null) return;
      const anchorPhaseId = sharedPhaseIds[sharedPhaseIds.length - 1];
      const startOffset = anchorPhaseId ? laneOffset(newerSlice.orderIds, anchorPhaseId) : 0;
      if (startOffset == null || Math.abs(startOffset - endOffset) <= 0.01) return;

      const points = samplePipeTransitionPoints({
        startY,
        endY,
        startOffset,
        endOffset,
        centerX
      });
      appendPhaseRouteSegment(segmentsByPhase, phaseId, olderSlice.rangeId, points);
      const laneIdx = laneIndex(olderSlice.orderIds, phaseId) ?? 0;
      const phaseIdx = phaseIndexById.get(phaseId) ?? 0;
      overlayPipeSegments.push({
        id: `pipe-transition-start-${sliceIndex}-${phaseId}`,
        phaseId,
        points,
        zIndex: transitionSegmentZIndex({ role: 'start', laneIndex: laneIdx, phaseIndex: phaseIdx }),
        kind: 'transition',
        role: 'start'
      });
    });

    newerOnlyPhaseIds.forEach((phaseId) => {
      const startOffset = laneOffset(newerSlice.orderIds, phaseId);
      if (startOffset == null) return;
      const anchorPhaseId = sharedPhaseIds[sharedPhaseIds.length - 1];
      const endOffset = anchorPhaseId ? laneOffset(olderSlice.orderIds, anchorPhaseId) : 0;
      if (endOffset == null || Math.abs(startOffset - endOffset) <= 0.01) return;

      const points = samplePipeTransitionPoints({
        startY,
        endY,
        startOffset,
        endOffset,
        centerX
      });
      appendPhaseRouteSegment(segmentsByPhase, phaseId, newerSlice.rangeId, points);
      const laneIdx = laneIndex(newerSlice.orderIds, phaseId) ?? 0;
      const phaseIdx = phaseIndexById.get(phaseId) ?? 0;
      overlayPipeSegments.push({
        id: `pipe-transition-end-${sliceIndex}-${phaseId}`,
        phaseId,
        points,
        zIndex: transitionSegmentZIndex({ role: 'end', laneIndex: laneIdx, phaseIndex: phaseIdx }),
        kind: 'transition',
        role: 'end'
      });
    });
  }

  const fillPaths: StoryRibbonFillPath[] = [];
  const hitPaths: StoryRibbonHitPath[] = [];
  const phaseStartAnchors: StoryRibbonPhaseStartAnchor[] = [];

  slices.forEach((slice) => {
    if (slice.orderIds.length) return;

    const points = samplePipeSpanPoints({
      startY: slice.startY,
      endY: slice.endY,
      offset: 0,
      centerX
    });
    const d = buildTrackPath(points);
    if (!d) return;
    fillPaths.push({
      id: `pipe-default-time-${slice.id}`,
      defaultTimeSpan: { x: centerX, startY: slice.startY, endY: slice.endY },
      phaseId: DEFAULT_TIME_PHASE_ID,
      d,
      zIndex: 50,
      render: 'stroke',
      strokeWidth: BAND_THICKNESS_PX,
      linecap: 'butt',
      linejoin: 'round',
      fillOpacity: 1
    });
  });

  for (let sliceIndex = 0; sliceIndex < slices.length - 1; sliceIndex += 1) {
    const newerSlice = slices[sliceIndex]!;
    const olderSlice = slices[sliceIndex + 1]!;
    if (newerSlice.rangeId !== olderSlice.rangeId) continue;
    if (newerSlice.orderIds.length === olderSlice.orderIds.length) continue;
    if (newerSlice.orderIds.length > 0 && olderSlice.orderIds.length > 0) continue;

    const transitionBounds = boundaryTransitionBounds(newerSlice, olderSlice);
    if (!transitionBounds) continue;
    const { startY, endY } = transitionBounds;

    const points = samplePipeSpanPoints({
      startY,
      endY,
      offset: 0,
      centerX
    });
    const d = buildTrackPath(points);
    if (!d) continue;
    fillPaths.push({
      id: `pipe-default-time-transition-${sliceIndex}`,
      defaultTimeSpan: { x: centerX, startY, endY },
      phaseId: DEFAULT_TIME_PHASE_ID,
      d,
      zIndex: 49.5,
      render: 'stroke',
      strokeWidth: BAND_THICKNESS_PX,
      linecap: 'butt',
      linejoin: 'round',
      fillOpacity: 1
    });
  }

  phases.forEach((phase) => {
    const phaseId = phase.id;
    const mergedSegments = mergePhaseRouteSegmentsByRange(segmentsByPhase.get(phaseId) ?? []);
    if (!mergedSegments.length) return;
    const zIndex = 1_000 + ((phaseIndexById.get(phaseId) ?? 0) * 10);

    mergedSegments.forEach((segment) => {
      const d = buildTrackPath(segment.points);
      if (!d) return;

      hitPaths.push({
        id: `pipe-${phaseId}-hit-${segment.rangeId}`,
        phaseId,
        d,
        strokeWidth: BAND_THICKNESS_PX + 10
      });
    });

    const newestVisibleSegment = mergedSegments[0]!;
    const extendsToPresent = !phase.endDate || phase.endDate >= todayDate;
    const fade = extendsToPresent
      ? buildStrokeFadeExtension({
        points: newestVisibleSegment.points,
        lengthPx: PRESENT_FADE_EXTENSION_PX
      })
      : null;
    if (fade) {
      fillPaths.push({
        id: `pipe-${phaseId}-present-fade`,
        phaseId,
        d: fade.d,
        zIndex: zIndex - 0.1,
        render: 'stroke',
        strokeWidth: BAND_THICKNESS_PX,
        linecap: 'butt',
        linejoin: 'round',
        gradient: {
          id: `story-ribbon-present-fade-${phaseId}`,
          ...fade.gradient
        }
      });
    }

    if (isDateVisible(phase.startDate)) {
      const oldestVisibleSegment = mergedSegments[mergedSegments.length - 1]!;
      const anchor = phaseStartConnectorAnchor({
        points: oldestVisibleSegment.points,
        centerX,
        phaseIndex: phaseIndexById.get(phaseId) ?? 0
      });
      phaseStartAnchors.push({
        phaseId,
        ...anchor
      });
    }
  });

  overlayPipeSegments.forEach((segment) => {
    const points = normalizeCenterlinePoints(segment.points);
    if (points.length < 2) return;
    const d = buildTrackPath(points);
    if (!d) return;
    if (segment.underpaintPx != null && segment.underpaintPx > 0.01) {
      fillPaths.push({
        id: `${segment.id}-underpaint`,
        phaseId: segment.phaseId,
        d,
        zIndex: segment.zIndex - 0.05,
        render: 'stroke',
        strokeWidth: BAND_THICKNESS_PX + segment.underpaintPx,
        linecap: 'round',
        linejoin: 'round'
      });
    }
    fillPaths.push({
      id: segment.id,
      phaseId: segment.phaseId,
      d,
      zIndex: segment.zIndex,
      render: 'stroke',
      strokeWidth: BAND_THICKNESS_PX,
      linecap: 'round',
      linejoin: 'round'
    });
  });

  const model = {
    bandThickness: BAND_THICKNESS_PX,
    routeStartY,
    routeEndY,
    fillPaths: [...fillPaths].sort((left, right) => left.zIndex - right.zIndex),
    hitPaths,
    phaseStartAnchors,
    phaseDisplayColorKeyById: {
      ...phaseDisplayColorKeyById,
      [DEFAULT_TIME_PHASE_ID]: 'default-time'
    }
  } satisfies StoryRibbonModel;

  return model;
}
