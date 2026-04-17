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

export type StoryRibbonFillPath = {
  id: string;
  phaseId: string;
  d: string;
  zIndex: number;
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

export type StoryRibbonModel = {
  bandThickness: number;
  routeStartY: number;
  routeEndY: number;
  fillPaths: StoryRibbonFillPath[];
  hitPaths: StoryRibbonHitPath[];
};

type RibbonSlice = {
  id: string;
  startDate: string;
  endDateExclusive: string;
  startY: number;
  endY: number;
  activePhases: StoryPhase[];
  orderIds: string[];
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
const BAND_THICKNESS_PX = 15;
const SAMPLE_STEP_PX = 7;
const CLUSTER_SAMPLE_STEP_PX = 3;
const CLUSTER_MERGE_THRESHOLD_PX = BAND_THICKNESS_PX * 4;
const TRANSITION_MIN_RENDER_PX = 18;
const TRANSITION_COMPACT_MIN_PX = 4;
const STABLE_CLUSTER_OVERLAP_PX = BAND_THICKNESS_PX * 1.1;
const PATH_JOIN_OVERLAP_PX = 0.9;
const STABLE_SEAM_COVER_PX = Math.max(1.25, BAND_THICKNESS_PX * 0.12);
const PRESENT_FADE_EXTENSION_PX = BAND_THICKNESS_PX * 1.7;
const MIN_STABLE_SEAM_RUN_PX = BAND_THICKNESS_PX * 1.25;
const MIN_STABLE_BODY_PX = BAND_THICKNESS_PX * 1.15;
const SHARED_END_MULTI_PHASE_CAP_RUN_PX = BAND_THICKNESS_PX * 1.35;

const clampNumber = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const compareDateAsc = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const compareDateDesc = (a: string, b: string) => (a < b ? 1 : a > b ? -1 : 0);

const phaseSort = (left: StoryPhase, right: StoryPhase) => {
  if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
  if (left.startDate !== right.startDate) return left.startDate.localeCompare(right.startDate);
  return left.title.localeCompare(right.title);
};

function getLaneCenters(order: string[]) {
  const laneCount = Math.max(1, order.length);
  const stackHeight = laneCount * BAND_THICKNESS_PX;
  return order.map((_, index) => ((-stackHeight / 2) + (BAND_THICKNESS_PX / 2) + (index * BAND_THICKNESS_PX)));
}

function interleaveStableOrders(left: string[], right: string[]): string[][] {
  if (left.length === 0) return [right];
  if (right.length === 0) return [left];
  const out: string[][] = [];
  const [leftHead, ...leftTail] = left;
  const [rightHead, ...rightTail] = right;
  interleaveStableOrders(leftTail, right).forEach((candidate) => out.push([leftHead!, ...candidate]));
  interleaveStableOrders(left, rightTail).forEach((candidate) => out.push([rightHead!, ...candidate]));
  return out;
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

  const candidates = interleaveStableOrders(kept, added)
    .map((candidate) => clampPhaseIds(candidate))
    .filter((candidate, index, arr) => arr.findIndex((other) => other.join('|') === candidate.join('|')) === index);

  const prevCenters = new Map(prev.map((id, index) => [id, getLaneCenters(prev)[index] ?? 0]));
  let best = candidates[0] ?? activeIds;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    const centers = new Map(candidate.map((id, index) => [id, getLaneCenters(candidate)[index] ?? 0]));
    let score = 0;

    for (const id of kept) {
      const from = prevCenters.get(id) ?? 0;
      const to = centers.get(id) ?? 0;
      score += Math.pow(from - to, 2) * 8;
    }

    for (const id of added) {
      const to = centers.get(id) ?? 0;
      score += Math.pow(Math.abs(to), 2);
    }

    if (score < bestScore - 0.001) {
      best = candidate;
      bestScore = score;
    }
  }

  return best;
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
  if (beforeCenter != null) return beforeCenter + BAND_THICKNESS_PX;
  if (afterCenter != null) return afterCenter - BAND_THICKNESS_PX;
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
  let cursor = -(activeCount * BAND_THICKNESS_PX) / 2;
  const offsets = [cursor];

  clusterOrder.forEach((phaseId) => {
    if (activeSet.has(phaseId)) cursor += BAND_THICKNESS_PX;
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

export function buildStoryRibbonModel(params: {
  birthDate: string;
  todayDate: string;
  phases: StoryPhase[];
  anchors: StoryRibbonDateAnchor[];
  collapseZones: StoryRibbonCollapseZone[];
  centerX: number;
  collapseFactor?: number;
}) {
  const { birthDate, todayDate, phases, centerX } = params;
  const collapseFactor = params.collapseFactor ?? 0.28;
  const anchors = uniqueAnchors(params.anchors);
  if (!anchors.length) {
    return {
      bandThickness: BAND_THICKNESS_PX,
      routeStartY: 0,
      routeEndY: 0,
      fillPaths: [],
      hitPaths: []
    } satisfies StoryRibbonModel;
  }

  const routeStartY = anchors[0]!.y;
  const routeEndY = anchors[anchors.length - 1]!.y;
  const rangeMin = birthDate;
  const rangeMax = todayDate;

  const phaseIntervals = phases.map((phase) => ({
    phase,
    startDate: clampDate(phase.startDate, rangeMin, rangeMax),
    endExclusive: phase.endDate
      ? clampDate(utcDateToDateKey(addDaysUTC(parseDateKeyToUTC(phase.endDate), 1)), rangeMin, utcDateToDateKey(addDaysUTC(parseDateKeyToUTC(rangeMax), 1)))
      : utcDateToDateKey(addDaysUTC(parseDateKeyToUTC(rangeMax), 1))
  }));

  const boundaryKeys = new Set<string>();
  boundaryKeys.add(rangeMax);
  boundaryKeys.add(rangeMin);
  phaseIntervals.forEach(({ startDate, endExclusive }) => {
    boundaryKeys.add(clampDate(startDate, rangeMin, rangeMax));
    if (endExclusive <= rangeMax) {
      boundaryKeys.add(clampDate(endExclusive, rangeMin, rangeMax));
    }
  });

  const orderedDatesDesc = [...boundaryKeys].sort(compareDateDesc);
  const slices: RibbonSlice[] = [];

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

    const startY = locateDateY(newerDate, anchors);
    const endY = locateDateY(olderDate, anchors);
    slices.push({
      id: `slice-${index}`,
      startDate: newerDate,
      endDateExclusive: utcDateToDateKey(addDaysUTC(parseDateKeyToUTC(olderDate), 1)),
      startY,
      endY,
      activePhases,
      orderIds: []
    });
  }

  let previousOrder: string[] = [];
  for (let index = 0; index < slices.length; index += 1) {
    const slice = slices[index]!;
    slice.orderIds = slice.activePhases.length > 0
      ? resolveStablePhaseOrder(previousOrder, slice.activePhases)
      : [];
    if (slice.orderIds.length > 0) previousOrder = slice.orderIds;
  }

  const boundaryTransitions: BoundaryTransition[] = [];
  slices.forEach((slice, index) => {
    if (index === slices.length - 1) return;
    const next = slices[index + 1]!;
    const leftActual = slice.orderIds;
    const rightActual = next.orderIds;
    if (isExactSameStartMultiPhaseBoundary({ slice, activeOrder: leftActual, inactiveOrder: rightActual })) return;
    if (isExactSameEndMultiPhaseBoundary({ slice: next, activeOrder: rightActual, inactiveOrder: leftActual })) return;
    const unionOrder = transitionPhaseOrder(leftActual, rightActual);
    const transitions: BoundaryPhaseTransition[] = [];
    unionOrder.forEach((phaseId) => {
      const leftPresent = leftActual.includes(phaseId);
      const rightPresent = rightActual.includes(phaseId);
      if (!leftPresent && !rightPresent) return;
      const kind = leftPresent && rightPresent ? 'continuation' : (leftPresent ? 'end' : 'start');
      if (isSinglePhaseToDefaultTransition({ kind, leftActual, rightActual, phaseId })) return;
      const leftCenter = getPhaseCenter(phaseId, unionOrder, leftActual, 0);
      const rightCenter = getPhaseCenter(phaseId, unionOrder, rightActual, 0);
      if (leftPresent === rightPresent && Math.abs(leftCenter - rightCenter) <= 0.01) return;
      transitions.push({
        phaseId,
        kind,
        leftPresent,
        rightPresent,
        leftCenter,
        rightCenter
      });
    });
    if (!transitions.length) return;
    const boundaryY = slice.endY;
    const localLenPx = Math.abs(slice.endY - slice.startY) + Math.abs(next.endY - next.startY);
    if (localLenPx < TRANSITION_COMPACT_MIN_PX) return;
    const maxDx = Math.max(...transitions.map((transition) => Math.abs(transition.rightCenter - transition.leftCenter)), 0);
    const compact = localLenPx < TRANSITION_MIN_RENDER_PX;
    const spanPx = transitionTrimSpanPx({ localLenPx, dxPx: maxDx, compact });
    boundaryTransitions.push({
      sliceIndex: index,
      boundaryY,
      startY: boundaryY - spanPx,
      endY: boundaryY + spanPx,
      spanPx,
      leftOrder: leftActual,
      rightOrder: rightActual,
      transitions
    });
  });

  const adjustedBoundaryCenters = redistributeBoundaryCenters(boundaryTransitions, routeStartY, routeEndY, slices);
  const alignedBoundaryTransitions = boundaryTransitions.map((boundary, index) => {
    const centerY = adjustedBoundaryCenters[index] ?? boundary.boundaryY;
    const leadingSlice = slices[boundary.sliceIndex];
    const sharedEndCapFloorY = leadingSlice ? sharedEndMultiPhaseCapFloorY(leadingSlice) : null;
    const minClusterStartY = sharedEndCapFloorY == null
      ? routeStartY
      : Math.min(boundary.endY - Math.max(1, BAND_THICKNESS_PX * 0.75), sharedEndCapFloorY);
    return {
      ...boundary,
      boundaryY: centerY,
      startY: Math.max(minClusterStartY, centerY - boundary.spanPx),
      endY: Math.min(routeEndY, centerY + boundary.spanPx)
    };
  });

  const clusters: GlobalCluster[] = [];
  alignedBoundaryTransitions.forEach((boundary, index) => {
    const previous = clusters[clusters.length - 1];
    const previousBoundary = previous?.boundaries[previous.boundaries.length - 1];
    if (previous && (boundary.startY <= previous.endY + 0.01 || (previousBoundary && (boundary.boundaryY - previousBoundary.boundaryY) < CLUSTER_MERGE_THRESHOLD_PX))) {
      previous.startY = Math.min(previous.startY, boundary.startY);
      previous.endY = Math.max(previous.endY, boundary.endY);
      previous.endSliceIndex = Math.max(previous.endSliceIndex, boundary.sliceIndex + 1);
      previous.order = transitionPhaseOrder(previous.order, transitionPhaseOrder(boundary.leftOrder, boundary.rightOrder));
      previous.boundaries.push(boundary);
      // Merged clusters must expand their sampled render window too, otherwise later
      // absorbed boundaries fall outside the cluster and get redrawn as capped stable runs.
      previous.renderStartY = Math.max(routeStartY, previous.startY - STABLE_CLUSTER_OVERLAP_PX);
      previous.renderEndY = Math.min(routeEndY, previous.endY + STABLE_CLUSTER_OVERLAP_PX);
      return;
    }
    clusters.push({
      id: `cluster-${index}`,
      startY: boundary.startY,
      endY: boundary.endY,
      renderStartY: Math.max(routeStartY, boundary.startY - STABLE_CLUSTER_OVERLAP_PX),
      renderEndY: Math.min(routeEndY, boundary.endY + STABLE_CLUSTER_OVERLAP_PX),
      startSliceIndex: boundary.sliceIndex,
      endSliceIndex: boundary.sliceIndex + 1,
      order: transitionPhaseOrder(boundary.leftOrder, boundary.rightOrder),
      boundaries: [boundary]
    });
  });

  const fillPaths: StoryRibbonFillPath[] = [];
  const hitPaths: StoryRibbonHitPath[] = [];
  const phaseIds = phases.map((phase) => phase.id);

  const clusterPathsByPhase = new Map<string, Array<{ fill: StoryRibbonFillPath; hit: StoryRibbonHitPath }>>();

  clusters.forEach((cluster) => {
    const relevantSlices = slices.slice(cluster.startSliceIndex, cluster.endSliceIndex + 1);
    const fallbackOrder = [...cluster.order];
    relevantSlices.forEach((slice) => {
      slice.orderIds.forEach((phaseId) => {
        if (!fallbackOrder.includes(phaseId)) fallbackOrder.push(phaseId);
      });
    });
    const clusterOrder = resolveClusterPhaseOrder({
      orders: relevantSlices
        .filter((slice) => slice.orderIds.length > 1)
        .map((slice) => ({
          order: slice.orderIds,
          weight: Math.abs(slice.endY - slice.startY)
        })),
      fallback: fallbackOrder
    });

    type BoundaryAnchor = { y: number; offsets: number[]; priority: number };
    const boundaryAnchors: BoundaryAnchor[] = [];
    const pushBoundaryAnchor = (y: number, actualOrder: string[], priority: number) => {
      boundaryAnchors.push({
        y,
        offsets: stateOffsetsForOrder(clusterOrder, actualOrder),
        priority
      });
    };

    pushBoundaryAnchor(cluster.renderStartY, slices[cluster.startSliceIndex]?.orderIds ?? [], 1);
    cluster.boundaries.forEach((boundary) => {
        pushBoundaryAnchor(boundary.startY, boundary.leftOrder, 3);
        pushBoundaryAnchor(boundary.endY, boundary.rightOrder, 3);
    });

    const stableAnchorMinLenPx = BAND_THICKNESS_PX * 3.25;
    relevantSlices.forEach((slice) => {
      const segStart = Math.max(cluster.renderStartY, slice.startY);
      const segEnd = Math.min(cluster.renderEndY, slice.endY);
      if (segEnd <= segStart + 0.01) return;
      if (segEnd - segStart < stableAnchorMinLenPx) return;
      pushBoundaryAnchor((segStart + segEnd) / 2, slice.orderIds, 2);
    });

    pushBoundaryAnchor(cluster.renderEndY, slices[cluster.endSliceIndex]?.orderIds ?? [], 1);

    const mergedAnchors = [...boundaryAnchors]
      .sort((left, right) => left.y - right.y || right.priority - left.priority)
      .reduce<BoundaryAnchor[]>((acc, anchor) => {
        const previous = acc[acc.length - 1];
        if (!previous || Math.abs(previous.y - anchor.y) > 0.01) {
          acc.push(anchor);
        } else if (anchor.priority >= previous.priority) {
          acc[acc.length - 1] = anchor;
        }
        return acc;
      }, []);

    const boundaryTracks = Array.from({ length: clusterOrder.length + 1 }, () => ({
      ys: [] as number[],
      offsets: [] as number[],
      tangents: [] as number[]
    }));
    mergedAnchors.forEach((anchor) => {
      anchor.offsets.forEach((offset, index) => {
        boundaryTracks[index]!.ys.push(anchor.y);
        boundaryTracks[index]!.offsets.push(offset);
      });
    });
    boundaryTracks.forEach((track) => {
      track.tangents = buildSplineTangents(track.ys, track.offsets);
    });

    const boundaryPoints = Array.from({ length: clusterOrder.length + 1 }, () => [] as RibbonEdgePoint[]);
    const offsetTotals = new Map<string, { sum: number; count: number }>();
    const maxThicknessByPhase = new Map<string, number>();
    const steps = Math.max(12, Math.ceil((cluster.renderEndY - cluster.renderStartY) / CLUSTER_SAMPLE_STEP_PX));

    for (let step = 0; step <= steps; step += 1) {
      const y = cluster.renderStartY + (((cluster.renderEndY - cluster.renderStartY) * step) / steps);
      const collapseScale = collapseScaleAtY(y, params.collapseZones, collapseFactor);
      const boundaryOffsets = boundaryTracks.map((track) => {
        const offset = evalSplineInterp(track.ys, track.offsets, track.tangents, y);
        return offset * collapseScale;
      });
      boundaryOffsets.forEach((offset, index) => {
        boundaryPoints[index]!.push({
          x: centerX + offset,
          y
        });
      });
      clusterOrder.forEach((phaseId, phaseIndex) => {
        const thickness = Math.max(0, boundaryOffsets[phaseIndex + 1]! - boundaryOffsets[phaseIndex]!);
        const totals = offsetTotals.get(phaseId) ?? { sum: 0, count: 0 };
        if (thickness > 0.001) {
          totals.sum += (boundaryOffsets[phaseIndex]! + boundaryOffsets[phaseIndex + 1]!) / 2;
          totals.count += 1;
          offsetTotals.set(phaseId, totals);
        }
        maxThicknessByPhase.set(phaseId, Math.max(maxThicknessByPhase.get(phaseId) ?? 0, thickness));
      });
    }

    clusterOrder.forEach((phaseId, phaseIndex) => {
      const leftPoints = boundaryPoints[phaseIndex] ?? [];
      const rightPoints = boundaryPoints[phaseIndex + 1] ?? [];
      if ((maxThicknessByPhase.get(phaseId) ?? 0) <= 0.2) return;
      if (leftPoints.length < 2 || rightPoints.length < 2) return;
      const d = pathForRibbonEdges(leftPoints, rightPoints);
      if (!d) return;
      const centerPoints = leftPoints.map((leftPoint, index) => ({
        x: (leftPoint.x + (rightPoints[index]?.x ?? leftPoint.x)) / 2,
        y: leftPoint.y
      }));
      const hitD = buildCenterlinePath(centerPoints);
      const totals = offsetTotals.get(phaseId) ?? { sum: 0, count: 1 };
      const bucket = clusterPathsByPhase.get(phaseId) ?? [];
      bucket.push({
        fill: {
          id: `${cluster.id}-${phaseId}`,
          phaseId,
          d,
          zIndex: totals.sum / Math.max(1, totals.count)
        },
        hit: {
          id: `${cluster.id}-${phaseId}-hit`,
          phaseId,
          d: hitD,
          strokeWidth: BAND_THICKNESS_PX + 12
        }
      });
      clusterPathsByPhase.set(phaseId, bucket);
    });
  });

  phaseIds.forEach((phaseId) => {
    const runs: Array<{ startY: number; endY: number; startSliceIndex: number; endSliceIndex: number }> = [];
    let runStartIndex: number | null = null;
    for (let index = 0; index < slices.length; index += 1) {
      const hasPhase = slices[index]!.orderIds.includes(phaseId);
      if (hasPhase && runStartIndex == null) {
        runStartIndex = index;
      }
      const atLastSlice = index === slices.length - 1;
      if (runStartIndex != null && (!hasPhase || atLastSlice)) {
        const endIndex = hasPhase && atLastSlice ? index : index - 1;
        if (endIndex >= runStartIndex) {
          runs.push({
            startY: slices[runStartIndex]!.startY,
            endY: slices[endIndex]!.endY,
            startSliceIndex: runStartIndex,
            endSliceIndex: endIndex
          });
        }
        runStartIndex = null;
      }
    }

    if (!runs.length) return;

    let segmentIndex = 0;
    runs.forEach((run) => {
      const overlappingClusters = clusters
        .map((cluster) => phaseClusterSpan(cluster, phaseId))
        .filter((cluster): cluster is PhaseClusterSpan => !!cluster)
        .filter((cluster) => cluster.endSliceIndex >= run.startSliceIndex && cluster.startSliceIndex <= run.endSliceIndex)
        .sort((left, right) => left.renderStartY - right.renderStartY);
      const stableRanges: Array<{
        startY: number;
        endY: number;
        roundStart: boolean;
        roundEnd: boolean;
        touchesPrevCluster: boolean;
        touchesNextCluster: boolean;
        prevClusterRenderEndY: number | null;
        nextClusterRenderStartY: number | null;
        sampleStartSliceIndex: number;
        sampleEndSliceIndex: number;
      }> = [];
      let cursor = run.startY;
      let currentSliceStartIndex = run.startSliceIndex;
      let previousClusterRenderEndY: number | null = null;
      overlappingClusters.forEach((cluster, clusterIndex) => {
        const stableEnd = Math.min(run.endY, cluster.renderStartY + PATH_JOIN_OVERLAP_PX);
        // Stable segments should only sample slices on their own side of the cluster seam.
        // Otherwise the seam-side points inherit the neighboring transition state and create
        // false elbows/caps just outside the cluster.
        const sampleEndSliceIndex = Math.min(run.endSliceIndex, cluster.startSliceIndex);
        if (stableEnd > cursor + 0.01 && sampleEndSliceIndex >= currentSliceStartIndex) {
          stableRanges.push({
            startY: cursor,
            endY: stableEnd,
            roundStart: Math.abs(cursor - run.startY) <= 0.01,
            roundEnd: false,
            touchesPrevCluster: clusterIndex > 0,
            touchesNextCluster: true,
            prevClusterRenderEndY: previousClusterRenderEndY,
            nextClusterRenderStartY: cluster.renderStartY,
            sampleStartSliceIndex: currentSliceStartIndex,
            sampleEndSliceIndex
          });
        }
        cursor = Math.max(cursor, cluster.renderEndY - PATH_JOIN_OVERLAP_PX);
        currentSliceStartIndex = Math.max(currentSliceStartIndex, cluster.endSliceIndex);
        previousClusterRenderEndY = cluster.renderEndY;
      });
      if (cursor < run.endY - 0.01 && currentSliceStartIndex <= run.endSliceIndex) {
        stableRanges.push({
          startY: cursor,
          endY: run.endY,
          roundStart: Math.abs(cursor - run.startY) <= 0.01,
          roundEnd: true,
          touchesPrevCluster: overlappingClusters.length > 0,
          touchesNextCluster: false,
          prevClusterRenderEndY: previousClusterRenderEndY,
          nextClusterRenderStartY: null,
          sampleStartSliceIndex: currentSliceStartIndex,
          sampleEndSliceIndex: run.endSliceIndex
        });
      }

      stableRanges.forEach((range, rangeIndex) => {
        const relevantSlices = slices
          .slice(range.sampleStartSliceIndex, range.sampleEndSliceIndex + 1)
          .filter((slice) => slice.orderIds.includes(phaseId) && slice.endY > range.startY && slice.startY < range.endY);
        if (!relevantSlices.length) return;
        const phase = phases.find((item) => item.id === phaseId);
        // If a run starts or ends inside the cluster overlap cushion, the leftover "stable"
        // fragment is just seam residue already covered by the neighboring cluster geometry.
        const isTerminalSeamResidual = (range.endY - range.startY) < MIN_STABLE_SEAM_RUN_PX
          && ((range.roundStart && range.touchesNextCluster) || (range.roundEnd && range.touchesPrevCluster));
        if (isTerminalSeamResidual) return;
        const extendsToPresent = !phase?.endDate || phase.endDate >= todayDate;
        const isPresentTerminalRange = range.roundStart
          && rangeIndex === 0
          && Math.abs(run.startY - routeStartY) <= 0.01
          && extendsToPresent;
        const endCapMode = range.roundEnd && rangeIndex === stableRanges.length - 1 ? 'full' : 'none';
        const firstRelevantSlice = relevantSlices[0]!;
        const lastRelevantSlice = relevantSlices[relevantSlices.length - 1]!;
        const renderStartY = range.touchesPrevCluster
          ? Math.min(range.startY - STABLE_SEAM_COVER_PX, (range.prevClusterRenderEndY ?? range.startY) - PATH_JOIN_OVERLAP_PX)
          : range.startY;
        const renderEndY = range.touchesNextCluster
          ? Math.max(range.endY + STABLE_SEAM_COVER_PX, (range.nextClusterRenderStartY ?? range.endY) + PATH_JOIN_OVERLAP_PX)
          : range.endY;
        const sampledPoints: Array<{ x: number; y: number; offset: number }> = [];
        relevantSlices.forEach((slice) => {
          const isFirstRelevantSlice = slice === firstRelevantSlice;
          const isLastRelevantSlice = slice === lastRelevantSlice;
          const segStart = isFirstRelevantSlice && range.touchesPrevCluster
            ? renderStartY
            : Math.max(renderStartY, slice.startY);
          const segEnd = isLastRelevantSlice && range.touchesNextCluster
            ? renderEndY
            : Math.min(renderEndY, slice.endY);
          if (segEnd <= segStart + 0.01) return;
          const laneIndex = slice.orderIds.indexOf(phaseId);
          if (laneIndex === -1) return;
          const centers = getLaneCenters(slice.orderIds);
          const baseOffset = centers[laneIndex] ?? 0;
          const steps = Math.max(1, Math.ceil((segEnd - segStart) / SAMPLE_STEP_PX));
          for (let step = 0; step <= steps; step += 1) {
            const y = segStart + (((segEnd - segStart) * step) / steps);
            const scale = collapseScaleAtY(y, params.collapseZones, collapseFactor);
            sampledPoints.push({
              x: centerX + (baseOffset * scale),
              y,
              offset: baseOffset * scale
            });
          }
        });
        if (sampledPoints.length < 2) return;
        const normalized = normalizeCenterPoints(sampledPoints);
        if (isPresentTerminalRange) {
          const extension = buildLinearFadeExtension({
            start: normalized[0]!,
            lengthPx: PRESENT_FADE_EXTENSION_PX
          });
          fillPaths.push({
            id: `stable-${phaseId}-${segmentIndex}-present-fade`,
            phaseId,
            d: extension.d,
            zIndex: (normalized.reduce((sum, point) => sum + point.offset, 0) / normalized.length) + 0.001,
            gradient: {
              ...extension.gradient,
              id: `stable-${phaseId}-${segmentIndex}-present-fade-gradient`
            }
          });
          hitPaths.push({
            id: `stable-${phaseId}-${segmentIndex}-present-fade-hit`,
            phaseId,
            d: extension.hitD,
            strokeWidth: BAND_THICKNESS_PX + 12
          });
        }
        const d = buildCenterRibbonPath(
          normalized,
          isPresentTerminalRange ? false : (range.roundStart && !range.touchesPrevCluster),
          endCapMode
        );
        if (!d) return;
        fillPaths.push({
          id: `stable-${phaseId}-${segmentIndex}`,
          phaseId,
          d,
          zIndex: normalized.reduce((sum, point) => sum + point.offset, 0) / normalized.length
        });
        hitPaths.push({
          id: `stable-${phaseId}-${segmentIndex}-hit`,
          phaseId,
          d: buildCenterlinePath(normalized.map((point) => ({ x: point.x, y: point.y }))),
          strokeWidth: BAND_THICKNESS_PX + 12
        });
        segmentIndex += 1;
      });
    });

    (clusterPathsByPhase.get(phaseId) ?? []).forEach((entry) => {
      fillPaths.push(entry.fill);
      hitPaths.push(entry.hit);
    });
  });

  const model = {
    bandThickness: BAND_THICKNESS_PX,
    routeStartY,
    routeEndY,
    fillPaths: [...fillPaths].sort((left, right) => right.zIndex - left.zIndex),
    hitPaths
  } satisfies StoryRibbonModel;

  return model;
}
