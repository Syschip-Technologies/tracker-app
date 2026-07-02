# T0020 Archive Study — Serpentine Phase Pathing Notes

This note captures the archived ribbon/pathing logic from `origin/archive/serpentine-milestones-view` so the vertical My Story spine can reuse the real geometry model instead of approximating it.

Primary source:
- `origin/archive/serpentine-milestones-view:app/components/milestones/MilestonesCanvas.vue`

Supporting source:
- `origin/archive/serpentine-milestones-view:lib/domain/milestonesLayout.ts`

## 1. What the archive actually renders

The archive contains more than one ribbon renderer, but the active visible renderer is:

- neutral/default rails: `laneRailPaths`
- visible colored ribbons: `sampledVisiblePhasePaths`
- hover hit targets: `phaseHitStrokePaths`

Important:
- `phaseOverlayFillPaths` is explicitly disabled and returns `[]`.
- `phaseStrokePaths` is still useful to understand the older centerline/trim/bridge model, but it is not the source of visible colored fills anymore.

So if we want the archived result to feel correct, the real logic to port is:

1. Build a single route graph for the default track.
2. Assign stable phase order per time slice.
3. Keep a neutral baseline rail alive everywhere.
4. Render colored fixed-width phase bands by sampling that route graph.
5. Merge dense neighboring transitions into clusters so 1->2->3 and 3->2->1 read as one coherent braid rather than many elbows.

## 2. Core mental model

The archive does **not** think in terms of “draw a separate SVG path per phase from scratch.”

It thinks in terms of:

1. A canonical time route exists first.
2. Each time slice knows which phases are active during that slice.
3. Each slice gets a stable lane order, centered around the main axis.
4. The default path is always present.
5. Phases occupy part of the default path’s width.
6. When active phase membership changes at a boundary, the affected bands do not abruptly jump. Instead:
   - the neighboring straight segments are trimmed
   - a connector/transition zone is inserted
   - the continuing phase moves to its new centered lane
   - the new/ending phase grows from or collapses into the centered stack

That is the heart of the effect.

## 3. The essential invariants

These are the invariants that must survive the vertical rewrite.

### 3.1 There is always a default track

The archive uses a `DEFAULT_PIPE_ID` and keeps a baseline rail visible even when no phase is active.

```ts
const DEFAULT_PIPE_ID = '__default_pipe__';
```

For My Story this means:
- the central spine must always exist
- phase ribbons are overlays on top of that spine system
- “no active phase” is still a valid, meaningful state

### 3.2 All active phase bands have equal thickness

The archive keeps band thickness constant:

```ts
const PHASE_PIPE_HEIGHT_PX = 9;
```

A phase does not get wider because it is “more important.” The layout only changes:
- lane assignment
- lane center offset
- connector geometry

### 3.3 The active stack stays centered on the main axis

Lane centers are always computed as a centered stack:

```ts
function getLaneCenters(order: string[]) {
  const laneCount = Math.max(1, order.length);
  const stackHeight = laneCount * PHASE_PIPE_HEIGHT_PX;
  return order.map((_, index) => ((-stackHeight / 2) + (PHASE_PIPE_HEIGHT_PX / 2) + (index * PHASE_PIPE_HEIGHT_PX)));
}
```

Meaning:
- 1 phase -> centered on axis
- 2 phases -> symmetric around axis
- 3 phases -> symmetric around axis with one centered lane

This is exactly the behavior required for the vertical spine.

### 3.4 Phase order must remain stable across slices

The archive does not re-sort lanes naively on every slice. It tries to preserve previous order and minimize lane motion:

```ts
function resolveStablePhaseOrder(prev: string[], active: MilestonePhase[]) {
  const activeIds = clampPhaseIds(active.map((phase) => phase.id));
  if (activeIds.length <= 1) return activeIds;

  const kept = prev.filter((id) => activeIds.includes(id));
  const keptSet = new Set(kept);
  const added = active
    .filter((phase) => activeIds.includes(phase.id) && !keptSet.has(phase.id))
    .sort(phaseSort)
    .map((phase) => phase.id);

  const candidates = interleaveStableOrders(kept, added);
  // score candidates by how little existing phases move
}
```

Interpretation:
- existing phases should move as little as possible
- new phases are inserted in the least disruptive centered position
- default-only slices must not wipe ordering context

This is critical. Without this, overlap sequences flicker or “swap sides.”

### 3.5 Default-only slices must not reset order

The archive is explicit about this:

```ts
if (slice.activePhases.length > 0) prev = order;
```

