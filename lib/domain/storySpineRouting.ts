import type { StoryPhase } from './story';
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

const MAX_PHASE_PIPES = 3;
const BAND_THICKNESS_PX = 9;
const SAMPLE_STEP_PX = 7;
const CLUSTER_SAMPLE_STEP_PX = 3;
const CLUSTER_MERGE_THRESHOLD_PX = BAND_THICKNESS_PX * 4;
const TRANSITION_MIN_RENDER_PX = 18;
const TRANSITION_COMPACT_MIN_PX = 4;
const STABLE_CLUSTER_OVERLAP_PX = 1.15;
const BOUNDARY_MIN_GAP_PX = Math.max(16, BAND_THICKNESS_PX * 2.1);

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

function redistributeBoundaryCenters(boundaries: BoundaryTransition[], routeStartY: number, routeEndY: number) {
  if (boundaries.length <= 1) return boundaries.map((boundary) => boundary.boundaryY);

  const centers = boundaries.map((boundary) => boundary.boundaryY);
  const minBounds = boundaries.map((boundary) => routeStartY + boundary.spanPx);
  const maxBounds = boundaries.map((boundary) => routeEndY - boundary.spanPx);

  for (let pass = 0; pass < 3; pass += 1) {
    centers[0] = clampNumber(centers[0]!, minBounds[0]!, maxBounds[0]!);
    for (let index = 1; index < centers.length; index += 1) {
      const minAllowed = Math.max(minBounds[index]!, centers[index - 1]! + BOUNDARY_MIN_GAP_PX);
      centers[index] = clampNumber(Math.max(centers[index]!, minAllowed), minAllowed, maxBounds[index]!);
    }

    centers[centers.length - 1] = clampNumber(
      centers[centers.length - 1]!,
      minBounds[minBounds.length - 1]!,
      maxBounds[maxBounds.length - 1]!
    );
    for (let index = centers.length - 2; index >= 0; index -= 1) {
      const maxAllowed = Math.min(maxBounds[index]!, centers[index + 1]! - BOUNDARY_MIN_GAP_PX);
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

function projectClusterPhaseOffsets(order: string[], phaseOffsets: Map<string, number>) {
  const activeOrder = order.filter((id) => phaseOffsets.has(id));
  if (activeOrder.length <= 1) return phaseOffsets;

  const midIndex = (activeOrder.length - 1) / 2;
  const anchorOffset = Number.isInteger(midIndex)
    ? (phaseOffsets.get(activeOrder[midIndex]!) ?? 0)
    : (((phaseOffsets.get(activeOrder[Math.floor(midIndex)]!) ?? 0) + (phaseOffsets.get(activeOrder[Math.ceil(midIndex)]!) ?? 0)) / 2);
  const base = anchorOffset - (midIndex * BAND_THICKNESS_PX);
  const projected = new Map<string, number>();
  activeOrder.forEach((id, index) => {
    projected.set(id, base + (index * BAND_THICKNESS_PX));
  });
  return projected;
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
  const radius = BAND_THICKNESS_PX * 0.45;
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
    const cornerRadius = Math.min(radius, inLen * 0.38, outLen * 0.38);
    const shouldRound = Math.abs((inUx * outUx) + (inUy * outUy)) < 0.992 && cornerRadius >= 0.75;

    if (!shouldRound) {
      const mid = { x: (current.x + next.x) / 2, y: (current.y + next.y) / 2 };
      parts.push(`Q ${current.x} ${current.y}, ${mid.x} ${mid.y}`);
      currentEnd = mid;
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
    parts.push(`Q ${current.x} ${current.y}, ${exit.x} ${exit.y}`);
    currentEnd = exit;
  }

  const last = points[points.length - 1]!;
  if (Math.hypot(last.x - currentEnd.x, last.y - currentEnd.y) > 0.01) {
    parts.push(`L ${last.x} ${last.y}`);
  }
}

function pathForRibbonEdges(leftPoints: RibbonEdgePoint[], rightPoints: RibbonEdgePoint[]) {
  if (leftPoints.length < 2 || rightPoints.length < 2) return '';
  const reversedRight = [...rightPoints].reverse();
  const parts: string[] = [];
  appendRoundedBoundary(parts, leftPoints, true);
  appendRoundedBoundary(parts, reversedRight, false);
  parts.push('Z');
  return parts.join(' ');
}

function sampleCap(center: CenterPoint, direction: 1 | -1) {
  const points: RibbonEdgePoint[] = [];
  const steps = 14;
  const halfWidth = BAND_THICKNESS_PX / 2;
  for (let index = 1; index < steps; index += 1) {
    const angle = (Math.PI * index) / steps;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    points.push({
      x: center.x + (center.nx * halfWidth * cos) + (center.tx * halfWidth * sin * direction),
      y: center.y + (center.ny * halfWidth * cos) + (center.ty * halfWidth * sin * direction)
    });
  }
  return points;
}

function buildCenterRibbonPath(points: CenterPoint[], roundStart: boolean, roundEnd: boolean) {
  if (points.length < 2) return '';
  const halfWidth = BAND_THICKNESS_PX / 2;
  const left = points.map((point) => ({
    x: point.x + (point.nx * halfWidth),
    y: point.y + (point.ny * halfWidth)
  }));
  const right = points.map((point) => ({
    x: point.x - (point.nx * halfWidth),
    y: point.y - (point.ny * halfWidth)
  }));
  const start = points[0]!;
  const end = points[points.length - 1]!;
  const startRight = right[0]!;
  const endRight = right[right.length - 1]!;
  const parts: string[] = [];
  appendRoundedBoundary(parts, left, true);
  if (roundEnd) {
    for (const point of sampleCap(end, 1)) {
      parts.push(`L ${point.x} ${point.y}`);
    }
    parts.push(`L ${endRight.x} ${endRight.y}`);
  } else {
    parts.push(`L ${endRight.x} ${endRight.y}`);
  }
  appendRoundedBoundary(parts, [...right].reverse(), false);
  if (roundStart) {
    for (const point of sampleCap(start, -1)) {
      parts.push(`L ${point.x} ${point.y}`);
    }
  } else {
    parts.push(`L ${left[0]!.x} ${left[0]!.y}`);
  }
  parts.push('Z');
  return parts.join(' ');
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
  let previousOrder: string[] = [];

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
    const orderIds = activePhases.length > 0 ? resolveStablePhaseOrder(previousOrder, activePhases) : [];
    if (activePhases.length > 0) previousOrder = orderIds;

    const startY = locateDateY(newerDate, anchors);
    const endY = locateDateY(olderDate, anchors);
    slices.push({
      id: `slice-${index}`,
      startDate: newerDate,
      endDateExclusive: utcDateToDateKey(addDaysUTC(parseDateKeyToUTC(olderDate), 1)),
      startY,
      endY,
      activePhases,
      orderIds
    });
  }

  const boundaryTransitions: BoundaryTransition[] = [];
  slices.forEach((slice, index) => {
    if (index === slices.length - 1) return;
    const next = slices[index + 1]!;
    const leftActual = slice.orderIds;
    const rightActual = next.orderIds;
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

  const adjustedBoundaryCenters = redistributeBoundaryCenters(boundaryTransitions, routeStartY, routeEndY);
  const alignedBoundaryTransitions = boundaryTransitions.map((boundary, index) => {
    const centerY = adjustedBoundaryCenters[index] ?? boundary.boundaryY;
    return {
      ...boundary,
      boundaryY: centerY,
      startY: Math.max(routeStartY, centerY - boundary.spanPx),
      endY: Math.min(routeEndY, centerY + boundary.spanPx)
    };
  });

  const clusters: GlobalCluster[] = [];
  alignedBoundaryTransitions.forEach((boundary, index) => {
    const previous = clusters[clusters.length - 1];
    if (previous && (boundary.startY <= previous.endY + 0.01 || (boundary.boundaryY - previous.boundaries[previous.boundaries.length - 1]!.boundaryY) < CLUSTER_MERGE_THRESHOLD_PX)) {
      previous.startY = Math.min(previous.startY, boundary.startY);
      previous.endY = Math.max(previous.endY, boundary.endY);
      previous.endSliceIndex = Math.max(previous.endSliceIndex, boundary.sliceIndex + 1);
      previous.order = transitionPhaseOrder(previous.order, transitionPhaseOrder(boundary.leftOrder, boundary.rightOrder));
      previous.boundaries.push(boundary);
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
    const scoredOrders = new Map<string, { order: string[]; score: number }>();
    relevantSlices.forEach((slice) => {
      if (slice.orderIds.length <= 1) return;
      const key = slice.orderIds.join('|');
      const score = Math.abs(slice.endY - slice.startY);
      const existing = scoredOrders.get(key);
      if (existing) {
        existing.score += score;
        return;
      }
      scoredOrders.set(key, { order: [...slice.orderIds], score });
    });

    const preferred = [...scoredOrders.values()].sort((left, right) => right.score - left.score)[0]?.order ?? [...cluster.order];
    const clusterOrder = [...preferred];
    cluster.order.forEach((phaseId) => {
      if (!clusterOrder.includes(phaseId)) clusterOrder.push(phaseId);
    });
    relevantSlices.forEach((slice) => {
      slice.orderIds.forEach((phaseId) => {
        if (!clusterOrder.includes(phaseId)) clusterOrder.push(phaseId);
      });
    });

    type CenterAnchor = { y: number; center: number; priority: number };
    type ClusterPhaseGeometry = {
      startY: number;
      endY: number;
      ys: number[];
      centers: number[];
      roundStart: boolean;
      roundEnd: boolean;
    };
    const centerAnchorsByPhase = new Map<string, CenterAnchor[]>();
    const pushCenterAnchor = (phaseId: string, y: number, center: number, priority: number) => {
      const list = centerAnchorsByPhase.get(phaseId) ?? [];
      list.push({ y, center, priority });
      centerAnchorsByPhase.set(phaseId, list);
    };

    const startOrder = slices[cluster.startSliceIndex]?.orderIds ?? [];
    const endOrder = slices[cluster.endSliceIndex]?.orderIds ?? [];
    const startCenters = new Map(startOrder.map((id, index) => [id, getLaneCenters(startOrder)[index] ?? 0]));
    const endCenters = new Map(endOrder.map((id, index) => [id, getLaneCenters(endOrder)[index] ?? 0]));

    const stableAnchorMinLenPx = BAND_THICKNESS_PX * 3.25;
    const phaseGeometry = new Map<string, ClusterPhaseGeometry>();
    clusterOrder.forEach((phaseId) => {
      let startY = Number.POSITIVE_INFINITY;
      let endY = Number.NEGATIVE_INFINITY;

      if (startOrder.includes(phaseId)) {
        startY = Math.min(startY, cluster.renderStartY);
        endY = Math.max(endY, cluster.renderStartY);
        pushCenterAnchor(phaseId, cluster.renderStartY, startCenters.get(phaseId) ?? 0, 1);
      }

      if (endOrder.includes(phaseId)) {
        startY = Math.min(startY, cluster.renderEndY);
        endY = Math.max(endY, cluster.renderEndY);
        pushCenterAnchor(phaseId, cluster.renderEndY, endCenters.get(phaseId) ?? 0, 1);
      }

      relevantSlices.forEach((slice) => {
        if (!slice.orderIds.includes(phaseId)) return;
        const segStart = Math.max(cluster.renderStartY, slice.startY);
        const segEnd = Math.min(cluster.renderEndY, slice.endY);
        if (segEnd <= segStart + 0.01) return;
        startY = Math.min(startY, segStart);
        endY = Math.max(endY, segEnd);
        if (segEnd - segStart < stableAnchorMinLenPx) return;
        const laneIndex = slice.orderIds.indexOf(phaseId);
        const centers = getLaneCenters(slice.orderIds);
        pushCenterAnchor(phaseId, (segStart + segEnd) / 2, centers[laneIndex] ?? 0, 2);
      });

      cluster.boundaries.forEach((boundary) => {
        const transition = boundary.transitions.find((entry) => entry.phaseId === phaseId);
        if (!transition) return;
        startY = Math.min(startY, transition.kind === 'start' ? boundary.startY : boundary.startY);
        endY = Math.max(endY, transition.kind === 'end' ? boundary.endY : boundary.endY);
        pushCenterAnchor(phaseId, boundary.boundaryY, (transition.leftCenter + transition.rightCenter) / 2, 4);
      });

      if (!Number.isFinite(startY) || !Number.isFinite(endY) || endY <= startY + 0.01) return;

      const anchors = (centerAnchorsByPhase.get(phaseId) ?? [])
        .sort((left, right) => left.y - right.y || right.priority - left.priority)
        .reduce<CenterAnchor[]>((acc, anchor) => {
          const previous = acc[acc.length - 1];
          if (!previous || Math.abs(previous.y - anchor.y) > 0.01) {
            acc.push(anchor);
          } else if (anchor.priority > previous.priority) {
            acc[acc.length - 1] = anchor;
          }
          return acc;
        }, []);
      if (!anchors.length) return;

      if (Math.abs(anchors[0]!.y - startY) > 0.01) {
        const fallbackCenter = anchors[0]!.center;
        anchors.unshift({ y: startY, center: fallbackCenter, priority: 0 });
      }
      if (Math.abs(anchors[anchors.length - 1]!.y - endY) > 0.01) {
        const fallbackCenter = anchors[anchors.length - 1]!.center;
        anchors.push({ y: endY, center: fallbackCenter, priority: 0 });
      }

      phaseGeometry.set(phaseId, {
        startY,
        endY,
        ys: anchors.map((anchor) => anchor.y),
        centers: anchors.map((anchor) => anchor.center),
        roundStart: !startOrder.includes(phaseId),
        roundEnd: !endOrder.includes(phaseId)
      });
    });

    const sampledPointsByPhase = new Map<string, {
      points: Array<{ x: number; y: number; offset: number }>;
      sum: number;
      count: number;
    }>();
    clusterOrder.forEach((phaseId) => {
      if (!phaseGeometry.has(phaseId)) return;
      sampledPointsByPhase.set(phaseId, {
        points: [],
        sum: 0,
        count: 0
      });
    });

    const steps = Math.max(12, Math.ceil((cluster.renderEndY - cluster.renderStartY) / CLUSTER_SAMPLE_STEP_PX));
    for (let step = 0; step <= steps; step += 1) {
      const y = cluster.renderStartY + (((cluster.renderEndY - cluster.renderStartY) * step) / steps);
      const rawOffsets = new Map<string, number>();
      phaseGeometry.forEach((geometry, phaseId) => {
        if (y < geometry.startY - 0.01 || y > geometry.endY + 0.01) return;
        rawOffsets.set(phaseId, evalBoundedInterp(geometry.ys, geometry.centers, y));
      });
      if (!rawOffsets.size) continue;

      const projectedOffsets = projectClusterPhaseOffsets(clusterOrder, rawOffsets);
      projectedOffsets.forEach((offset, phaseId) => {
        const entry = sampledPointsByPhase.get(phaseId);
        if (!entry) return;
        entry.points.push({
          x: centerX + offset,
          y,
          offset
        });
        entry.sum += offset;
        entry.count += 1;
      });
    }

    sampledPointsByPhase.forEach((entry, phaseId) => {
      const geometry = phaseGeometry.get(phaseId);
      if (!geometry) return;
      if (entry.points.length < 2) return;
      const normalized = normalizeCenterPoints(entry.points);
      const d = buildCenterRibbonPath(normalized, geometry.roundStart, geometry.roundEnd);
      if (!d) return;
      const hitD = buildCenterlinePath(normalized.map((point) => ({ x: point.x, y: point.y })));
      const bucket = clusterPathsByPhase.get(phaseId) ?? [];
      bucket.push({
        fill: {
          id: `${cluster.id}-${phaseId}`,
          phaseId,
          d,
          zIndex: entry.sum / Math.max(1, entry.count)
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
      const overlappingClusters = clusters.filter((cluster) => cluster.renderEndY > run.startY + 0.01 && cluster.renderStartY < run.endY - 0.01);
      const stableRanges: Array<{ startY: number; endY: number; roundStart: boolean; roundEnd: boolean }> = [];
      let cursor = run.startY;
      overlappingClusters.forEach((cluster) => {
        const stableEnd = Math.min(run.endY, cluster.renderStartY);
        if (stableEnd > cursor + 0.01) {
          stableRanges.push({
            startY: cursor,
            endY: stableEnd,
            roundStart: Math.abs(cursor - run.startY) <= 0.01,
            roundEnd: false
          });
        }
        cursor = Math.max(cursor, cluster.renderEndY);
      });
      if (cursor < run.endY - 0.01) {
        stableRanges.push({
          startY: cursor,
          endY: run.endY,
          roundStart: Math.abs(cursor - run.startY) <= 0.01,
          roundEnd: true
        });
      }

      stableRanges.forEach((range, rangeIndex) => {
        const relevantSlices = slices.filter((slice) => slice.orderIds.includes(phaseId) && slice.endY > range.startY && slice.startY < range.endY);
        if (!relevantSlices.length) return;
        const sampledPoints: Array<{ x: number; y: number; offset: number }> = [];
        relevantSlices.forEach((slice) => {
          const segStart = Math.max(range.startY, slice.startY);
          const segEnd = Math.min(range.endY, slice.endY);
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
        const d = buildCenterRibbonPath(
          normalized,
          range.roundStart,
          range.roundEnd && rangeIndex === stableRanges.length - 1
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

  return {
    bandThickness: BAND_THICKNESS_PX,
    routeStartY,
    routeEndY,
    fillPaths: [...fillPaths].sort((left, right) => right.zIndex - left.zIndex),
    hitPaths
  } satisfies StoryRibbonModel;
}
