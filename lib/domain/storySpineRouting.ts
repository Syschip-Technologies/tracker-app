import type { StoryPhase } from './story';
import { STORY_PHASE_MAX_SIMULTANEOUS } from './storyPhaseRules';
import { addDaysUTC, parseDateKeyToUTC, utcDateToDateKey } from './storyLayout';

export type StoryRibbonDateAnchor = {
  id: string;
  dateKey: string;
  y: number;
};

export type StoryRibbonCollapseZone = {
  id: string;
  startY: number;
  centerY: number;
  endY: number;
};

export type StoryRibbonVisibleDateRange = {
  id: string;
  startDate: string;
  endDate: string;
  topY: number;
  bottomY: number;
  clipTopY?: number;
  clipBottomY?: number;
  collapsedNewerNeighbor?: boolean;
  collapsedOlderNeighbor?: boolean;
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

type SliceBoundary = {
  index: number;
  y: number;
  startY: number;
  endY: number;
  leftOrder: string[];
  rightOrder: string[];
};

type BoundaryPhaseTransition = {
  phaseId: string;
  kind: 'continuation' | 'start' | 'end';
  leftPresent: boolean;
  rightPresent: boolean;
  leftCenter: number;
  rightCenter: number;
};

type BoundaryTransition = {
  sliceIndex: number;
  boundaryY: number;
  startY: number;
  endY: number;
  spanPx: number;
  leftOrder: string[];
  rightOrder: string[];
  transitions: BoundaryPhaseTransition[];
};

type GlobalCluster = {
  id: string;
  startY: number;
  endY: number;
  renderStartY: number;
  renderEndY: number;
  startSliceIndex: number;
  endSliceIndex: number;
  order: string[];
  boundaries: BoundaryTransition[];
};

type PhaseClusterSpan = {
  clusterId: string;
  renderStartY: number;
  renderEndY: number;
  startSliceIndex: number;
  endSliceIndex: number;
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
  buttStart?: boolean;
  buttEnd?: boolean;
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

type CenterPoint = {
  x: number;
  y: number;
  nx: number;
  ny: number;
  tx: number;
  ty: number;
  offset: number;
};

type EndCapMode = 'none' | 'full';

const MAX_PHASE_PIPES = STORY_PHASE_MAX_SIMULTANEOUS;
const DEFAULT_TIME_PHASE_ID = '__story-default-time__';
export const STORY_RIBBON_BAND_THICKNESS_PX = 12;
const BAND_THICKNESS_PX = STORY_RIBBON_BAND_THICKNESS_PX;
// Independent SVG strokes that touch exactly edge-to-edge can reveal a subpixel
// background seam. Use a tiny geometric overlap while keeping the visual lane
// width constant.
const TRACK_EDGE_OVERLAP_PX = 0.35;
const TRACK_GAP_PX = -TRACK_EDGE_OVERLAP_PX;
const TRACK_PITCH_PX = BAND_THICKNESS_PX + TRACK_GAP_PX;
const BLOCK_HEIGHT_PX = 5;
const BLOCK_GAP_PX = 1.5;
const BLOCK_ROW_PITCH_PX = BLOCK_HEIGHT_PX + BLOCK_GAP_PX;
const BLOCK_RADIUS_PX = 1.25;
const SAMPLE_STEP_PX = 7;
const CLUSTER_SAMPLE_STEP_PX = 3;
const CLUSTER_MERGE_THRESHOLD_PX = BAND_THICKNESS_PX * 4;
const TRANSITION_MIN_RENDER_PX = 18;
const TRANSITION_COMPACT_MIN_PX = 4;
const STABLE_CLUSTER_OVERLAP_PX = BAND_THICKNESS_PX * 1.1;
const PATH_JOIN_OVERLAP_PX = 0.9;
const STABLE_SEAM_COVER_PX = Math.max(1.25, BAND_THICKNESS_PX * 0.12);
const PRESENT_FADE_EXTENSION_PX = BAND_THICKNESS_PX * 1.7;
const LANE_TRANSITION_HALF_PX = Math.max(2.5, BAND_THICKNESS_PX * 0.24);
const MIN_DEFAULT_VISUAL_GAP_PX = Math.max(2, BAND_THICKNESS_PX * 0.16);
const MIN_PHASE_BOUNDARY_GAP_PX = BAND_THICKNESS_PX * 1.25;
const MIN_STABLE_SEAM_RUN_PX = BAND_THICKNESS_PX * 1.25;
const MIN_STABLE_BODY_PX = BAND_THICKNESS_PX * 1.2;
const SHARED_END_MULTI_PHASE_CAP_RUN_PX = BAND_THICKNESS_PX * 1.35;
const TRACK_TRANSITION_HALF_PX = BAND_THICKNESS_PX * 0.35;
// Small vertical overlap between stable and transition overlay strokes to avoid AA seams at the
// boundary where we switch between slice-local overlays.
const OVERLAY_SEAM_OVERLAP_PX = Math.max(1.1, BAND_THICKNESS_PX * 0.16);
const THROUGH_SEGMENT_UNDERPAINT_PX = 0;
const BOUNDARY_CLUSTER_THRESHOLD_PX = BAND_THICKNESS_PX * 12;
const BOUNDARY_CLUSTER_GAP_PX = BAND_THICKNESS_PX * 0.35;
const PHASE_DISPLAY_TONE_ORDER = [500, 300, 700, 200, 800] as const;
const clampNumber = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const compareDateAsc = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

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

function getPhaseCenter(
  phaseId: string,
  unionOrder: string[],
  actualOrder: string[],
  boundaryAnchor = 0
) {
  if (actualOrder.length === 0) return boundaryAnchor;

  const actualCenters = getLaneCenters(actualOrder);
  const directIndex = actualOrder.indexOf(phaseId);
  if (directIndex !== -1) return actualCenters[directIndex] ?? boundaryAnchor;

  if (actualOrder.length === 1) return boundaryAnchor;

  const unionIndex = unionOrder.indexOf(phaseId);
  if (unionIndex === -1) return boundaryAnchor;

  let beforeCenter: number | null = null;
  let afterCenter: number | null = null;

  for (let index = unionIndex - 1; index >= 0; index -= 1) {
    const neighborId = unionOrder[index]!;
    const actualIndex = actualOrder.indexOf(neighborId);
    if (actualIndex === -1) continue;
    beforeCenter = actualCenters[actualIndex] ?? boundaryAnchor;
    break;
  }

  for (let index = unionIndex + 1; index < unionOrder.length; index += 1) {
    const neighborId = unionOrder[index]!;
    const actualIndex = actualOrder.indexOf(neighborId);
    if (actualIndex === -1) continue;
    afterCenter = actualCenters[actualIndex] ?? boundaryAnchor;
    break;
  }

  if (beforeCenter != null && afterCenter != null) return (beforeCenter + afterCenter) / 2;
  if (beforeCenter != null) return beforeCenter + TRACK_PITCH_PX;
  if (afterCenter != null) return afterCenter - TRACK_PITCH_PX;
  return boundaryAnchor;
}

function transitionPhaseOrder(leftIds: string[], rightIds: string[]) {
  const ordered = [...leftIds];
  rightIds.forEach((id) => {
    if (!ordered.includes(id)) ordered.push(id);
  });
  return ordered;
}

function isSinglePhaseToDefaultTransition(args: {
  kind: 'continuation' | 'start' | 'end';
  leftActual: string[];
  rightActual: string[];
  phaseId: string;
}) {
  if (args.kind === 'end') {
    return args.leftActual.length === 1
      && args.leftActual[0] === args.phaseId
      && args.rightActual.length === 0;
  }
  if (args.kind === 'start') {
    return args.rightActual.length === 1
      && args.rightActual[0] === args.phaseId
      && args.leftActual.length === 0;
  }
  return false;
}

function isExactSameStartMultiPhaseBoundary(args: {
  slice: RibbonSlice;
  activeOrder: string[];
  inactiveOrder: string[];
}) {
  const { slice, activeOrder, inactiveOrder } = args;
  if (inactiveOrder.length !== 0) return false;
  if (activeOrder.length <= 1) return false;
  const startDates = new Set(slice.activePhases.map((phase) => phase.startDate));
  return startDates.size === 1;
}

function isExactSameEndMultiPhaseBoundary(args: {
  slice: RibbonSlice;
  activeOrder: string[];
  inactiveOrder: string[];
}) {
  const { slice, activeOrder, inactiveOrder } = args;
  if (inactiveOrder.length !== 0) return false;
  if (activeOrder.length <= 1) return false;
  const endDates = slice.activePhases.map((phase) => phase.endDate).filter((value): value is string => Boolean(value));
  if (endDates.length !== slice.activePhases.length) return false;
  return new Set(endDates).size === 1;
}

function sharedEndMultiPhaseCapFloorY(slice: RibbonSlice) {
  if (slice.orderIds.length <= 1) return null;
  const endDates = slice.activePhases.map((phase) => phase.endDate).filter((value): value is string => Boolean(value));
  if (endDates.length !== slice.activePhases.length) return null;
  if (new Set(endDates).size !== 1) return null;
  const sliceHeight = Math.max(0, slice.endY - slice.startY);
  const preservePx = Math.min(SHARED_END_MULTI_PHASE_CAP_RUN_PX, sliceHeight * 0.45);
  if (preservePx <= 0.01) return null;
  return slice.startY + preservePx;
}

function transitionTrimSpanPx(args: { localLenPx: number; dxPx: number; compact: boolean }) {
  const local = Math.max(0, args.localLenPx);
  if (local <= 0.01) return 0;
  const maxByLocal = Math.max(0, local * 0.48);
  if (args.compact) {
    const base = Math.max(1.3, (local * 0.26) + (Math.abs(args.dxPx) * 0.12));
    return clampNumber(base, 1.1, Math.min(4.4, maxByLocal));
  }
  const dx = Math.abs(args.dxPx);
  const base = Math.max(1.45, (dx * 0.42) + (local * 0.1) + 0.55);
  return clampNumber(base, 1.25, Math.min(9.2, maxByLocal));
}

function sliceRangeHasActivePhases(slices: RibbonSlice[] | undefined, startIndex: number, endIndex: number) {
  if (!Array.isArray(slices) || startIndex > endIndex) return false;
  const lastIndex = slices.length - 1;
  for (let index = Math.max(0, startIndex); index <= Math.min(endIndex, lastIndex); index += 1) {
    const slice = slices[index];
    if (slice && Array.isArray(slice.orderIds) && slice.orderIds.length > 0) return true;
  }
  return false;
}

function redistributeBoundaryCenters(boundaries: BoundaryTransition[], routeStartY: number, routeEndY: number, slices: RibbonSlice[]) {
  if (!boundaries.length) return [];

  const centers = boundaries.map((boundary) => boundary.boundaryY);
  const minBounds = boundaries.map((boundary, index) => {
    const leadingBody = index === 0 && sliceRangeHasActivePhases(slices, 0, boundary.sliceIndex) ? MIN_STABLE_BODY_PX : 0;
    return routeStartY + boundary.spanPx + leadingBody;
  });
  const maxBounds = boundaries.map((boundary, index) => {
    const trailingBody = index === boundaries.length - 1 && sliceRangeHasActivePhases(slices, boundary.sliceIndex + 1, slices.length - 1)
      ? MIN_STABLE_BODY_PX
      : 0;
    return routeEndY - boundary.spanPx - trailingBody;
  });
  maxBounds.forEach((value, index) => {
    if (value < minBounds[index]!) {
      maxBounds[index] = minBounds[index]!;
    }
  });
  if (boundaries.length === 1) {
    centers[0] = clampNumber(centers[0]!, minBounds[0]!, maxBounds[0]!);
    return centers;
  }
  const minCenterGaps = boundaries.slice(1).map((boundary, index) => {
    const previous = boundaries[index]!;
    const rawGap = Math.max(0, boundary.boundaryY - previous.boundaryY);
    const stableBody = sliceRangeHasActivePhases(slices, previous.sliceIndex + 1, boundary.sliceIndex)
      ? MIN_STABLE_BODY_PX
      : 0;
    const requiredWindowGap = previous.spanPx + boundary.spanPx + Math.max(PATH_JOIN_OVERLAP_PX, stableBody);
    return Math.max(requiredWindowGap, rawGap);
  });

  for (let pass = 0; pass < 3; pass += 1) {
    centers[0] = clampNumber(centers[0]!, minBounds[0]!, maxBounds[0]!);
    for (let index = 1; index < centers.length; index += 1) {
      const minAllowed = Math.max(minBounds[index]!, centers[index - 1]! + minCenterGaps[index - 1]!);
      centers[index] = clampNumber(Math.max(centers[index]!, minAllowed), minAllowed, maxBounds[index]!);
    }

    centers[centers.length - 1] = clampNumber(
      centers[centers.length - 1]!,
      minBounds[minBounds.length - 1]!,
      maxBounds[maxBounds.length - 1]!
    );
    for (let index = centers.length - 2; index >= 0; index -= 1) {
      const maxAllowed = Math.min(maxBounds[index]!, centers[index + 1]! - minCenterGaps[index]!);
      centers[index] = clampNumber(Math.min(centers[index]!, maxAllowed), minBounds[index]!, maxAllowed);
    }
  }

  return centers;
}

function smootherStep01(value: number) {
  const t = clampNumber(value, 0, 1);
  return t * t * t * (t * ((t * 6) - 15) + 10);
}

function evalBoundedInterp(xs: number[], ys: number[], x: number): number {
  if (xs.length === 0) return 0;
  if (xs.length === 1) return ys[0] ?? 0;
  if (x <= xs[0]!) return ys[0] ?? 0;
  if (x >= xs[xs.length - 1]!) return ys[ys.length - 1] ?? 0;

  for (let index = 1; index < xs.length; index += 1) {
    if (x <= xs[index]!) {
      const span = Math.max(1e-6, xs[index]! - xs[index - 1]!);
      const t = (x - xs[index - 1]!) / span;
      const smooth = smootherStep01(t);
      return ys[index - 1]! + ((ys[index]! - ys[index - 1]!) * smooth);
    }
  }

  return ys[ys.length - 1] ?? 0;
}

function buildSplineTangents(xs: number[], ys: number[]) {
  if (xs.length <= 1) return ys.map(() => 0);
  if (xs.length === 2) {
    const span = Math.max(1e-6, xs[1]! - xs[0]!);
    const slope = (ys[1]! - ys[0]!) / span;
    return [slope, slope];
  }

  const secants = xs.slice(1).map((x, index) => {
    const span = Math.max(1e-6, x - xs[index]!);
    return (ys[index + 1]! - ys[index]!) / span;
  });
  const tangents = new Array(xs.length).fill(0);
  tangents[0] = secants[0] ?? 0;
  tangents[tangents.length - 1] = secants[secants.length - 1] ?? 0;

  for (let index = 1; index < xs.length - 1; index += 1) {
    const left = secants[index - 1] ?? 0;
    const right = secants[index] ?? 0;
    if (Math.abs(left) <= 1e-6 || Math.abs(right) <= 1e-6 || Math.sign(left) !== Math.sign(right)) {
      tangents[index] = 0;
      continue;
    }
    const avg = (left + right) / 2;
    const limit = Math.min(Math.abs(left), Math.abs(right)) * 1.5;
    tangents[index] = clampNumber(avg, -limit, limit);
  }

  return tangents;
}

function evalSplineInterp(xs: number[], ys: number[], tangents: number[], x: number): number {
  if (xs.length < 3) return evalBoundedInterp(xs, ys, x);
  if (x <= xs[0]!) return ys[0] ?? 0;
  if (x >= xs[xs.length - 1]!) return ys[ys.length - 1] ?? 0;

  for (let index = 1; index < xs.length; index += 1) {
    if (x > xs[index]!) continue;
    const x0 = xs[index - 1]!;
    const x1 = xs[index]!;
    const y0 = ys[index - 1]!;
    const y1 = ys[index]!;
    const span = Math.max(1e-6, x1 - x0);
    const t = clampNumber((x - x0) / span, 0, 1);
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = (2 * t3) - (3 * t2) + 1;
    const h10 = t3 - (2 * t2) + t;
    const h01 = (-2 * t3) + (3 * t2);
    const h11 = t3 - t2;
    return (h00 * y0)
      + (h10 * span * (tangents[index - 1] ?? 0))
      + (h01 * y1)
      + (h11 * span * (tangents[index] ?? 0));
  }

  return ys[ys.length - 1] ?? 0;
}

function stateOffsetsForOrder(clusterOrder: string[], actualOrder: string[]) {
  const activeSet = new Set(actualOrder);
  const activeCount = activeSet.size;
  const stackHeight = activeCount > 0
    ? BAND_THICKNESS_PX + ((activeCount - 1) * TRACK_PITCH_PX)
    : 0;
  let cursor = -stackHeight / 2;
  const offsets = [cursor];

  clusterOrder.forEach((phaseId) => {
    if (activeSet.has(phaseId)) cursor += TRACK_PITCH_PX;
    offsets.push(cursor);
  });

  return offsets;
}

function uniquePhaseIds(ids: string[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  ids.forEach((id) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    out.push(id);
  });
  return out;
}

function compareResolvedOrders(left: number[], right: number[], ids: string[]) {
  const len = Math.min(left.length, right.length);
  for (let index = 0; index < len; index += 1) {
    const leftId = ids[left[index]!] ?? '';
    const rightId = ids[right[index]!] ?? '';
    if (leftId === rightId) continue;
    return leftId < rightId ? -1 : 1;
  }
  return left.length - right.length;
}

function resolveClusterPhaseOrder(args: {
  orders: Array<{ order: string[]; weight: number }>;
  fallback: string[];
}) {
  const fallback = uniquePhaseIds(args.fallback);
  const ids = uniquePhaseIds([
    ...fallback,
    ...args.orders.flatMap(({ order }) => order)
  ]);

  if (ids.length <= 1) return ids;

  if (ids.length > 15) {
    const merged = [...fallback];
    args.orders.forEach(({ order }) => {
      uniquePhaseIds(order).forEach((phaseId) => {
        if (!merged.includes(phaseId)) merged.push(phaseId);
      });
    });
    return merged;
  }

  const indexById = new Map(ids.map((id, index) => [id, index]));
  const pairWeights = Array.from({ length: ids.length }, () => Array<number>(ids.length).fill(0));
  const accumulate = (order: string[], weight: number) => {
    const cleaned = uniquePhaseIds(order).filter((phaseId) => indexById.has(phaseId));
    for (let leftIndex = 0; leftIndex < cleaned.length; leftIndex += 1) {
      const leftPhaseId = cleaned[leftIndex]!;
      const leftResolvedIndex = indexById.get(leftPhaseId);
      if (leftResolvedIndex == null) continue;
      for (let rightIndex = leftIndex + 1; rightIndex < cleaned.length; rightIndex += 1) {
        const rightPhaseId = cleaned[rightIndex]!;
        const rightResolvedIndex = indexById.get(rightPhaseId);
        if (rightResolvedIndex == null) continue;
        pairWeights[leftResolvedIndex]![rightResolvedIndex]! += weight;
      }
    }
  };

  args.orders.forEach(({ order, weight }) => {
    if (weight <= 0.001 || order.length <= 1) return;
    accumulate(order, weight);
  });
  accumulate(fallback, 0.001);

  type DpState = { score: number; order: number[] };
  const stateCount = 1 << ids.length;
  const dp = Array<DpState | undefined>(stateCount).fill(undefined);
  dp[0] = { score: 0, order: [] };

  for (let mask = 0; mask < stateCount; mask += 1) {
    const state = dp[mask];
    if (!state) continue;

    for (let nextIndex = 0; nextIndex < ids.length; nextIndex += 1) {
      if ((mask & (1 << nextIndex)) !== 0) continue;

      let addScore = 0;
      for (let placedIndex = 0; placedIndex < ids.length; placedIndex += 1) {
        if ((mask & (1 << placedIndex)) === 0) continue;
        addScore += pairWeights[placedIndex]![nextIndex] ?? 0;
      }

      const nextMask = mask | (1 << nextIndex);
      const candidate: DpState = {
        score: state.score + addScore,
        order: [...state.order, nextIndex]
      };
      const existing = dp[nextMask];
      if (!existing
        || candidate.score > existing.score + 1e-9
        || (
          Math.abs(candidate.score - existing.score) <= 1e-9
          && compareResolvedOrders(candidate.order, existing.order, ids) < 0
        )) {
        dp[nextMask] = candidate;
      }
    }
  }

  return (dp[stateCount - 1]?.order ?? ids.map((_, index) => index)).map((index) => ids[index]!);
}

function appendRoundedBoundary(parts: string[], points: RibbonEdgePoint[], moveToStart = false) {
  if (!points.length) return;
  const first = points[0]!;
  if (moveToStart) {
    parts.push(`M ${first.x} ${first.y}`);
  } else {
    parts.push(`L ${first.x} ${first.y}`);
  }

  if (points.length === 1) return;
  if (points.length === 2) {
    parts.push(`L ${points[1]!.x} ${points[1]!.y}`);
    return;
  }

  let currentEnd = first;
  const radius = BAND_THICKNESS_PX * 0.72;
  for (let index = 1; index < points.length - 1; index += 1) {
    const prev = points[index - 1]!;
    const current = points[index]!;
    const next = points[index + 1]!;
    const inDx = current.x - prev.x;
    const inDy = current.y - prev.y;
    const outDx = next.x - current.x;
    const outDy = next.y - current.y;
    const inLen = Math.hypot(inDx, inDy);
    const outLen = Math.hypot(outDx, outDy);

    if (inLen <= 0.01 || outLen <= 0.01) {
      parts.push(`L ${current.x} ${current.y}`);
      currentEnd = current;
      continue;
    }

    const inUx = inDx / inLen;
    const inUy = inDy / inLen;
    const outUx = outDx / outLen;
    const outUy = outDy / outLen;
    const cornerRadius = Math.min(radius, inLen * 0.46, outLen * 0.46);
    const turnDot = (inUx * outUx) + (inUy * outUy);
    const shouldRound = Math.abs(turnDot) < 0.997 && cornerRadius >= 0.85;

    if (!shouldRound) {
      parts.push(`L ${current.x} ${current.y}`);
      currentEnd = current;
      continue;
    }

    const entry = {
      x: current.x - (inUx * cornerRadius),
      y: current.y - (inUy * cornerRadius)
    };
    const exit = {
      x: current.x + (outUx * cornerRadius),
      y: current.y + (outUy * cornerRadius)
    };
    if (Math.hypot(entry.x - currentEnd.x, entry.y - currentEnd.y) > 0.01) {
      parts.push(`L ${entry.x} ${entry.y}`);
    }
    const handleScale = cornerRadius * 0.58;
    const c1 = {
      x: entry.x + (inUx * handleScale),
      y: entry.y + (inUy * handleScale)
    };
    const c2 = {
      x: exit.x - (outUx * handleScale),
      y: exit.y - (outUy * handleScale)
    };
    parts.push(`C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${exit.x} ${exit.y}`);
    currentEnd = exit;
  }

  const last = points[points.length - 1]!;
  if (Math.hypot(last.x - currentEnd.x, last.y - currentEnd.y) > 0.01) {
    parts.push(`L ${last.x} ${last.y}`);
  }
}

function distanceToSegment(point: RibbonEdgePoint, start: RibbonEdgePoint, end: RibbonEdgePoint) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lenSq = (dx * dx) + (dy * dy);
  if (lenSq <= 1e-6) return Math.hypot(point.x - start.x, point.y - start.y);
  const t = clampNumber((((point.x - start.x) * dx) + ((point.y - start.y) * dy)) / lenSq, 0, 1);
  const projX = start.x + (dx * t);
  const projY = start.y + (dy * t);
  return Math.hypot(point.x - projX, point.y - projY);
}

function simplifyBoundaryPoints(points: RibbonEdgePoint[]) {
  if (points.length <= 3) return points;

  const keep = new Array(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const epsilon = Math.max(0.85, BAND_THICKNESS_PX * 0.09);

  const markSegment = (startIndex: number, endIndex: number) => {
    if (endIndex <= startIndex + 1) return;
    let maxDistance = -1;
    let splitIndex = -1;
    const start = points[startIndex]!;
    const end = points[endIndex]!;

    for (let index = startIndex + 1; index < endIndex; index += 1) {
      const distance = distanceToSegment(points[index]!, start, end);
      if (distance > maxDistance) {
        maxDistance = distance;
        splitIndex = index;
      }
    }

    if (maxDistance > epsilon && splitIndex !== -1) {
      keep[splitIndex] = true;
      markSegment(startIndex, splitIndex);
      markSegment(splitIndex, endIndex);
    }
  };

  markSegment(0, points.length - 1);

  const simplified = points.filter((_, index) => keep[index]);
  if (simplified.length < 2) return [points[0]!, points[points.length - 1]!];
  return simplified;
}

function pathForRibbonEdges(leftPoints: RibbonEdgePoint[], rightPoints: RibbonEdgePoint[]) {
  if (leftPoints.length < 2 || rightPoints.length < 2) return '';
  const reversedRight = [...rightPoints].reverse();
  const parts: string[] = [];
  appendRoundedBoundary(parts, simplifyBoundaryPoints(leftPoints), true);
  appendRoundedBoundary(parts, simplifyBoundaryPoints(reversedRight), false);
  parts.push('Z');
  return parts.join(' ');
}

function appendSmoothEdge(parts: string[], points: RibbonEdgePoint[], moveToStart = false) {
  if (!points.length) return;
  const first = points[0]!;
  if (moveToStart) {
    parts.push(`M ${first.x} ${first.y}`);
  } else {
    parts.push(`L ${first.x} ${first.y}`);
  }

  if (points.length === 1) return;
  for (let index = 1; index < points.length - 1; index += 1) {
    const current = points[index]!;
    const next = points[index + 1]!;
    const midX = (current.x + next.x) / 2;
    const midY = (current.y + next.y) / 2;
    parts.push(`Q ${current.x} ${current.y}, ${midX} ${midY}`);
  }

  const last = points[points.length - 1]!;
  parts.push(`L ${last.x} ${last.y}`);
}

function appendRoundCapSymmetric(
  parts: string[],
  center: CenterPoint,
  args: { from: 'left-to-right' | 'right-to-left'; direction: 1 | -1 }
) {
  const radius = BAND_THICKNESS_PX / 2;
  const kappa = 0.5522847498307936;
  const forwardX = center.tx * args.direction;
  const forwardY = center.ty * args.direction;
  const normalX = center.nx;
  const normalY = center.ny;
  const toWorld = (localX: number, localY: number) => ({
    x: center.x + (forwardX * localX) + (normalX * localY),
    y: center.y + (forwardY * localX) + (normalY * localY)
  });

  if (args.from === 'left-to-right') {
    const c1 = toWorld(kappa * radius, radius);
    const c2 = toWorld(radius, kappa * radius);
    const tip = toWorld(radius, 0);
    const c3 = toWorld(radius, -kappa * radius);
    const c4 = toWorld(kappa * radius, -radius);
    const end = toWorld(0, -radius);
    parts.push(`C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${tip.x} ${tip.y}`);
    parts.push(`C ${c3.x} ${c3.y}, ${c4.x} ${c4.y}, ${end.x} ${end.y}`);
    return;
  }

  const c1 = toWorld(kappa * radius, -radius);
  const c2 = toWorld(radius, -kappa * radius);
  const tip = toWorld(radius, 0);
  const c3 = toWorld(radius, kappa * radius);
  const c4 = toWorld(kappa * radius, radius);
  const end = toWorld(0, radius);
  parts.push(`C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${tip.x} ${tip.y}`);
  parts.push(`C ${c3.x} ${c3.y}, ${c4.x} ${c4.y}, ${end.x} ${end.y}`);
}

function centerlineLength(points: Array<{ x: number; y: number }>) {
  if (points.length < 2) return 0;
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    const prev = points[index - 1]!;
    const current = points[index]!;
    total += Math.hypot(current.x - prev.x, current.y - prev.y);
  }
  return total;
}

function trimCenterPointsForCaps(points: CenterPoint[], trimStartPx: number, trimEndPx: number) {
  if (points.length < 2) return points;
  const cumulative = [0];
  for (let index = 1; index < points.length; index += 1) {
    const prev = points[index - 1]!;
    const current = points[index]!;
    cumulative.push((cumulative[index - 1] ?? 0) + Math.hypot(current.x - prev.x, current.y - prev.y));
  }
  const total = cumulative[cumulative.length - 1] ?? 0;
  if (total <= 0.01) return points;

  const startS = clampNumber(trimStartPx, 0, total);
  const endS = clampNumber(total - trimEndPx, startS, total);
  if (endS - startS <= 0.01) return points;

  const interpolate = (distance: number) => {
    if (distance <= 0) {
      const first = points[0]!;
      return { x: first.x, y: first.y, offset: first.offset };
    }
    if (distance >= total) {
      const last = points[points.length - 1]!;
      return { x: last.x, y: last.y, offset: last.offset };
    }
    for (let index = 1; index < cumulative.length; index += 1) {
      const right = cumulative[index] ?? 0;
      const left = cumulative[index - 1] ?? 0;
      if (distance > right + 1e-6) continue;
      const span = Math.max(1e-6, right - left);
      const t = clampNumber((distance - left) / span, 0, 1);
      const start = points[index - 1]!;
      const end = points[index]!;
      return {
        x: start.x + ((end.x - start.x) * t),
        y: start.y + ((end.y - start.y) * t),
        offset: start.offset + ((end.offset - start.offset) * t)
      };
    }
    const fallback = points[points.length - 1]!;
    return { x: fallback.x, y: fallback.y, offset: fallback.offset };
  };

  const trimmed: Array<{ x: number; y: number; offset: number }> = [];
  trimmed.push(interpolate(startS));
  for (let index = 1; index < points.length - 1; index += 1) {
    const distance = cumulative[index] ?? 0;
    if (distance <= startS + 0.001 || distance >= endS - 0.001) continue;
    const point = points[index]!;
    trimmed.push({ x: point.x, y: point.y, offset: point.offset });
  }
  trimmed.push(interpolate(endS));

  if (trimmed.length < 2) return points;
  return normalizeCenterPoints(trimmed);
}

function buildCenterRibbonPath(points: CenterPoint[], roundStart: boolean, endCapMode: EndCapMode) {
  if (points.length < 2) return '';
  const capInsetPx = BAND_THICKNESS_PX / 2;
  const totalLen = centerlineLength(points);
  // Very short stable runs (common with proportional date mapping) cannot host a clean
  // rounded start cap and create wing-like artifacts at overlap handoffs.
  const canRoundStart = roundStart && totalLen >= (BAND_THICKNESS_PX * 0.85);
  const startInset = canRoundStart ? Math.min(capInsetPx, totalLen * 0.45) : 0;
  const roundEnd = endCapMode === 'full';
  const endCapInset = capInsetPx;
  const endInset = roundEnd ? Math.min(endCapInset, Math.max(0, totalLen - startInset) * 0.45) : 0;
  const effectivePoints = trimCenterPointsForCaps(points, startInset, endInset);
  if (effectivePoints.length < 2) return '';

  const halfWidth = BAND_THICKNESS_PX / 2;
  const left = effectivePoints.map((point) => ({
    x: point.x + (point.nx * halfWidth),
    y: point.y + (point.ny * halfWidth)
  }));
  const right = effectivePoints.map((point) => ({
    x: point.x - (point.nx * halfWidth),
    y: point.y - (point.ny * halfWidth)
  }));
  const start = effectivePoints[0]!;
  const end = effectivePoints[effectivePoints.length - 1]!;
  const endLeft = left[left.length - 1]!;
  const startRight = right[0]!;
  const endRight = right[right.length - 1]!;
  const parts: string[] = [];
  appendSmoothEdge(parts, left, true);
  if (endCapMode === 'full') {
    appendRoundCapSymmetric(parts, end, { from: 'left-to-right', direction: 1 });
  } else {
    parts.push(`L ${endRight.x} ${endRight.y}`);
  }
  appendSmoothEdge(parts, [...right].reverse(), false);
  if (canRoundStart) {
    appendRoundCapSymmetric(parts, start, { from: 'right-to-left', direction: -1 });
  } else {
    parts.push(`L ${left[0]!.x} ${left[0]!.y}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

function buildLinearFadeExtension(args: {
  start: CenterPoint;
  lengthPx: number;
}) {
  const { start, lengthPx } = args;
  const halfWidth = BAND_THICKNESS_PX / 2;
  const tipCenter = {
    x: start.x - (start.tx * lengthPx),
    y: start.y - (start.ty * lengthPx)
  };
  const tipLeft = {
    x: tipCenter.x + (start.nx * halfWidth),
    y: tipCenter.y + (start.ny * halfWidth)
  };
  const startLeft = {
    x: start.x + (start.nx * halfWidth),
    y: start.y + (start.ny * halfWidth)
  };
  const startRight = {
    x: start.x - (start.nx * halfWidth),
    y: start.y - (start.ny * halfWidth)
  };
  const tipRight = {
    x: tipCenter.x - (start.nx * halfWidth),
    y: tipCenter.y - (start.ny * halfWidth)
  };

  return {
    d: `M ${tipLeft.x} ${tipLeft.y} L ${startLeft.x} ${startLeft.y} L ${startRight.x} ${startRight.y} L ${tipRight.x} ${tipRight.y} Z`,
    hitD: `M ${tipCenter.x} ${tipCenter.y} L ${start.x} ${start.y}`,
    gradient: {
      x1: tipCenter.x,
      y1: tipCenter.y,
      x2: start.x,
      y2: start.y,
      startOpacity: 0,
      endOpacity: 1
    }
  };
}

function buildCenterlinePath(points: RibbonEdgePoint[]) {
  if (points.length < 2) return '';
  const parts = [`M ${points[0]!.x} ${points[0]!.y}`];
  for (let index = 1; index < points.length - 1; index += 1) {
    const current = points[index]!;
    const next = points[index + 1]!;
    const midX = (current.x + next.x) / 2;
    const midY = (current.y + next.y) / 2;
    parts.push(`Q ${current.x} ${current.y}, ${midX} ${midY}`);
  }
  const last = points[points.length - 1]!;
  parts.push(`L ${last.x} ${last.y}`);
  return parts.join(' ');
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

function appendRectSubpath(parts: string[], args: { left: number; top: number; width: number; height: number }) {
  const right = args.left + args.width;
  const bottom = args.top + args.height;
  const radius = Math.min(BLOCK_RADIUS_PX, args.width / 2, args.height / 2);
  if (radius <= 0.01) {
    parts.push(`M ${args.left} ${args.top} L ${right} ${args.top} L ${right} ${bottom} L ${args.left} ${bottom} Z`);
    return;
  }

  const innerLeft = args.left + radius;
  const innerRight = right - radius;
  const innerTop = args.top + radius;
  const innerBottom = bottom - radius;

  parts.push([
    `M ${innerLeft} ${args.top}`,
    `L ${innerRight} ${args.top}`,
    `Q ${right} ${args.top} ${right} ${innerTop}`,
    `L ${right} ${innerBottom}`,
    `Q ${right} ${bottom} ${innerRight} ${bottom}`,
    `L ${innerLeft} ${bottom}`,
    `Q ${args.left} ${bottom} ${args.left} ${innerBottom}`,
    `L ${args.left} ${innerTop}`,
    `Q ${args.left} ${args.top} ${innerLeft} ${args.top}`,
    'Z'
  ].join(' '));
}

function generateAlignedBlockRowTops(args: {
  startY: number;
  endY: number;
  gridStartY: number;
}) {
  if (args.endY <= args.startY + 0.01) return [];

  const rowTops: number[] = [];
  const gridCenterStartY = args.gridStartY + (BLOCK_HEIGHT_PX / 2);
  let index = Math.max(0, Math.ceil((args.startY - gridCenterStartY - 0.01) / BLOCK_ROW_PITCH_PX));

  for (;;) {
    const top = args.gridStartY + (index * BLOCK_ROW_PITCH_PX);
    const centerY = top + (BLOCK_HEIGHT_PX / 2);
    if (centerY > args.endY + 0.01) break;
    if (centerY >= args.startY - 0.01) rowTops.push(top);
    index += 1;
  }

  return rowTops;
}

function buildBlockHitPath(points: RibbonEdgePoint[]) {
  if (!points.length) return '';
  if (points.length === 1) {
    const point = points[0]!;
    return `M ${point.x} ${point.y - (BLOCK_HEIGHT_PX / 2)} L ${point.x} ${point.y + (BLOCK_HEIGHT_PX / 2)}`;
  }
  return buildTrackPath(points);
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

function buildEdgeCapStub(args: {
  points: RibbonCenterlinePoint[];
  edge: 'start' | 'end';
  lengthPx: number;
}) {
  const points = normalizeCenterlinePoints(args.points);
  if (points.length < 2) return '';

  if (args.edge === 'start') {
    const start = points[0]!;
    const next = points[1]!;
    const dx = next.x - start.x;
    const dy = next.y - start.y;
    const length = Math.hypot(dx, dy) || 1;
    const t = Math.min(1, args.lengthPx / length);
    const inner = {
      x: start.x + (dx * t),
      y: start.y + (dy * t)
    };
    return `M ${inner.x} ${inner.y} L ${start.x} ${start.y}`;
  }

  const end = points[points.length - 1]!;
  const prev = points[points.length - 2]!;
  const dx = prev.x - end.x;
  const dy = prev.y - end.y;
  const length = Math.hypot(dx, dy) || 1;
  const t = Math.min(1, args.lengthPx / length);
  const inner = {
    x: end.x + (dx * t),
    y: end.y + (dy * t)
  };
  return `M ${inner.x} ${inner.y} L ${end.x} ${end.y}`;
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

function phaseIsActiveAtDate(args: {
  interval: { startDate: string; endExclusive: string } | undefined;
  dateKey: string;
}) {
  const { interval, dateKey } = args;
  if (!interval) return false;
  return interval.startDate <= dateKey && interval.endExclusive > dateKey;
}

function normalizeCenterPoints(points: Array<{ x: number; y: number; offset: number }>) {
  return points.map((point, index) => {
    const prev = points[Math.max(0, index - 1)]!;
    const next = points[Math.min(points.length - 1, index + 1)]!;
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const length = Math.hypot(dx, dy) || 1;
    const tx = dx / length;
    const ty = dy / length;
    const nx = -ty;
    const ny = tx;
    return {
      x: point.x,
      y: point.y,
      offset: point.offset,
      nx,
      ny,
      tx,
      ty
    } satisfies CenterPoint;
  });
}

function collapseScaleAtY(y: number, zones: StoryRibbonCollapseZone[], collapseFactor: number) {
  let scale = 1;
  zones.forEach((zone) => {
    if (y < zone.startY || y > zone.endY) return;
    let local = 1;
    if (y <= zone.centerY) {
      const span = Math.max(1, zone.centerY - zone.startY);
      const t = smootherStep01((y - zone.startY) / span);
      local = 1 + ((collapseFactor - 1) * t);
    } else {
      const span = Math.max(1, zone.endY - zone.centerY);
      const t = smootherStep01((y - zone.centerY) / span);
      local = collapseFactor + ((1 - collapseFactor) * t);
    }
    scale = Math.min(scale, local);
  });
  return scale;
}

function phaseClusterSpan(cluster: GlobalCluster, phaseId: string): PhaseClusterSpan | null {
  const relatedBoundaries = cluster.boundaries.filter((boundary) => boundary.transitions.some((transition) => transition.phaseId === phaseId));
  if (!relatedBoundaries.length) return null;

  const first = relatedBoundaries[0]!;
  const last = relatedBoundaries[relatedBoundaries.length - 1]!;

  return {
    clusterId: cluster.id,
    renderStartY: Math.max(cluster.renderStartY, first.startY - STABLE_CLUSTER_OVERLAP_PX),
    renderEndY: Math.min(cluster.renderEndY, last.endY + STABLE_CLUSTER_OVERLAP_PX),
    startSliceIndex: first.sliceIndex,
    endSliceIndex: last.sliceIndex + 1
  };
}

function uniqueSampleYs(values: number[]) {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted.filter((value, index) => index === 0 || Math.abs(value - sorted[index - 1]!) > 0.01);
}

function sampleCollapsedSpanPoints(args: {
  startY: number;
  endY: number;
  baseOffset: number;
  centerX: number;
  collapseZones: StoryRibbonCollapseZone[];
  collapseFactor: number;
}) {
  const ys = [args.startY, args.endY];
  args.collapseZones.forEach((zone) => {
    if (zone.startY > args.startY + 0.01 && zone.startY < args.endY - 0.01) ys.push(zone.startY);
    if (zone.centerY > args.startY + 0.01 && zone.centerY < args.endY - 0.01) ys.push(zone.centerY);
    if (zone.endY > args.startY + 0.01 && zone.endY < args.endY - 0.01) ys.push(zone.endY);
  });

  return uniqueSampleYs(ys).map((y) => {
    const scale = collapseScaleAtY(y, args.collapseZones, args.collapseFactor);
    const offset = args.baseOffset * scale;
    return {
      x: args.centerX + offset,
      y,
      offset
    };
  });
}

function sampleInterpolatedSpanPoints(args: {
  startY: number;
  endY: number;
  startOffset: number;
  endOffset: number;
  centerX: number;
  collapseZones: StoryRibbonCollapseZone[];
  collapseFactor: number;
}) {
  const ys = [args.startY, args.endY];
  args.collapseZones.forEach((zone) => {
    if (zone.startY > args.startY + 0.01 && zone.startY < args.endY - 0.01) ys.push(zone.startY);
    if (zone.centerY > args.startY + 0.01 && zone.centerY < args.endY - 0.01) ys.push(zone.centerY);
    if (zone.endY > args.startY + 0.01 && zone.endY < args.endY - 0.01) ys.push(zone.endY);
  });

  const span = Math.max(1e-6, args.endY - args.startY);
  return uniqueSampleYs(ys).map((y) => {
    const t = clampNumber((y - args.startY) / span, 0, 1);
    const rawOffset = args.startOffset + ((args.endOffset - args.startOffset) * t);
    const scale = collapseScaleAtY(y, args.collapseZones, args.collapseFactor);
    const offset = rawOffset * scale;
    return {
      x: args.centerX + offset,
      y,
      offset
    };
  });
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
  collapseZones: StoryRibbonCollapseZone[];
  collapseFactor: number;
}) {
  if (!args.collapseZones.length) {
    return [
      pipePoint({ y: args.startY, offset: args.offset, centerX: args.centerX }),
      pipePoint({ y: args.endY, offset: args.offset, centerX: args.centerX })
    ];
  }

  const ys = [args.startY, args.endY];
  args.collapseZones.forEach((zone) => {
    if (zone.startY > args.startY + 0.01 && zone.startY < args.endY - 0.01) ys.push(zone.startY);
    if (zone.centerY > args.startY + 0.01 && zone.centerY < args.endY - 0.01) ys.push(zone.centerY);
    if (zone.endY > args.startY + 0.01 && zone.endY < args.endY - 0.01) ys.push(zone.endY);
  });

  return uniqueSampleYs(ys).map((y) => {
    const scale = collapseScaleAtY(y, args.collapseZones, args.collapseFactor);
    return pipePoint({ y, offset: args.offset * scale, centerX: args.centerX });
  });
}

function samplePipeTransitionPoints(args: {
  startY: number;
  endY: number;
  startOffset: number;
  endOffset: number;
  centerX: number;
  collapseZones: StoryRibbonCollapseZone[];
  collapseFactor: number;
}) {
  if (!args.collapseZones.length) {
    return [
      pipePoint({ y: args.startY, offset: args.startOffset, centerX: args.centerX }),
      pipePoint({ y: args.endY, offset: args.endOffset, centerX: args.centerX })
    ];
  }

  const ys = [args.startY, args.endY];
  args.collapseZones.forEach((zone) => {
    if (zone.startY > args.startY + 0.01 && zone.startY < args.endY - 0.01) ys.push(zone.startY);
    if (zone.centerY > args.startY + 0.01 && zone.centerY < args.endY - 0.01) ys.push(zone.centerY);
    if (zone.endY > args.startY + 0.01 && zone.endY < args.endY - 0.01) ys.push(zone.endY);
  });

  const span = Math.max(1e-6, args.endY - args.startY);
  return uniqueSampleYs(ys).map((y) => {
    const t = clampNumber((y - args.startY) / span, 0, 1);
    const rawOffset = args.startOffset + ((args.endOffset - args.startOffset) * t);
    const scale = collapseScaleAtY(y, args.collapseZones, args.collapseFactor);
    return pipePoint({ y, offset: rawOffset * scale, centerX: args.centerX });
  });
}

function compactBoundaryYs(rawYs: number[]) {
  if (rawYs.length <= 1) return rawYs;
  const compacted = [...rawYs];
  let startIndex = 0;

  while (startIndex < rawYs.length) {
    let endIndex = startIndex;
    while (
      endIndex + 1 < rawYs.length
      && (rawYs[endIndex + 1]! - rawYs[endIndex]!) <= BOUNDARY_CLUSTER_THRESHOLD_PX
    ) {
      endIndex += 1;
    }

    const count = endIndex - startIndex + 1;
    if (count > 1) {
      const rawStart = rawYs[startIndex]!;
      const rawEnd = rawYs[endIndex]!;
      const midpoint = (rawStart + rawEnd) / 2;
      const targetSpan = (count - 1) * BOUNDARY_CLUSTER_GAP_PX;
      const span = Math.min(rawEnd - rawStart, targetSpan);
      const gap = count === 1 ? 0 : span / (count - 1);
      const clusterStart = midpoint - (span / 2);
      for (let index = 0; index < count; index += 1) {
        compacted[startIndex + index] = clusterStart + (index * gap);
      }
    }

    startIndex = endIndex + 1;
  }

  return compacted;
}

function enforceMinimumBoundaryGaps(rawYs: number[], routeStartY: number, routeEndY: number) {
  if (rawYs.length <= 2) return rawYs;
  const ys = [...rawYs];
  const availableSpan = Math.max(0, routeEndY - routeStartY);
  const minGap = Math.min(MIN_PHASE_BOUNDARY_GAP_PX, availableSpan / Math.max(1, rawYs.length - 1));
  if (minGap <= 0.01) return rawYs;

  ys[0] = routeStartY;
  for (let index = 1; index < ys.length; index += 1) {
    ys[index] = Math.max(ys[index]!, ys[index - 1]! + minGap);
  }

  ys[ys.length - 1] = routeEndY;
  for (let index = ys.length - 2; index >= 0; index -= 1) {
    ys[index] = Math.min(ys[index]!, ys[index + 1]! - minGap);
  }

  ys[0] = routeStartY;
  for (let index = 1; index < ys.length; index += 1) {
    ys[index] = Math.max(ys[index]!, ys[index - 1]! + minGap);
  }

  const overflow = Math.max(0, ys[ys.length - 1]! - routeEndY);
  if (overflow > 0.01) {
    for (let index = 1; index < ys.length - 1; index += 1) {
      ys[index] = Math.max(routeStartY + (index * minGap), ys[index]! - overflow);
    }
    ys[ys.length - 1] = routeEndY;
  }

  return ys.map((value) => clampNumber(value, routeStartY, routeEndY));
}

function enforceMinimumLaneRegionLengths(slices: RibbonSlice[], routeStartY: number, routeEndY: number) {
  if (slices.length <= 1) return;

  const regions: Array<{
    startSliceIndex: number;
    endSliceIndex: number;
    laneCount: number;
    startY: number;
    endY: number;
  }> = [];

  for (let sliceIndex = 0; sliceIndex < slices.length; sliceIndex += 1) {
    const slice = slices[sliceIndex]!;
    const laneCount = slice.orderIds.length;
    const previousRegion = regions[regions.length - 1];
    if (previousRegion && previousRegion.laneCount === laneCount) {
      previousRegion.endSliceIndex = sliceIndex;
      previousRegion.endY = slice.endY;
      continue;
    }

    regions.push({
      startSliceIndex: sliceIndex,
      endSliceIndex: sliceIndex,
      laneCount,
      startY: slice.startY,
      endY: slice.endY
    });
  }

  if (regions.length <= 1) return;

  const rawRegionBoundaries = [
    regions[0]!.startY,
    ...regions.map((region) => region.endY)
  ];
  const adjustedRegionBoundaries = enforceMinimumBoundaryGaps(rawRegionBoundaries, routeStartY, routeEndY);

  regions.forEach((region, regionIndex) => {
    const rawStartY = rawRegionBoundaries[regionIndex] ?? region.startY;
    const rawEndY = rawRegionBoundaries[regionIndex + 1] ?? region.endY;
    const adjustedStartY = adjustedRegionBoundaries[regionIndex] ?? rawStartY;
    const adjustedEndY = adjustedRegionBoundaries[regionIndex + 1] ?? rawEndY;
    const rawSpan = Math.max(0, rawEndY - rawStartY);
    const sliceCount = Math.max(1, region.endSliceIndex - region.startSliceIndex + 1);

    for (let sliceIndex = region.startSliceIndex; sliceIndex <= region.endSliceIndex; sliceIndex += 1) {
      const slice = slices[sliceIndex]!;
      const fallbackStartT = (sliceIndex - region.startSliceIndex) / sliceCount;
      const fallbackEndT = (sliceIndex - region.startSliceIndex + 1) / sliceCount;
      const startT = rawSpan > 0.01
        ? clampNumber((slice.startY - rawStartY) / rawSpan, 0, 1)
        : fallbackStartT;
      const endT = rawSpan > 0.01
        ? clampNumber((slice.endY - rawStartY) / rawSpan, 0, 1)
        : fallbackEndT;

      slice.startY = adjustedStartY + ((adjustedEndY - adjustedStartY) * startT);
      slice.endY = adjustedStartY + ((adjustedEndY - adjustedStartY) * endT);
    }
  });
}

export function buildStoryRibbonModel(params: {
  birthDate: string;
  todayDate: string;
  phases: StoryPhase[];
  anchors: StoryRibbonDateAnchor[];
  collapseZones: StoryRibbonCollapseZone[];
  visibleDateRanges: StoryRibbonVisibleDateRange[];
  centerX: number;
  collapseFactor?: number;
}) {
  const { birthDate, todayDate, phases, centerX } = params;
  const collapseFactor = 1;
  const visibleCollapseZones: StoryRibbonCollapseZone[] = [];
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
  const phaseIntervalById = new Map(phaseIntervals.map((interval) => [interval.phase.id, interval]));
  const visibleRangeById = new Map(visibleRanges.map((range) => [range.id, range]));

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
        centerX,
        collapseZones: visibleCollapseZones,
        collapseFactor
      });
      const laneIdx = laneIndex(slice.orderIds, phaseId) ?? 0;
      const phaseIdx = phaseIndexById.get(phaseId) ?? 0;
      const visibleRange = visibleRangeById.get(slice.rangeId);
      const interval = phaseIntervalById.get(phaseId);
      const buttStart = Boolean(
        !previousSlice
        && visibleRange
        && visibleRange.collapsedNewerNeighbor
        && phaseIsActiveAtDate({ interval, dateKey: visibleRange.endDate })
      ) || disjointActiveTop;
      const buttEnd = Boolean(
        !nextSlice
        && visibleRange
        && visibleRange.collapsedOlderNeighbor
        && phaseIsActiveAtDate({ interval, dateKey: visibleRange.startDate })
      ) || disjointActiveBottom;
      // At a topology-changing boundary the transition stroke owns the junction pill.
      // Keep the stable overlay rounded, but move its endpoint inward by one cap radius
      // so the cap's outer edge lands on the transition join instead of protruding past it.
      const overlayCapInsetPx = BAND_THICKNESS_PX / 2;
      const overlayStartY = slice.startY + overlayTopTrim + (cutsAtTop && !buttStart ? overlayCapInsetPx : 0);
      const overlayEndY = slice.endY - overlayBottomTrim - (cutsAtBottom && !buttEnd ? overlayCapInsetPx : 0);
      let extendedPoints = points;
      if (visibleRange && buttStart) {
        const boundaryY = visibleRange.clipTopY ?? visibleRange.topY;
        const firstPoint = extendedPoints[0];
        if (firstPoint && firstPoint.y > boundaryY + 0.01) {
          extendedPoints = normalizeCenterlinePoints([
            pipePoint({ y: boundaryY, offset: baseOffset, centerX }),
            ...extendedPoints
          ]);
        }
      }
      if (visibleRange && buttEnd) {
        const boundaryY = visibleRange.clipBottomY ?? visibleRange.bottomY;
        const lastPoint = extendedPoints[extendedPoints.length - 1];
        if (lastPoint && lastPoint.y < boundaryY - 0.01) {
          extendedPoints = normalizeCenterlinePoints([
            ...extendedPoints,
            pipePoint({ y: boundaryY, offset: baseOffset, centerX })
          ]);
        }
      }
      appendPhaseRouteSegment(segmentsByPhase, phaseId, slice.rangeId, extendedPoints);
      if (overlayEndY - overlayStartY > 0.01) {
        let overlayPoints = samplePipeSpanPoints({
          startY: overlayStartY,
          endY: overlayEndY,
          offset: baseOffset,
          centerX,
          collapseZones: visibleCollapseZones,
          collapseFactor
        });
        if (visibleRange && buttStart) {
          const boundaryY = visibleRange.clipTopY ?? visibleRange.topY;
          const firstPoint = overlayPoints[0];
          if (firstPoint && firstPoint.y > boundaryY + 0.01) {
            overlayPoints = normalizeCenterlinePoints([
              pipePoint({ y: boundaryY, offset: baseOffset, centerX }),
              ...overlayPoints
            ]);
          }
        }
        if (visibleRange && buttEnd) {
          const boundaryY = visibleRange.clipBottomY ?? visibleRange.bottomY;
          const lastPoint = overlayPoints[overlayPoints.length - 1];
          if (lastPoint && lastPoint.y < boundaryY - 0.01) {
            overlayPoints = normalizeCenterlinePoints([
              ...overlayPoints,
              pipePoint({ y: boundaryY, offset: baseOffset, centerX })
            ]);
          }
        }
        overlayPipeSegments.push({
          id: `pipe-stable-${slice.id}-${phaseId}`,
          phaseId,
          points: overlayPoints,
          zIndex: stableSegmentZIndex({ laneIndex: laneIdx, phaseIndex: phaseIdx }),
          kind: 'stable',
          role: 'stable',
          buttStart,
          buttEnd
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
        centerX,
        collapseZones: visibleCollapseZones,
        collapseFactor
      }) : samplePipeSpanPoints({
        startY,
        endY,
        offset: startOffset,
        centerX,
        collapseZones: visibleCollapseZones,
        collapseFactor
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
        centerX,
        collapseZones: visibleCollapseZones,
        collapseFactor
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
        centerX,
        collapseZones: visibleCollapseZones,
        collapseFactor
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
      centerX,
      collapseZones: visibleCollapseZones,
      collapseFactor
    });
    const d = buildTrackPath(points);
    if (!d) return;
    fillPaths.push({
      id: `pipe-default-time-${slice.id}`,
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
      centerX,
      collapseZones: visibleCollapseZones,
      collapseFactor
    });
    const d = buildTrackPath(points);
    if (!d) continue;
    fillPaths.push({
      id: `pipe-default-time-transition-${sliceIndex}`,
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
    const interval = phaseIntervalById.get(phaseId);
    const mergedSegments = mergePhaseRouteSegmentsByRange(segmentsByPhase.get(phaseId) ?? []).map((segment) => {
      const visibleRange = visibleRangeById.get(segment.rangeId);
      if (!visibleRange || !interval) return segment;

      let points = segment.points;
      if (visibleRange.collapsedNewerNeighbor && phaseIsActiveAtDate({ interval, dateKey: visibleRange.endDate })) {
        const boundaryY = visibleRange.clipTopY ?? visibleRange.topY;
        const firstPoint = points[0];
        if (firstPoint && firstPoint.y > boundaryY + 0.01) {
          points = normalizeCenterlinePoints([
            pipePoint({ y: boundaryY, offset: firstPoint.offset, centerX }),
            ...points
          ]);
        }
      }

      if (visibleRange.collapsedOlderNeighbor && phaseIsActiveAtDate({ interval, dateKey: visibleRange.startDate })) {
        const boundaryY = visibleRange.clipBottomY ?? visibleRange.bottomY;
        const lastPoint = points[points.length - 1];
        if (lastPoint && lastPoint.y < boundaryY - 0.01) {
          points = normalizeCenterlinePoints([
            ...points,
            pipePoint({ y: boundaryY, offset: lastPoint.offset, centerX })
          ]);
        }
      }

      return {
        ...segment,
        startY: points[0]?.y ?? segment.startY,
        endY: points[points.length - 1]?.y ?? segment.endY,
        points
      };
    });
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
    const shouldUseButtStableCaps = segment.kind === 'stable' && Boolean(segment.buttStart || segment.buttEnd);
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
      linecap: shouldUseButtStableCaps ? 'butt' : 'round',
      linejoin: 'round'
    });
    if (shouldUseButtStableCaps) {
      if (!segment.buttStart) {
        const startCapD = buildEdgeCapStub({
          points,
          edge: 'start',
          lengthPx: BAND_THICKNESS_PX * 0.72
        });
        if (startCapD) {
          fillPaths.push({
            id: `${segment.id}-start-cap`,
            phaseId: segment.phaseId,
            d: startCapD,
            zIndex: segment.zIndex + 0.001,
            render: 'stroke',
            strokeWidth: BAND_THICKNESS_PX,
            linecap: 'round',
            linejoin: 'round'
          });
        }
      }

      if (!segment.buttEnd) {
        const endCapD = buildEdgeCapStub({
          points,
          edge: 'end',
          lengthPx: BAND_THICKNESS_PX * 0.72
        });
        if (endCapD) {
          fillPaths.push({
            id: `${segment.id}-end-cap`,
            phaseId: segment.phaseId,
            d: endCapD,
            zIndex: segment.zIndex + 0.001,
            render: 'stroke',
            strokeWidth: BAND_THICKNESS_PX,
            linecap: 'round',
            linejoin: 'round'
          });
        }
      }
    }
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