Meaning:
- a gap with no active phase must not destroy lane memory
- otherwise the next overlap cluster can come back with arbitrary ordering

For the vertical rewrite this is still required.

## 4. How the archive constructs the time slices

The pathing starts with boundary slicing, not path drawing.

For a given time segment:
- collect all phase starts inside it
- collect all phase ends inside it
- add segment start and segment end
- sort all boundaries
- each interval between consecutive boundaries becomes a slice
- sample the midpoint of the interval to know which phases are active there

Key code:

```ts
const boundariesMs = new Set<number>();
boundariesMs.add(segment.start.getTime());
boundariesMs.add(segment.end.getTime());
phaseIntervals.value.forEach(({ start, endExclusive }) => {
  const s = start.getTime();
  const e = endExclusive.getTime();
  if (s > segment.start.getTime() && s < segment.end.getTime()) boundariesMs.add(s);
  if (e > segment.start.getTime() && e < segment.end.getTime()) boundariesMs.add(e);
});
const orderedBoundaries = [...boundariesMs].sort((a, b) => a - b);
```

This is the first essential reusable step for My Story.

## 5. Boundary declustering is part of the geometry

The archive does **not** leave tightly clustered boundaries at their literal proportional positions if that would make the transitions unreadable.

Instead it expands boundary spacing to guarantee runway:

```ts
const idealBoundaryPos = orderedFracs.map((frac) => width * frac);
const allocatedSliceWidths = allocateSliceWidths(width, idealSliceWidths, slicePhaseCounts);
```

Supporting utilities:
- `allocateSliceWidths`
- `spreadPositionsWithMinGap`
- `transitionTrimSpanPx`

This matters because the visual quality depends on it:
- if starts/ends occur very close together, literal spacing creates hard kinks
- the archive redistributes local space so the split/merge still reads as a flowing transition

For the vertical version, the exact same principle should be applied along the Y axis.

## 6. How a phase gets a lane center at a boundary

This is one of the most important functions in the entire file:

```ts
function getPhaseCenter(
  _side: 'left' | 'right',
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

  // look for nearest occupied neighbors in the union order
  // if both exist -> interpolate between them
  // if one exists -> place adjacent to it
}
```

Why this is crucial:
- at a boundary, one side may contain the phase and the other may not
- the union order includes all phases involved in the transition
- if the phase does not exist on one side, its “virtual” center is inferred from nearby occupied lanes
- this is what makes a new phase appear to grow from the correct centered stack rather than teleporting in from nowhere

Interpretation:
- start transition: phase gets a virtual center on the side where it did not yet exist
- end transition: phase gets a virtual center on the side where it no longer exists
- continuation transition: phase gets actual centers on both sides and flows between them

This function is directly portable in concept to the vertical spine.

## 7. The archive trims straight segments and bridges the gap

The archive does not let transitions overlap fully with the neighboring steady-state segments.

Instead:
- trim the end of the left slice
- trim the start of the right slice
- draw a bridge between those trimmed endpoints

Row boundary logic:

```ts
const leftTrimPx = rowEndTrimPx[rowMeta.sliceIndex] ?? 0;
const rightTrimPx = rowStartTrimPx[rowMeta.sliceIndex + 1] ?? 0;

const leftX = snapHalfPx(rowMeta.boundaryX - (dirSign * leftSpanPx));
const rightX = snapHalfPx(rowMeta.boundaryX + (dirSign * rightSpanPx));

const connector = transitionConnectorCurve({
  start: { x: leftX, y: row.centerY + PIPE_RENDER_NUDGE_PX + rowMeta.leftCenter },
  end: { x: rightX, y: row.centerY + PIPE_RENDER_NUDGE_PX + rowMeta.rightCenter },
  startTangent: tangent,
  endTangent: tangent,
  suggestedSpanPx: rowMeta.spanPx,
  compact: rowMeta.compact
});
```

That is the main split/merge mechanism.

The visual logic is:
- the stable segment stops short of the boundary
- the next stable segment starts after the boundary
- the connector owns the transition zone

This is why the archive looks authored instead of jagged.

## 8. Single-phase <-> default is a special case

The archive intentionally suppresses connector geometry when transitioning between:
- exactly one phase
- and baseline/default-only

```ts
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
```

Meaning:
- if a single phase is simply starting from or returning to the default track, the archive prefers a clean cap
- it avoids drawing a needless tiny elbow into empty baseline

This is an important refinement for the vertical implementation too.

## 9. The transition curve is centerline-first

The connector is built on the band centerline, then thickened to a ribbon.

Key function:

```ts
function transitionConnectorCurve(args: {
  start: BezierPoint;
  end: BezierPoint;
  startTangent: BezierPoint;
  endTangent: BezierPoint;
  suggestedSpanPx: number;
  compact: boolean;
}) {
  const chord = normalizeVec({ x: args.end.x - args.start.x, y: args.end.y - args.start.y });
  // tangents are reshaped to favor forward flow
  // span is chosen from travel length, dy, compactness
  return cubicFromTangents(args.start, startTangent, args.end, endTangent, spanPx);
}
```

Important points:
- transition geometry is tangent-aware
- the curve tries to keep forward travel dominant
- compact clusters get shorter connectors
- bigger lane moves get longer runway

This is much better than hand-authored `C` curves with fixed control points.

## 10. The active visible renderer uses route sampling and boundary clustering

The most advanced archive logic is in `sampledVisiblePhasePaths`.

This renderer does not only bridge one boundary at a time.

Instead it:

1. Builds a global ordered route graph (`routePieces`).
2. Detects every boundary where phase membership/order changes.
3. Builds local transition windows around those boundaries.
4. Merges nearby boundaries into a single global cluster.
5. Samples the entire clustered region.
6. Reconstructs the top and bottom edges of each phase band from sampled boundary tracks.

This is why dense sequences like `1 -> 2 -> 3 -> 2 -> 1` look braided rather than like stacked elbows.

Key structure:

```ts
type BoundaryPhaseTransition = {
  phaseId: string;
  leftIndex: number;
  rightIndex: number;
  boundaryS: number;
  startS: number;
  endS: number;
  leftPresent: boolean;
  rightPresent: boolean;
  leftCenter: number;
  rightCenter: number;
  kind: 'continuation' | 'start' | 'end';
};
```

Then boundaries are merged:

```ts
if (boundary.startS <= previous.endS + 0.01 || boundaryGap < clusterMergeThresholdPx) {
  // merge into one cluster
}
```

This cluster-based approach is the real answer for multi-phase scenarios.

## 11. Neutral rails are separate from colored ribbons

The archive renders the always-on default structure separately via `laneRailPaths`.

Important behavior:
- there are up to 3 global neutral lanes
- when fewer phases are active, those rails collapse intelligently
- the neutral rails are continuous even while colored overlays split/merge

The special case for 2 lanes:

```ts
function laneOffsetsForLaneCount(count: number) {
  const laneCount = clampNumber(Math.floor(count), 1, MAX_PHASE_PIPES);
  const centers = getLaneCenters(Array.from({ length: laneCount }, (_, index) => `lane-${index}`));
  if (laneCount === 1) return [0, 0, 0];
  if (laneCount === 2) {
    return [centers[0] ?? 0, centers[0] ?? 0, centers[1] ?? 0];
  }
  return [centers[0] ?? 0, centers[1] ?? 0, centers[2] ?? 0];
}
```

Interpretation:
- the neutral rail system is always a 3-lane scaffold
- when only 2 lanes are active, the top lane is duplicated so the bottom lane remains spatially stable

This helps continuity during `3 <-> 2` changes.

For the vertical rewrite, the main question is whether we keep:
- a true 3-rail neutral scaffold
or
- a simpler single central spine plus colored phase overlays

Given the My Story reference, a single dominant central spine plus colored ribbons likely fits better visually, but the centering and continuity principles remain valid.

## 12. What is serpentine-specific and should not be copied literally

These parts are horizontal-serpentine-specific:

- `firstHalfTurnCurve`
- `secondHalfTurnCurve`
- row flipping logic at turns
- turn seeding that reverses lane order

Examples:

```ts
if (isRowStartAfterTurn && prev.length > 1) {
  prev = [...prev].reverse();
}
```

and:

```ts
return incoming.length > 1 ? [...incoming].reverse() : incoming;
```

This exists only because the archive track snakes left-to-right, then right-to-left.

For the vertical My Story spine:
- there is no alternating row direction
- there should be no lane reversal
- the lane order should persist straight through the whole vertical route unless a transition changes it

So the vertical port should keep:
- stable order resolution
- union-order boundary centering
- trim + bridge transitions
- cluster merging

and drop:
- serpentine turn reversal logic
- row-edge arc handoff logic

## 13. What is directly portable to the vertical center spine

These pieces should survive almost unchanged in concept:

### 13.1 Phase interval slicing

- collect date boundaries
- build slices
- compute active phases per slice midpoint

### 13.2 Stable lane ordering

- preserve previous order
- insert new phases in the least disruptive position

### 13.3 Centered stack model

- lane centers are symmetric around the spine
- 1 active -> centered
- 2 active -> centered pair
- 3 active -> centered trio

### 13.4 Boundary transitions via trim + connector

- trim steady segments near the change
- bridge with a cubic centerline connector
- do not draw connector for trivial single-phase <-> default transitions

### 13.5 Clustered transition rendering

- merge nearby transition windows
- sample a whole cluster as one shape
- reconstruct ribbon edges from sampled boundary tracks

This is the most important “multi-phase correctness” mechanism.

## 14. How the vertical rewrite should reinterpret the archive

The archive route parameter increases along the serpentine path.

For My Story:
- route parameter should increase from older -> newer or newer -> older consistently
- the user requirement says the view is “today at the top and older periods below”
- therefore the canonical route should run vertically downward in screen coordinates as time moves backward

Concretely:

- replace horizontal `x` progression with vertical `y` progression
- keep the spine center fixed at `x = centerlineX`
- use lane offsets along the X axis instead of Y axis
- connectors should change lateral position across X while continuing to flow along Y

Archive mapping:

- archive steady segment:
  - changes in `x`
  - lane offset applied in `y`
- vertical steady segment:
  - changes in `y`
  - lane offset applied in `x`

Archive connector:
  - mostly horizontal travel with vertical lane shift
- vertical connector:
  - mostly vertical travel with horizontal lane shift

So the geometry model is the same after swapping the role of axes.

## 15. Practical implementation guidance for My Story

If the goal is “get phase pathing precisely right,” the safest route is:

1. Build a single vertical route graph first.
   - line pieces for straight spine segments between rows/events/section breaks
   - optional short connector pieces around event collapse zones if needed

2. Reuse the archive slice model.
   - one slice per interval between phase boundary dates
   - active phases determined at slice midpoint

3. Reuse the stable order model.
   - keep `resolveStablePhaseOrder`
   - remove row-turn reversal logic

4. Reuse `getPhaseCenter`.
   - this is the key to starts/ends joining correctly

5. Reuse trim + bridge logic.
   - but now trim along Y instead of X
   - connectors will bridge between two Y-trimmed endpoints while easing in X

6. If dense overlaps still look wrong, port the cluster sampling approach before tweaking visuals.
   - that is the archive’s real solution for complex overlaps

## 16. Minimal code excerpts worth carrying forward

### Centered lane stack

```ts
function getLaneCenters(order: string[]) {
  const laneCount = Math.max(1, order.length);
  const stackHeight = laneCount * PHASE_PIPE_HEIGHT_PX;
  return order.map((_, index) => ((-stackHeight / 2) + (PHASE_PIPE_HEIGHT_PX / 2) + (index * PHASE_PIPE_HEIGHT_PX)));
}
```

### Stable ordering

```ts
function stablePhaseIdOrder(prev: string[], active: MilestonePhase[]) {
  return resolveStablePhaseOrder(prev, active);
}
```

### Boundary center inference

```ts
function centerlineForPhaseInLayout(order: string[], activeIds: string[], phaseId: string) {
  return getPhaseCenter('left', phaseId, order, activeIds, 0);
}
```

### Transition span selection

```ts
function transitionTrimSpanPx(args: { localLenPx: number; dyPx: number; compact: boolean }) {
  const local = Math.max(0, args.localLenPx);
  if (local <= 0.01) return 0;
  const maxByLocal = Math.max(0, local * 0.48);
  if (args.compact) {
    const base = Math.max(1.3, (local * 0.26) + (Math.abs(args.dyPx) * 0.12));
    return clampNumber(base, 1.1, Math.min(4.4, maxByLocal));
  }
  const dy = Math.abs(args.dyPx);
  const base = Math.max(1.45, (dy * 0.42) + (local * 0.1) + 0.55);
  return clampNumber(base, 1.25, Math.min(9.2, maxByLocal));
}
```

### Suppress trivial default transitions

```ts
if (isSinglePhaseToDefaultTransition({ kind, leftActual, rightActual, phaseId })) continue;
```

## 17. Bottom line

The archive effect works because it is built from four strong ideas, not from ad hoc SVG paths:

1. Always-on baseline route.
2. Stable centered lane ordering per time slice.
3. Trim + bridge transitions at membership changes.
4. Clustered sampled rendering for dense overlap runs.

For T0020, if the vertical My Story spine adopts those four ideas faithfully, the phase ribbons should behave correctly in:

- 1 phase
- 1 -> 2
- 2 -> 1
- 1 -> 2 -> 3
- overlapping starts/ends close together
- long continuing phases that temporarily split and then return to center

That is the archive logic worth porting.
