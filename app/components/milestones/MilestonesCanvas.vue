<script setup lang="ts">
import type { ComponentPublicInstance } from 'vue';
import {
  getMilestoneEventLabel,
  type MilestoneEvent,
  type MilestoneEventMediaItem,
  type MilestonePhase,
  type MilestonePlan
} from '~~/lib/domain/milestones';
import { parseDateKeyToUTC, utcDateToDateKey } from '~~/lib/domain/milestonesLayout';

const props = defineProps<{
  birthDate: string;
  lifespanYears: number;
  timeZone: string | null;
  phases: MilestonePhase[];
  events: MilestoneEvent[];
  plans: MilestonePlan[];
  hoveredPhaseId: string | null;
  hoveredMonthKey: string | null;
}>();

const emit = defineEmits<{
  'hover-phase': [id: string | null];
  'hover-month': [key: string | null];
  'select-month': [payload: { monthKey: string; year: number; month: number; defaultEventDate: string }];
  'create-phase': [defaultStartDate: string];
  'create-event': [defaultDate: string];
  'create-plan': [defaultTargetDate: string | null];
  'edit-phase': [id: string];
  'edit-event': [id: string];
  'edit-plan': [id: string];
}>();

type TimelineYearState = 'empty' | 'expanded';
type TimelineYear = {
  id: string;
  year: number;
  startMonth: number;
  endMonth: number;
};
type PhaseBoundary = {
  phase: MilestonePhase;
  kind: 'start' | 'end';
  month: number;
};
type EventPillLayout = {
  id: string;
  event: MilestoneEvent;
  label: string;
  width: number;
  left: number;
};
type MonthSlotLayout = {
  id: string;
  month: number;
  key: string;
  label: string;
  left: number;
  width: number;
  centerX: number;
  isVisible: boolean;
  hasEvents: boolean;
  hasBoundary: boolean;
  events: MilestoneEvent[];
  pills: EventPillLayout[];
  activePhases: MilestonePhase[];
};
type FlowSlice = {
  id: string;
  rowIndex: number;
  direction: 'ltr' | 'rtl';
  startMs: number;
  endMs: number;
  left: number;
  right: number;
  centerY: number;
  activePhases: MilestonePhase[];
};
type YearVisual = {
  yearData: TimelineYear;
  state: TimelineYearState;
  rowIndex: number;
  direction: 'ltr' | 'rtl';
  top: number;
  centerY: number;
  segmentStartMs: number;
  segmentEndMs: number;
  xStart: number;
  xEnd: number;
  width: number;
  age: number;
  events: MilestoneEvent[];
  boundaries: PhaseBoundary[];
  activePhases: MilestonePhase[];
  capsulePhase: MilestonePhase | null;
  monthSlots: MonthSlotLayout[];
  visibleMonths: MonthSlotLayout[];
  slices: FlowSlice[];
  emptyTickX: number | null;
  tickPipeCount: number;
  capsuleTop: number | null;
  capsuleHeight: number | null;
};
type YearDraft = {
  yearData: TimelineYear;
  state: TimelineYearState;
  events: MilestoneEvent[];
  boundaries: PhaseBoundary[];
  eventGroups: Map<number, MilestoneEvent[]>;
  activePhases: MilestonePhase[];
  capsulePhase: MilestonePhase | null;
  unitSpan: number;
  nominalWidth: number;
};
type RowVisual = {
  id: string;
  rowIndex: number;
  direction: 'ltr' | 'rtl';
  top: number;
  centerY: number;
  items: YearVisual[];
};
type PhaseStrokePath = {
  id: string;
  phaseId: string;
  phaseTitle: string;
  layer: CenterlinePrimitiveLayer;
  d: string;
  stroke: string;
  strokeWidth: number;
  interactive: boolean;
  zIndex: number;
  tooltipX: number;
  tooltipY: number;
};
type CenterlineGeometry = {
  kind: 'line';
  startX: number;
  endX: number;
  centerY: number;
} | {
  kind: 'cubic';
  curve: CubicBezier;
};
type CenterlinePrimitiveLayer = 'under' | 'main' | 'overlay';
type CenterlinePrimitive = {
  id: string;
  layer: CenterlinePrimitiveLayer;
  geometry: CenterlineGeometry;
};
type PhaseFillPath = {
  id: string;
  phaseId: string;
  layer: CenterlinePrimitiveLayer;
  d: string;
  fill: string;
};
type GroupedPhaseFillPath = {
  id: string;
  phaseId: string;
  layer: CenterlinePrimitiveLayer;
  d: string;
  fill: string;
};
type RoutePieceBase = {
  id: string;
  routeStart: number;
  routeEnd: number;
  orderIds: string[];
  rowIndex: number;
  direction: 'ltr' | 'rtl';
};
type RouteLinePiece = RoutePieceBase & {
  kind: 'line';
  start: BezierPoint;
  end: BezierPoint;
};
type RouteCurvePiece = RoutePieceBase & {
  kind: 'curve';
  curve: CubicBezier;
};
type RoutePiece = RouteLinePiece | RouteCurvePiece;
type SampledVisiblePhasePath = {
  id: string;
  phaseId: string;
  phaseTitle: string;
  d: string;
  fill: string;
  zIndex: number;
};
type PhaseTooltip = {
  phaseId: string;
  title: string;
  x: number;
  y: number;
};
type CapsuleRibbonRect = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
};
type CapsuleRibbonTransition = {
  id: string;
  d: string;
  fill: string;
};
type CapsuleRibbonVisual = {
  id: string;
  clipId: string;
  clipX: number;
  clipY: number;
  clipWidth: number;
  clipHeight: number;
  clipRadius: number;
  rects: CapsuleRibbonRect[];
  transitions: CapsuleRibbonTransition[];
};
type MediaHoverState = {
  eventId: string;
  x: number;
  y: number;
  activeIndex: number;
};

const GUTTER_PX = 4;
const ROW_HEIGHT_PX = 96;
const ROW_GAP_PX = 16;
const ROW_PITCH_PX = ROW_HEIGHT_PX + ROW_GAP_PX;
const TURN_RADIUS_PX = ROW_PITCH_PX / 2;
const CANVAS_TOP_PAD_PX = 18;
const CANVAS_BOTTOM_PAD_PX = 18;
const YEAR_TICK_WIDTH_PX = 5;
const YEAR_TICK_EXTRA_PX = 15;
const EMPTY_YEAR_BASE_WIDTH_PX = 62;
// Fixed inter-tick unit. Canvas resizing should add/remove whole units, not stretch this value.
const INTERTICK_PX = EMPTY_YEAR_BASE_WIDTH_PX;
const CAPSULE_HEIGHT_PX = 72;
const CAPSULE_RADIUS_PX = 16;
const CAPSULE_PADDING_X_PX = 14;
const MONTH_SLOT_GAP_PX = 10;
const MONTH_GROUP_PADDING_X_PX = 10;
const MONTH_LABEL_CHAR_PX = 7;
const EVENT_PILL_CHAR_PX = 7.3;
const EVENT_PILL_MIN_WIDTH_PX = 76;
const EVENT_PILL_MAX_WIDTH_PX = 156;
const EVENT_PILL_GAP_PX = 8;
const EVENT_GROUP_MIN_WIDTH_PX = 56;
const EXPANDED_MIN_WIDTH_PX = 140;
const MAX_PHASE_PIPES = 3;
// Stripe thickness. A 50% increase helps readability; for odd values we apply a small
// render nudge so the 3-stripe stack doesn't AA into looking uneven.
const PHASE_PIPE_HEIGHT_PX = 9;
const PHASE_PIPE_GAP_PX = 0;
// Phase overlays use square caps so arc/linear joins remain visually continuous.
// (The neutral rail underneath can remain rounded.)
const PHASE_OVERLAY_LINECAP: 'butt' | 'round' = 'butt';
// SVG round caps extend by half the stroke width. We trim centerlines by this amount at
// true phase boundaries so rounded ends land exactly on the boundary without overshooting.
const PHASE_CAP_INSET_PX = PHASE_PIPE_HEIGHT_PX / 2;
const PHASE_PIPE_TRANSITION_PX = 18;
// When a phase starts/ends, its band interval collapses to a line at the merge boundary.
// Collapsing to an exact zero thickness produces AA seams and tiny gaps during 3->2 merges,
// especially when the ending band disappears before the continuing bands fully re-center.
const PHASE_TRANSITION_EPS_THICKNESS_PX = 1.2;
// For start/end transitions, extend slightly into the “other side” of the trim span so the
// disappearing/appearing band visually merges instead of stopping exactly at the boundary.
// Use the full opposite-side trim-span so ending/starting bands persist until the
// continuing lanes finish their re-centering. This avoids a short “hole” where the
// Legacy overlap constants are intentionally zeroed. Transition geometry should meet
// deterministically at the same boundary point rather than depending on patch inflation.
const PHASE_TRANSITION_TAIL_FRACTION = 0.42;
// Slight overlap between connectors and their neighboring straight segments prevents AA seams.
// Overlap transition bridges slightly into neighboring straight/arc segments so subpath layering
// doesn't leave 1px "pinholes" at joins (especially noticeable in 1->3->1 clusters).
const PHASE_TRANSITION_SEAM_OVERLAP_PX = 0.95;
const PHASE_TRANSITION_SEAL_OVERLAP_PX = 0;
// Colored overlays can show a hairline background seam where adjacent bands only just touch.
// Paint them slightly wider than the neutral rail and rely on the rail mask to clip overflow.
const PHASE_COLOR_OVERDRAW_PX = 1.1;
const PHASE_COLOR_MASK_OVERDRAW_PX = 1.1;
const PHASE_TRANSITION_MIN_RENDER_PX = 18;
const PHASE_INLINE_FRAGMENT_MIN_PX = 8;
// Allow rendering connectors even for tight clustered boundaries; the trim logic clamps and
// the segment loops already scale trims to avoid negative spans.
const PHASE_TRANSITION_COMPACT_MIN_PX = 4;
// When multiple phase boundaries happen within a few days, their ideal positions land on ~1px.
// We slightly expand those internal boundary positions so split/merge transitions have enough
// horizontal “runway” to look like a flowing curve rather than a pipe elbow.
// Use a min gap closer to the transition "runway" size, so clustered boundaries (1->2->3 within
// a few days) still get enough horizontal span for a visibly smooth split/merge.
const PHASE_BOUNDARY_MIN_GAP_PX = Math.max(
  PHASE_PIPE_TRANSITION_PX * 0.8,
  PHASE_PIPE_HEIGHT_PX * 1.4,
  12
);
const PHASE_SLICE_BASE_MIN_PX = 7;
const PHASE_SLICE_DENSE_BONUS_PX = 5;
const HOVERCARD_WIDTH_PX = 224;
const EVENT_PILL_BORDER = 'rgba(71, 85, 105, 0.28)';
const EVENT_PILL_BG = 'rgba(255, 255, 255, 0.94)';
const EVENT_PILL_TEXT = '#102032';
const YEAR_MARKER_DEFAULT = 'rgba(63, 68, 79, 0.84)';
const TRACK_EDGE_SAFE_INSET_PX = GUTTER_PX + Math.ceil(PHASE_PIPE_HEIGHT_PX / 2);
const DEFAULT_PIPE_ID = '__default_pipe__';
// Baseline “time” track: keep it close to the background but visible enough to avoid reading as gaps.
const DEFAULT_PIPE_STROKE = 'color-mix(in srgb, var(--ui-bg) 84%, var(--ui-text) 16%)';
const DEFAULT_CAPSULE_TRACK = 'color-mix(in srgb, var(--ui-bg) 82%, var(--ui-text) 18%)';
const CAPSULE_BAND_TRANSITION_PX = 6;
const TURN_SAFE_RADIUS_PX = TURN_RADIUS_PX + PHASE_PIPE_HEIGHT_PX;
// For odd pipe thicknesses, some stripe stacks will land on half-pixels. A small nudge helps
// keep the 3-stripe case crisp and avoids the “middle stripe looks smaller” AA artifact.
const PIPE_RENDER_NUDGE_PX = PHASE_PIPE_HEIGHT_PX % 2 === 1 ? 0.5 : 0;

const viewportEl = ref<HTMLElement | null>(null);
const innerEl = ref<HTMLElement | null>(null);
const currentYearEl = ref<HTMLElement | null>(null);
const canvasWidthPx = ref(0);
const didAutoScrollToCurrentRow = ref(false);

const birthDt = computed(() => parseDateKeyToUTC(props.birthDate));
const birthYear = computed(() => birthDt.value.getUTCFullYear());
const birthMonth = computed(() => birthDt.value.getUTCMonth() + 1);

const lifespanYearsClamped = computed(() => {
  return Math.max(1, Math.min(120, Math.round(props.lifespanYears || 80)));
});

const endDateKey = computed(() => {
  const next = new Date(birthDt.value.getTime());
  next.setUTCFullYear(next.getUTCFullYear() + lifespanYearsClamped.value);
  return utcDateToDateKey(next);
});
const endDt = computed(() => parseDateKeyToUTC(endDateKey.value));
const endYear = computed(() => endDt.value.getUTCFullYear());
const endMonth = computed(() => endDt.value.getUTCMonth() + 1);

const monthShortFormatter = new Intl.DateTimeFormat(undefined, { month: 'short' });
const monthLongFormatter = new Intl.DateTimeFormat(undefined, { month: 'long' });

const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;
const monthStartDateKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}-01`;
const monthEndDateKey = (year: number, month: number) => {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
};
const clampNumber = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const phaseSort = (left: MilestonePhase, right: MilestonePhase) => {
  if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
  if (left.startDate !== right.startDate) return left.startDate.localeCompare(right.startDate);
  return left.title.localeCompare(right.title);
};
const eventSort = (left: MilestoneEvent, right: MilestoneEvent) => {
  if (left.eventDate !== right.eventDate) return left.eventDate.localeCompare(right.eventDate);
  return left.title.localeCompare(right.title);
};
const estimateTextWidth = (text: string, charWidth: number, basePadding = 0) => {
  return Math.ceil((text.length * charWidth) + basePadding);
};
const withCacheVersion = (url: string, version: string) => {
  if (!version) return url;
  const tag = encodeURIComponent(version);
  return url.includes('?') ? `${url}&v=${tag}` : `${url}?v=${tag}`;
};
const formatMonthShort = (year: number, month: number) => monthShortFormatter.format(new Date(Date.UTC(year, month - 1, 1)));
const formatMonthLong = (year: number, month: number) => monthLongFormatter.format(new Date(Date.UTC(year, month - 1, 1)));
const colorCssVar = (key: string | null | undefined) => {
  const safe = (key || 'emerald').toLowerCase().replace(/[^a-z0-9-]/g, '');
  return `--ui-color-${safe}-500`;
};
const phaseColorValue = (colorKey: string | null | undefined) => {
  const fallbackByKey: Record<string, string> = {
    neutral: 'rgb(100, 116, 139)',
    slate: 'rgb(100, 116, 139)',
    gray: 'rgb(107, 114, 128)',
    zinc: 'rgb(113, 113, 122)',
    stone: 'rgb(120, 113, 108)',
    red: 'rgb(239, 68, 68)',
    rose: 'rgb(244, 63, 94)',
    orange: 'rgb(249, 115, 22)',
    amber: 'rgb(245, 158, 11)',
    yellow: 'rgb(234, 179, 8)',
    lime: 'rgb(132, 204, 22)',
    green: 'rgb(34, 197, 94)',
    emerald: 'rgb(16, 185, 129)',
    teal: 'rgb(20, 184, 166)',
    cyan: 'rgb(6, 182, 212)',
    sky: 'rgb(14, 165, 233)',
    blue: 'rgb(59, 130, 246)',
    indigo: 'rgb(99, 102, 241)',
    violet: 'rgb(139, 92, 246)',
    purple: 'rgb(168, 85, 247)',
    fuchsia: 'rgb(217, 70, 239)',
    pink: 'rgb(236, 72, 153)'
  };
  const safe = (colorKey || 'emerald').toLowerCase().replace(/[^a-z0-9-]/g, '');
  const fallback = fallbackByKey[safe] ?? 'rgb(16, 185, 129)';
  return `var(${colorCssVar(safe)}, ${fallback})`;
};
const phaseFill = (phase: MilestonePhase, activeId: string | null) => {
  const base = phaseColorValue(phase.colorKey);
  if (activeId && activeId !== phase.id) {
    return `color-mix(in srgb, ${base} 72%, white 28%)`;
  }
  return base;
};

const years = computed<TimelineYear[]>(() => {
  const result: TimelineYear[] = [];
  for (let year = birthYear.value; year <= endYear.value; year += 1) {
    result.push({
      id: `year-${year}`,
      year,
      startMonth: year === birthYear.value ? birthMonth.value : 1,
      endMonth: year === endYear.value ? endMonth.value : 12
    });
  }
  return result;
});

const frameWidthPx = computed(() => {
  const measured = canvasWidthPx.value > 0 ? canvasWidthPx.value : 980;
  return Math.max(640, measured);
});
const rawFlowStartX = computed(() => TRACK_EDGE_SAFE_INSET_PX + TURN_SAFE_RADIUS_PX);
const rawFlowEndX = computed(() => frameWidthPx.value - TRACK_EDGE_SAFE_INSET_PX - TURN_SAFE_RADIUS_PX);
const rawUsableFlowWidthPx = computed(() => rawFlowEndX.value - rawFlowStartX.value);
const rowUnitCapacity = computed(() => Math.max(6, Math.floor(rawUsableFlowWidthPx.value / INTERTICK_PX)));
const snappedUsableFlowWidthPx = computed(() => rowUnitCapacity.value * INTERTICK_PX);
const flowStartX = computed(() => rawFlowStartX.value + Math.max(0, (rawUsableFlowWidthPx.value - snappedUsableFlowWidthPx.value) / 2));
const flowEndX = computed(() => flowStartX.value + snappedUsableFlowWidthPx.value);
const usableFlowWidthPx = computed(() => flowEndX.value - flowStartX.value);
const baseYearWidthPx = computed(() => INTERTICK_PX);

const rowEventMap = computed(() => {
  const map = new Map<number, MilestoneEvent[]>();
  for (const event of props.events ?? []) {
    const year = parseDateKeyToUTC(event.eventDate).getUTCFullYear();
    const bucket = map.get(year) ?? [];
    bucket.push(event);
    map.set(year, bucket);
  }
  for (const bucket of map.values()) {
    bucket.sort(eventSort);
  }
  return map;
});

const rowBoundaryMap = computed(() => {
  const map = new Map<number, PhaseBoundary[]>();
  for (const phase of props.phases ?? []) {
    const startDt = parseDateKeyToUTC(phase.startDate);
    const startYearLocal = startDt.getUTCFullYear();
    const startMonthLocal = startDt.getUTCMonth() + 1;
    const startBucket = map.get(startYearLocal) ?? [];
    startBucket.push({ phase, kind: 'start', month: startMonthLocal });
    map.set(startYearLocal, startBucket);

    if (phase.endDate) {
      const endDtLocal = parseDateKeyToUTC(phase.endDate);
      const endYearLocal = endDtLocal.getUTCFullYear();
      const endMonthLocal = endDtLocal.getUTCMonth() + 1;
      const endBucket = map.get(endYearLocal) ?? [];
      endBucket.push({ phase, kind: 'end', month: endMonthLocal });
      map.set(endYearLocal, endBucket);
    }
  }
  for (const bucket of map.values()) {
    bucket.sort((left, right) => {
      if (left.month !== right.month) return left.month - right.month;
      const phaseOrder = phaseSort(left.phase, right.phase);
      if (phaseOrder !== 0) return phaseOrder;
      return left.kind.localeCompare(right.kind);
    });
  }
  return map;
});

const phaseById = computed(() => new Map((props.phases ?? []).map((phase) => [phase.id, phase])));
const phaseIntervals = computed(() => {
  return (props.phases ?? []).map((phase) => ({
    phase,
    start: parseDateKeyToUTC(phase.startDate),
    endExclusive: phaseEndExclusive(phase)
  }));
});

function activePhasesAt(dt: Date) {
  const t = dt.getTime();
  return clampPhasesForSegment(
    phaseIntervals.value
      .filter((entry) => entry.start.getTime() <= t && t < entry.endExclusive.getTime())
      .map((entry) => entry.phase)
  );
}

const activePhasesAfterTickByYear = computed(() => {
  const yearMap = new Map<number, MilestonePhase[]>();
  for (const yearData of years.value) {
    const activeForYear = [...(props.phases ?? [])]
      .filter((phase) => {
        const start = parseDateKeyToUTC(phase.startDate);
        const startYear = start.getUTCFullYear();

        const end = parseDateKeyToUTC(phase.endDate ?? endDateKey.value);
        const endYear = end.getUTCFullYear();
        const endsAtYearTick = end.getUTCMonth() === 0 && end.getUTCDate() === 1;

        // Snap phases to year ticks for ribbon rendering:
        // - startYear is inclusive
        // - endYear is exclusive if the stored end date is Jan 1 (already on a tick),
        //   otherwise we treat it as active through that calendar year.
        let endYearExclusive = endsAtYearTick ? endYear : (endYear + 1);
        if (endYearExclusive <= startYear) endYearExclusive = startYear + 1;

        // Active on the segment after tick(yearData.year) up until the next year's tick.
        return yearData.year >= startYear && yearData.year < endYearExclusive;
      })
      .sort(phaseSort)
      .slice(0, MAX_PHASE_PIPES);
    yearMap.set(yearData.year, activeForYear);
  }
  return yearMap;
});

const eventGroupsByYear = computed(() => {
  const map = new Map<number, Map<number, MilestoneEvent[]>>();
  for (const yearData of years.value) {
    const yearEvents = rowEventMap.value.get(yearData.year) ?? [];
    const grouped = new Map<number, MilestoneEvent[]>();
    for (const event of yearEvents) {
      const month = parseDateKeyToUTC(event.eventDate).getUTCMonth() + 1;
      const bucket = grouped.get(month) ?? [];
      bucket.push(event);
      grouped.set(month, bucket);
    }
    for (const bucket of grouped.values()) {
      bucket.sort(eventSort);
    }
    map.set(yearData.year, grouped);
  }
  return map;
});

const activePhaseFocusId = computed(() => props.hoveredPhaseId ?? phaseTooltip.value?.phaseId ?? null);

function phaseForEvent(event: MilestoneEvent) {
  if (!event.phaseId) return null;
  return phaseById.value.get(event.phaseId) ?? null;
}

function attributedPhaseForYear(events: MilestoneEvent[], activePhases: MilestonePhase[]) {
  const linked = new Map<string, { phase: MilestonePhase; count: number }>();
  events.forEach((event) => {
    const phase = phaseForEvent(event);
    if (!phase) return;
    const current = linked.get(phase.id);
    linked.set(phase.id, { phase, count: (current?.count ?? 0) + 1 });
  });
  const ranked = [...linked.values()].sort((left, right) => {
    if (left.count !== right.count) return right.count - left.count;
    return phaseSort(left.phase, right.phase);
  });
  return ranked[0]?.phase ?? activePhases[0] ?? null;
}

function capsuleFillForPipeId(pipeId: string) {
  if (pipeId === DEFAULT_PIPE_ID) return DEFAULT_CAPSULE_TRACK;
  const phase = phaseById.value.get(pipeId);
  return phase ? phaseColorValue(phase.colorKey) : DEFAULT_CAPSULE_TRACK;
}

function getLaneCenters(order: string[]) {
  const laneCount = Math.max(1, order.length);
  const stackHeight = laneCount * PHASE_PIPE_HEIGHT_PX;
  return order.map((_, index) => ((-stackHeight / 2) + (PHASE_PIPE_HEIGHT_PX / 2) + (index * PHASE_PIPE_HEIGHT_PX)));
}

function pipeOffsets(count: number) {
  const laneCount = Math.max(1, count);
  return getLaneCenters(Array.from({ length: laneCount }, (_, index) => `lane-${index}`));
}

function clampPhaseIds(ids: string[]) {
  return ids.slice(0, MAX_PHASE_PIPES);
}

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

  // When a phase starts or ends against a single-lane side, it should split from / merge into
  // that single centerline rather than appearing from a ghost outer lane. This is the pill-exit
  // case where the blue start and green end need to mirror the continuing blue transition.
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
  if (beforeCenter != null) return beforeCenter + PHASE_PIPE_HEIGHT_PX;
  if (afterCenter != null) return afterCenter - PHASE_PIPE_HEIGHT_PX;
  return boundaryAnchor;
}

function centerlineForPhaseInLayout(order: string[], activeIds: string[], phaseId: string) {
  return getPhaseCenter('left', phaseId, order, activeIds, 0);
}

function pipeSpanPx(count: number) {
  const clamped = Math.max(1, Math.min(MAX_PHASE_PIPES, Math.floor(count || 0)));
  return (clamped * PHASE_PIPE_HEIGHT_PX) + (Math.max(0, clamped - 1) * PHASE_PIPE_GAP_PX);
}

function tickPipeCountForSlices(beforeCount: number, afterCount: number) {
  return Math.max(1, Math.min(MAX_PHASE_PIPES, Math.max(beforeCount, afterCount)));
}

function tickHeightPxForVisual(visual: YearVisual) {
  return pipeSpanPx(visual.tickPipeCount) + YEAR_TICK_EXTRA_PX;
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

function resolveStablePhaseOrder(prev: string[], active: MilestonePhase[]) {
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

function stablePhaseIdOrder(prev: string[], active: MilestonePhase[]) {
  return resolveStablePhaseOrder(prev, active);
}

function addDaysUTC(date: Date, days: number) {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function spreadPositionsWithMinGap(
  positions: number[],
  minGapPx: number,
  startPx: number,
  endPx: number
) {
  if (positions.length <= 2) return positions;
  if (!Number.isFinite(minGapPx) || minGapPx <= 0) return positions;
  const out = [...positions];
  out[0] = startPx;
  out[out.length - 1] = endPx;
  // Forward pass: enforce increasing positions with min gap.
  for (let i = 1; i < out.length; i += 1) {
    out[i] = Math.max(out[i] ?? 0, (out[i - 1] ?? startPx) + minGapPx);
  }
  // Backward pass: pull back so we still end at the fixed endpoint.
  out[out.length - 1] = endPx;
  for (let i = out.length - 2; i >= 0; i -= 1) {
    out[i] = Math.min(out[i] ?? startPx, (out[i + 1] ?? endPx) - minGapPx);
  }
  // Re-enforce start and monotonicity (in case backward pass moved the start).
  out[0] = startPx;
  for (let i = 1; i < out.length; i += 1) {
    out[i] = Math.max(out[i] ?? 0, (out[i - 1] ?? startPx) + minGapPx);
  }
  for (let i = 0; i < out.length; i += 1) {
    out[i] = clampNumber(out[i] ?? 0, startPx, endPx);
  }
  return out;
}

function allocateSliceWidths(
  totalWidthPx: number,
  idealWidthsPx: number[],
  phaseCounts: number[]
) {
  if (idealWidthsPx.length === 0) return [] as number[];
  if (totalWidthPx <= 0) return idealWidthsPx.map(() => 0);

  const minWidths = phaseCounts.map((count) => {
    const clamped = Math.max(0, Math.min(MAX_PHASE_PIPES, Math.floor(count || 0)));
    return PHASE_SLICE_BASE_MIN_PX + (Math.max(0, clamped - 1) * PHASE_SLICE_DENSE_BONUS_PX);
  });

  let widths = [...minWidths];
  const minSum = widths.reduce((sum, current) => sum + current, 0);
  if (minSum > totalWidthPx) {
    const scale = totalWidthPx / Math.max(1, minSum);
    widths = widths.map((width) => Math.max(2, width * scale));
  }

  let allocated = widths.reduce((sum, current) => sum + current, 0);
  let remaining = Math.max(0, totalWidthPx - allocated);
  if (remaining <= 0.01) return widths;

  const growthWeights = idealWidthsPx.map((ideal, index) => Math.max(0.1, ideal - widths[index]!));
  const weightSum = growthWeights.reduce((sum, current) => sum + current, 0);
  if (weightSum <= 0.01) {
    const evenShare = remaining / widths.length;
    return widths.map((width) => width + evenShare);
  }

  return widths.map((width, index) => {
    const share = (growthWeights[index]! / weightSum) * remaining;
    return width + share;
  });
}

function yearSegmentBounds(yearData: TimelineYear) {
  const start = yearData.year === birthYear.value ? birthDt.value : new Date(Date.UTC(yearData.year, 0, 1));
  const end = yearData.year === endYear.value ? endDt.value : new Date(Date.UTC(yearData.year + 1, 0, 1));
  return { start, end };
}

function clampPhasesForSegment(phases: MilestonePhase[]) {
  return phases.sort(phaseSort).slice(0, MAX_PHASE_PIPES);
}

function phaseEndExclusive(phase: MilestonePhase) {
  if (!phase.endDate) return endDt.value;
  const end = parseDateKeyToUTC(phase.endDate);
  // Treat stored end date as inclusive (user picked a day), so we render through that day.
  return addDaysUTC(end, 1);
}

function buildLocalFlowSlicesForYear(args: {
  yearData: TimelineYear;
  rowIndex: number;
  direction: 'ltr' | 'rtl';
  centerY: number;
  xStart: number;
  xEnd: number;
  width: number;
}) {
  const { yearData, rowIndex, direction, centerY, xStart, xEnd, width } = args;
  const segment = yearSegmentBounds(yearData);
  const segmentDuration = Math.max(1, segment.end.getTime() - segment.start.getTime());
  const xAtPos = (posPx: number) => {
    const clamped = clampNumber(posPx, 0, Math.max(0, width));
    return direction === 'ltr'
      ? (xStart + clamped)
      : (xEnd - clamped);
  };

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
  const orderedFracs = orderedBoundaries.map((ms) => clampNumber((ms - segment.start.getTime()) / segmentDuration, 0, 1));

  const slicePhaseCounts = orderedBoundaries.slice(0, -1).map((startMs, index) => {
    const endMs = orderedBoundaries[index + 1]!;
    const mid = new Date(Math.floor((startMs + endMs) / 2));
    return activePhasesAt(mid).length;
  });

  // Convert boundaries to ideal pixel offsets within the year span, then expand tightly clustered
  // boundaries (e.g. multiple starts within a week) so we have enough runway to draw smooth
  // 1->2->3 split/merge transitions instead of jagged elbows.
  const idealBoundaryPos = orderedFracs.map((frac) => width * frac);
  let boundaryPos = idealBoundaryPos;
  if (width > 0 && orderedBoundaries.length > 1) {
    const idealSliceWidths = orderedBoundaries.slice(0, -1).map((_, index) => {
      return Math.max(0, (idealBoundaryPos[index + 1] ?? 0) - (idealBoundaryPos[index] ?? 0));
    });
    const allocatedSliceWidths = allocateSliceWidths(width, idealSliceWidths, slicePhaseCounts);
    const redistributed = [0];
    let cursor = 0;
    allocatedSliceWidths.forEach((sliceWidth) => {
      cursor += sliceWidth;
      redistributed.push(cursor);
    });
    boundaryPos = redistributed.map((value) => clampNumber(value, 0, width));
  }
  const slices: FlowSlice[] = [];
  for (let i = 0; i < orderedBoundaries.length - 1; i += 1) {
    const startMs = orderedBoundaries[i]!;
    const endMs = orderedBoundaries[i + 1]!;
    if (endMs <= startMs) continue;
    const mid = new Date(Math.floor((startMs + endMs) / 2));
    const activePhases = activePhasesAt(mid);
    // Always keep even tiny slices so short phases remain visible.
    // We suppress *transition geometry* for ultra-short spans later, but we still paint the span.
    const x0 = xAtPos(boundaryPos[i] ?? 0);
    const x1 = xAtPos(boundaryPos[i + 1] ?? 0);
    slices.push({
      id: `${yearData.id}-slice-${i}`,
      rowIndex,
      direction,
      startMs,
      endMs,
      left: Math.min(x0, x1),
      right: Math.max(x0, x1),
      centerY,
      activePhases
    });
  }

  const afterTickPhases = activePhasesAt(new Date(segment.start.getTime() + Math.min(60_000, segmentDuration / 10)));
  const beforeTickPhases = activePhasesAt(new Date(segment.start.getTime() - 60_000));
  const tickPipeCount = tickPipeCountForSlices(beforeTickPhases.length, afterTickPhases.length);
  const activePhases = activePhasesAt(new Date(Math.floor((segment.start.getTime() + segment.end.getTime()) / 2)));
  const leadingTickX = snapHalfPx(xAtPos(0));

  return { slices, tickPipeCount, activePhases, leadingTickX, segment };
}

function buildRowFlowSlicesForYear(args: {
  yearData: TimelineYear;
  rowIndex: number;
  direction: 'ltr' | 'rtl';
  centerY: number;
  // Unit-space placement within the current row (progressive in flow direction).
  rowUnitStart: number;
  rowUnitSpan: number;
  rowUnitCapacity: number;
}) {
  const { yearData, rowIndex, direction, centerY, rowUnitStart, rowUnitSpan, rowUnitCapacity } = args;
  const segment = yearSegmentBounds(yearData);
  const segmentDuration = Math.max(1, segment.end.getTime() - segment.start.getTime());

  // Row-normalized progress in [0,1] (in flow direction), then converted to x at the very end.
  const rowT0 = rowUnitCapacity > 0 ? (rowUnitStart / rowUnitCapacity) : 0;
  const rowT1 = rowUnitCapacity > 0 ? ((rowUnitStart + rowUnitSpan) / rowUnitCapacity) : 0;
  const rowSpanPx = usableFlowWidthPx.value;
  const rowStartX = direction === 'ltr' ? flowStartX.value : flowEndX.value;
  const dirSign = direction === 'ltr' ? 1 : -1;
  const xAtRowT = (t: number) => rowStartX + (dirSign * (t * rowSpanPx));

  const localWidthPx = Math.max(0, rowUnitSpan * INTERTICK_PX);
  const xStart = xAtRowT(rowT0);
  const xEnd = xAtRowT(rowT1);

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
  const orderedFracs = orderedBoundaries.map((ms) => clampNumber((ms - segment.start.getTime()) / segmentDuration, 0, 1));

  const slicePhaseCounts = orderedBoundaries.slice(0, -1).map((startMs, index) => {
    const endMs = orderedBoundaries[index + 1]!;
    const mid = new Date(Math.floor((startMs + endMs) / 2));
    return activePhasesAt(mid).length;
  });

  // Local positions within the year span (in px), then (optionally) de-cluster them for
  // dense boundary runs. Converted to row progress t and finally to x.
  const idealBoundaryPos = orderedFracs.map((frac) => localWidthPx * frac);
  let boundaryPos = idealBoundaryPos;
  if (localWidthPx > 0 && orderedBoundaries.length > 1) {
    const idealSliceWidths = orderedBoundaries.slice(0, -1).map((_, index) => {
      return Math.max(0, (idealBoundaryPos[index + 1] ?? 0) - (idealBoundaryPos[index] ?? 0));
    });
    const allocatedSliceWidths = allocateSliceWidths(localWidthPx, idealSliceWidths, slicePhaseCounts);
    const redistributed = [0];
    let cursor = 0;
    allocatedSliceWidths.forEach((sliceWidth) => {
      cursor += sliceWidth;
      redistributed.push(cursor);
    });
    boundaryPos = redistributed.map((value) => clampNumber(value, 0, localWidthPx));
  }
  const slices: FlowSlice[] = [];
  for (let i = 0; i < orderedBoundaries.length - 1; i += 1) {
    const startMs = orderedBoundaries[i]!;
    const endMs = orderedBoundaries[i + 1]!;
    if (endMs <= startMs) continue;
    const mid = new Date(Math.floor((startMs + endMs) / 2));
    const activePhases = activePhasesAt(mid);
    const p0 = clampNumber((boundaryPos[i] ?? 0) / Math.max(1, localWidthPx), 0, 1);
    const p1 = clampNumber((boundaryPos[i + 1] ?? 0) / Math.max(1, localWidthPx), 0, 1);
    const t0 = rowT0 + ((rowT1 - rowT0) * p0);
    const t1 = rowT0 + ((rowT1 - rowT0) * p1);
    const x0 = xAtRowT(t0);
    const x1 = xAtRowT(t1);
    slices.push({
      id: `${yearData.id}-slice-${i}`,
      rowIndex,
      direction,
      startMs,
      endMs,
      left: Math.min(x0, x1),
      right: Math.max(x0, x1),
      centerY,
      activePhases
    });
  }

  const afterTickPhases = activePhasesAt(new Date(segment.start.getTime() + Math.min(60_000, segmentDuration / 10)));
  const beforeTickPhases = activePhasesAt(new Date(segment.start.getTime() - 60_000));
  const tickPipeCount = tickPipeCountForSlices(beforeTickPhases.length, afterTickPhases.length);
  const activePhases = activePhasesAt(new Date(Math.floor((segment.start.getTime() + segment.end.getTime()) / 2)));
  const leadingTickX = snapHalfPx(xAtRowT(rowT0));

  return {
    slices,
    tickPipeCount,
    activePhases,
    leadingTickX,
    segment,
    xStart: Math.min(xStart, xEnd),
    xEnd: Math.max(xStart, xEnd),
    width: Math.abs(xEnd - xStart)
  };
}

const yearDrafts = computed<YearDraft[]>(() => {
  return years.value.map((yearData) => {
    const events = [...(rowEventMap.value.get(yearData.year) ?? [])];
    const boundaries = [...(rowBoundaryMap.value.get(yearData.year) ?? [])];
    const eventGroups = new Map(eventGroupsByYear.value.get(yearData.year) ?? []);
    const segment = yearSegmentBounds(yearData);
    const mid = new Date(Math.floor((segment.start.getTime() + segment.end.getTime()) / 2));
    const activePhases = activePhasesAt(mid);
    const visibleMonths = [...eventGroups.keys()]
      .filter((month) => month >= yearData.startMonth && month <= yearData.endMonth)
      .sort((left, right) => left - right);
    // Expanded years are event-driven only. Phase boundaries change the ribbon inside the year,
    // but they do not promote an otherwise empty year into a capsule.
    const state: TimelineYearState = visibleMonths.length > 0 ? 'expanded' : 'empty';
    const capsulePhase = attributedPhaseForYear(events, activePhases);

    if (state === 'empty') {
      // Empty years are always exactly 1 inter-tick unit wide.
      // Even when many phase boundaries occur within a year, we render them by compressing
      // transition geometry inside the fixed year span rather than expanding the year width.
      const unitCount = 1;
      return {
        yearData,
        state,
        events,
        boundaries,
        eventGroups,
        activePhases,
        capsulePhase,
        unitSpan: unitCount,
        nominalWidth: unitCount * INTERTICK_PX
      };
    }

    let targetWidth = CAPSULE_PADDING_X_PX * 2;
    visibleMonths.forEach((month, monthIndex) => {
      const label = formatMonthShort(yearData.year, month);
      const monthEvents = [...(eventGroups.get(month) ?? [])];
      const pillWidths = monthEvents.map((event) => {
        const labelText = getMilestoneEventLabel(event);
        return clampNumber(estimateTextWidth(labelText, EVENT_PILL_CHAR_PX, 26), EVENT_PILL_MIN_WIDTH_PX, EVENT_PILL_MAX_WIDTH_PX);
      });
      const pillRowWidth = pillWidths.length
        ? pillWidths.reduce((sum, current) => sum + current, 0) + (Math.max(0, pillWidths.length - 1) * EVENT_PILL_GAP_PX)
        : 0;
      const labelWidth = estimateTextWidth(label, MONTH_LABEL_CHAR_PX, 4);
      const slotWidth = Math.max(EVENT_GROUP_MIN_WIDTH_PX, Math.max(pillRowWidth, labelWidth) + (MONTH_GROUP_PADDING_X_PX * 2));
      targetWidth += slotWidth;
      if (monthIndex < visibleMonths.length - 1) targetWidth += MONTH_SLOT_GAP_PX;
    });
    const unitCount = Math.min(rowUnitCapacity.value, Math.max(1, Math.ceil(targetWidth / INTERTICK_PX)));

    return {
      yearData,
      state,
      events,
      boundaries,
      eventGroups,
      activePhases,
      capsulePhase,
      unitSpan: unitCount,
      nominalWidth: unitCount * INTERTICK_PX
    };
  });
});

type PackedDraftRow = {
  items: YearDraft[];
  unitSpan: number;
  nominalWidth: number;
  boundaryTickDraft: YearDraft | null;
  turnYearDraft: YearDraft | null;
};

const packedDraftRows = computed<PackedDraftRow[]>(() => {
  const drafts = yearDrafts.value;
  const capUnits = rowUnitCapacity.value;
  const rows: PackedDraftRow[] = [];

  let index = 0;
  while (index < drafts.length) {
    const items: YearDraft[] = [];
    let units = 0;
    let width = 0;

    while (index < drafts.length) {
      const draft = drafts[index]!;
      const nextUnits = units + draft.unitSpan;
      if (items.length > 0 && nextUnits > capUnits) break;
      items.push(draft);
      units = nextUnits;
      width += draft.nominalWidth;
      index += 1;
    }

    // Turn model:
    // - If we have enough remaining years to render another row, dedicate:
    //   1) a boundary tick year (empty-only) that sits on the row edge (width=0, not consuming row units)
    //   2) a turn year that lives at the arc midpoint (not consuming row units)
    //
    // Critical: the serpentine track must stay continuous when the canvas width changes.
    // Row packing changes on resize, so the "next year" at a row boundary can shift. If the
    // next year is not empty, we should backtrack the row break until we land on an empty
    // boundary year rather than dropping the entire turn (which breaks the path).
    let boundaryTickDraft: YearDraft | null = null;
    let turnYearDraft: YearDraft | null = null;

    // Require: boundary + turn + at least one year for the next row.
    if (index + 2 < drafts.length) {
      // Ensure the boundary candidate is an empty year. If it isn't, move the row break
      // backwards until it is (or until the row would become empty).
      while (index + 2 < drafts.length && items.length > 1) {
        const boundaryCandidate = drafts[index]!;
        if (boundaryCandidate.state === 'empty') break;
        const removed = items.pop();
        if (!removed) break;
        index -= 1;
        units -= removed.unitSpan;
        width -= removed.nominalWidth;
      }

      const boundaryCandidate = drafts[index]!;
      const turnCandidate = drafts[index + 1]!;
      // Boundary tick year must be a "no events" year so we don't hide an event capsule by
      // collapsing it to a 0-width tick at the row edge. Note: some empty years are widened
      // (unitSpan > 1) to provide extra runway for dense phase boundaries. When such a year
      // lands on a row turn (more likely after a resize), we still need a deterministic turn
      // to keep the serpentine track continuous. Collapsing that year to the boundary tick is
      // acceptable here because the turn arc provides the full 1-year time span.
      if (boundaryCandidate.state === 'empty') {
        boundaryTickDraft = boundaryCandidate;
        turnYearDraft = turnCandidate;
        index += 2;
      }
    }

    rows.push({
      items,
      unitSpan: units,
      nominalWidth: width,
      boundaryTickDraft,
      turnYearDraft
    });
  }

  return rows;
});

const turnYearDraftByRowIndex = computed(() => {
  const out = new Map<number, YearDraft>();
  packedDraftRows.value.forEach((row, rowIndex) => {
    if (row.turnYearDraft) out.set(rowIndex, row.turnYearDraft);
  });
  return out;
});

const packedRows = computed<RowVisual[]>(() => {
  return packedDraftRows.value.map((bucket, rowIndex) => {
    const direction: 'ltr' | 'rtl' = rowIndex % 2 === 0 ? 'ltr' : 'rtl';
    const top = CANVAS_TOP_PAD_PX + (rowIndex * ROW_PITCH_PX);
    const centerY = top + (ROW_HEIGHT_PX / 2);
    const items: YearVisual[] = [];
    const unitsTotal = rowUnitCapacity.value;
    let cursorUnits = 0;

    for (const [itemIndex, draft] of bucket.items.entries()) {
      const unitStart = cursorUnits;
      cursorUnits += draft.unitSpan;
      const age = draft.yearData.year - birthYear.value;

      const built = buildRowFlowSlicesForYear({
        yearData: draft.yearData,
        rowIndex,
        direction,
        centerY,
        rowUnitStart: unitStart,
        rowUnitSpan: draft.unitSpan,
        rowUnitCapacity: unitsTotal
      });
      const { slices, tickPipeCount, activePhases, leadingTickX, segment, xStart, xEnd, width } = built;

      if (draft.state === 'empty') {
        items.push({
          yearData: draft.yearData,
          state: 'empty',
          rowIndex,
          direction,
          top,
          centerY,
          segmentStartMs: segment.start.getTime(),
          segmentEndMs: segment.end.getTime(),
          xStart,
          xEnd,
          width,
          age,
          events: draft.events,
          boundaries: draft.boundaries,
          activePhases,
          capsulePhase: null,
          monthSlots: [],
          visibleMonths: [],
          slices,
          emptyTickX: leadingTickX,
          tickPipeCount,
          capsuleTop: null,
          capsuleHeight: null
        });
        continue;
      }

      const visibleOrder = [...draft.eventGroups.keys()]
        .filter((month) => month >= draft.yearData.startMonth && month <= draft.yearData.endMonth)
        .sort((left, right) => direction === 'ltr' ? left - right : right - left);
      const capsuleTop = centerY - (CAPSULE_HEIGHT_PX / 2);
      const monthSlots: MonthSlotLayout[] = [];
      const rawSlots = visibleOrder.map((month) => {
        const events = [...(draft.eventGroups.get(month) ?? [])];
        const label = formatMonthShort(draft.yearData.year, month);
        const pillWidths = events.map((event) => {
          const labelText = getMilestoneEventLabel(event);
          return clampNumber(estimateTextWidth(labelText, EVENT_PILL_CHAR_PX, 26), EVENT_PILL_MIN_WIDTH_PX, EVENT_PILL_MAX_WIDTH_PX);
        });
        const pillRowWidth = pillWidths.reduce((sum, current) => sum + current, 0) + (Math.max(0, pillWidths.length - 1) * EVENT_PILL_GAP_PX);
        const labelWidth = estimateTextWidth(label, MONTH_LABEL_CHAR_PX, 4);
        const slotWidth = Math.max(EVENT_GROUP_MIN_WIDTH_PX, Math.max(pillRowWidth, labelWidth) + (MONTH_GROUP_PADDING_X_PX * 2));
        return { month, label, events, pillWidths, slotWidth, pillRowWidth };
      });
      const rawWidth = rawSlots.reduce((sum, slot) => sum + slot.slotWidth, 0);
      const availableWidth = Math.max(0, width - (CAPSULE_PADDING_X_PX * 2));
      const gapCount = Math.max(0, rawSlots.length - 1);
      const gapWidth = gapCount > 0 ? Math.max(MONTH_SLOT_GAP_PX, (availableWidth - rawWidth) / gapCount) : 0;
      const filledWidth = rawWidth + (gapCount * gapWidth);
      let slotCursor = xStart + CAPSULE_PADDING_X_PX + Math.max(0, (availableWidth - filledWidth) / 2);

      rawSlots.forEach((slot) => {
        const pills: EventPillLayout[] = [];
        const leftStart = slotCursor + ((slot.slotWidth - slot.pillRowWidth) / 2);
        let pillCursor = leftStart;
        slot.events.forEach((event, index) => {
          const pillWidth = slot.pillWidths[index] ?? EVENT_PILL_MIN_WIDTH_PX;
          pills.push({
            id: `${event.id}-pill`,
            event,
            label: getMilestoneEventLabel(event),
            width: pillWidth,
            left: pillCursor
          });
          pillCursor += pillWidth + EVENT_PILL_GAP_PX;
        });

        const centerX = slotCursor + (slot.slotWidth / 2);
        monthSlots.push({
          id: `${draft.yearData.id}-month-${slot.month}`,
          month: slot.month,
          key: monthKey(draft.yearData.year, slot.month),
          label: slot.label,
          left: slotCursor,
          width: slot.slotWidth,
          centerX,
          isVisible: slot.events.length > 0,
          hasEvents: slot.events.length > 0,
          hasBoundary: false,
          events: slot.events,
          pills,
          activePhases
        });
        slotCursor += slot.slotWidth + gapWidth;
      });

      items.push({
        yearData: draft.yearData,
        state: 'expanded',
        rowIndex,
        direction,
        top,
        centerY,
        segmentStartMs: segment.start.getTime(),
        segmentEndMs: segment.end.getTime(),
        xStart,
        xEnd,
        width,
        age,
        events: draft.events,
        boundaries: draft.boundaries,
        activePhases,
        capsulePhase: draft.capsulePhase,
        monthSlots,
        visibleMonths: monthSlots.filter((slot) => slot.isVisible),
        slices,
        emptyTickX: leadingTickX,
        tickPipeCount,
        capsuleTop,
        capsuleHeight: CAPSULE_HEIGHT_PX
      });
    }

    if (bucket.boundaryTickDraft) {
      const boundaryDraft = bucket.boundaryTickDraft;
      const age = boundaryDraft.yearData.year - birthYear.value;
      const built = buildRowFlowSlicesForYear({
        yearData: boundaryDraft.yearData,
        rowIndex,
        direction,
        centerY,
        rowUnitStart: unitsTotal,
        rowUnitSpan: 0,
        rowUnitCapacity: unitsTotal
      });
      const { slices, tickPipeCount, activePhases, leadingTickX, segment } = built;
      const boundaryX = leadingTickX;
      items.push({
        yearData: boundaryDraft.yearData,
        state: 'empty',
        rowIndex,
        direction,
        top,
        centerY,
        segmentStartMs: segment.start.getTime(),
        segmentEndMs: segment.end.getTime(),
        xStart: boundaryX,
        xEnd: boundaryX,
        width: 0,
        age,
        events: boundaryDraft.events,
        boundaries: boundaryDraft.boundaries,
        activePhases,
        capsulePhase: null,
        monthSlots: [],
        visibleMonths: [],
        slices,
        emptyTickX: leadingTickX,
        tickPipeCount,
        capsuleTop: null,
        capsuleHeight: null
      });
    }

    return {
      id: `row-${rowIndex}`,
      rowIndex,
      direction,
      top,
      centerY,
      items
    };
  });
});

const yearVisuals = computed(() => packedRows.value.flatMap((row) => row.items));

function buildExpandedMonthSlots(args: {
  draft: YearDraft;
  direction: 'ltr' | 'rtl';
  xStart: number;
  width: number;
  activePhases: MilestonePhase[];
}) {
  const { draft, direction, xStart, width, activePhases } = args;
  const visibleOrder = [...draft.eventGroups.keys()]
    .filter((month) => month >= draft.yearData.startMonth && month <= draft.yearData.endMonth)
    .sort((left, right) => direction === 'ltr' ? left - right : right - left);

  const monthSlots: MonthSlotLayout[] = [];
  const rawSlots = visibleOrder.map((month) => {
    const events = [...(draft.eventGroups.get(month) ?? [])];
    const label = formatMonthShort(draft.yearData.year, month);
    const pillWidths = events.map((event) => {
      const labelText = getMilestoneEventLabel(event);
      return clampNumber(estimateTextWidth(labelText, EVENT_PILL_CHAR_PX, 26), EVENT_PILL_MIN_WIDTH_PX, EVENT_PILL_MAX_WIDTH_PX);
    });
    const pillRowWidth = pillWidths.reduce((sum, current) => sum + current, 0) + (Math.max(0, pillWidths.length - 1) * EVENT_PILL_GAP_PX);
    const labelWidth = estimateTextWidth(label, MONTH_LABEL_CHAR_PX, 4);
    const slotWidth = Math.max(EVENT_GROUP_MIN_WIDTH_PX, Math.max(pillRowWidth, labelWidth) + (MONTH_GROUP_PADDING_X_PX * 2));
    return { month, label, events, pillWidths, slotWidth, pillRowWidth };
  });

  const rawWidth = rawSlots.reduce((sum, slot) => sum + slot.slotWidth, 0);
  const availableWidth = Math.max(0, width - (CAPSULE_PADDING_X_PX * 2));
  const gapCount = Math.max(0, rawSlots.length - 1);
  const gapWidth = gapCount > 0 ? Math.max(MONTH_SLOT_GAP_PX, (availableWidth - rawWidth) / gapCount) : 0;
  const filledWidth = rawWidth + (gapCount * gapWidth);
  let slotCursor = xStart + CAPSULE_PADDING_X_PX + Math.max(0, (availableWidth - filledWidth) / 2);

  rawSlots.forEach((slot) => {
    const pills: EventPillLayout[] = [];
    const leftStart = slotCursor + ((slot.slotWidth - slot.pillRowWidth) / 2);
    let pillCursor = leftStart;
    slot.events.forEach((event, index) => {
      const pillWidth = slot.pillWidths[index] ?? EVENT_PILL_MIN_WIDTH_PX;
      pills.push({
        id: `${event.id}-pill`,
        event,
        label: getMilestoneEventLabel(event),
        width: pillWidth,
        left: pillCursor
      });
      pillCursor += pillWidth + EVENT_PILL_GAP_PX;
    });

    const centerX = slotCursor + (slot.slotWidth / 2);
    monthSlots.push({
      id: `${draft.yearData.id}-month-${slot.month}`,
      month: slot.month,
      key: monthKey(draft.yearData.year, slot.month),
      label: slot.label,
      left: slotCursor,
      width: slot.slotWidth,
      centerX,
      isVisible: slot.events.length > 0,
      hasEvents: slot.events.length > 0,
      hasBoundary: false,
      events: slot.events,
      pills,
      activePhases
    });
    slotCursor += slot.slotWidth + gapWidth;
  });

  return { monthSlots, visibleMonths: monthSlots.filter((slot) => slot.isVisible) };
}

const turnYearVisuals = computed<YearVisual[]>(() => {
  const out: YearVisual[] = [];
  for (const [rowIndex, draft] of turnYearDraftByRowIndex.value.entries()) {
    const row = packedRows.value[rowIndex];
    const nextRow = packedRows.value[rowIndex + 1];
    if (!row || !nextRow) continue;

    const direction = row.direction;
    const endX = direction === 'ltr' ? flowEndX.value : flowStartX.value;
    const bulgeSign = direction === 'ltr' ? 1 : -1;

    // Keep arc midpoint constant (independent of canvas width). The outer curve is defined
    // by the row pitch, so the apex is always TURN_RADIUS_PX away from the row edge.
    const centerX = endX + (bulgeSign * TURN_RADIUS_PX);
    const centerY = (row.centerY + nextRow.centerY) / 2;

    const width = draft.nominalWidth;
    // Keep the arc capsule centered, but clamp only within the same track-safe inset used by the
    // rest of the serpentine geometry. Avoid clamping against the raw frame edge, which can
    // introduce width-dependent drift/discontinuities when sidebars change.
    const unclampedXStart = centerX - (width / 2);
    const minX = TRACK_EDGE_SAFE_INSET_PX;
    const maxX = Math.max(minX, frameWidthPx.value - TRACK_EDGE_SAFE_INSET_PX - width);
    const xStart = snapHalfPx(clampNumber(unclampedXStart, minX, maxX));
    const xEnd = xStart + width;
    const top = Math.round(centerY - (ROW_HEIGHT_PX / 2));

    const age = draft.yearData.year - birthYear.value;
    const built = buildLocalFlowSlicesForYear({
      yearData: draft.yearData,
      rowIndex,
      direction,
      centerY,
      xStart,
      xEnd,
      width
    });
    const tickPipeCount = built.tickPipeCount;
    const activePhases = built.activePhases;
    const segmentStartMs = built.segment.start.getTime();
    const segmentEndMs = built.segment.end.getTime();

    if (draft.state === 'empty') {
      out.push({
        yearData: draft.yearData,
        state: 'empty',
        rowIndex,
        direction,
        top,
        centerY,
        segmentStartMs,
        segmentEndMs,
        xStart,
        xEnd,
        width,
        age,
        events: draft.events,
        boundaries: draft.boundaries,
        activePhases,
        capsulePhase: null,
        monthSlots: [],
        visibleMonths: [],
        slices: built.slices,
        emptyTickX: snapHalfPx(centerX),
        tickPipeCount,
        capsuleTop: null,
        capsuleHeight: null
      });
      continue;
    }

    const capsuleTop = Math.round(centerY - (CAPSULE_HEIGHT_PX / 2));
    const expandedBuilt = buildExpandedMonthSlots({ draft, direction, xStart, width, activePhases });
    out.push({
      yearData: draft.yearData,
      state: 'expanded',
      rowIndex,
      direction,
      top,
      centerY,
      segmentStartMs,
      segmentEndMs,
      xStart,
      xEnd,
      width,
      age,
      events: draft.events,
      boundaries: draft.boundaries,
      activePhases,
      capsulePhase: draft.capsulePhase,
      monthSlots: expandedBuilt.monthSlots,
      visibleMonths: expandedBuilt.visibleMonths,
      slices: built.slices,
      emptyTickX: null,
      tickPipeCount,
      capsuleTop,
      capsuleHeight: CAPSULE_HEIGHT_PX
    });
  }
  return out;
});

const turnYearVisualByRowIndex = computed(() => new Map(turnYearVisuals.value.map((visual) => [visual.rowIndex, visual])));

const canvasHeightPx = computed(() => {
  if (!packedRows.value.length) return 0;
  const lastRow = packedRows.value[packedRows.value.length - 1]!;
  return Math.ceil(lastRow.top + ROW_HEIGHT_PX + CANVAS_BOTTOM_PAD_PX);
});

const rowSlices = computed(() => {
  return packedRows.value.map((row) => {
    const slices = row.items.flatMap((item) => item.slices);
    const ordered = row.direction === 'ltr'
      ? [...slices].sort((left, right) => left.left - right.left)
      : [...slices].sort((left, right) => right.right - left.right);
    return { row, slices: ordered };
  });
});

const slicePipeOrderById = computed(() => {
  const out = new Map<string, string[]>();
  let prev: string[] = [];
  rowSlices.value.forEach(({ row, slices }) => {
    const isRowStartAfterTurn = row.rowIndex > 0;
    if (isRowStartAfterTurn && prev.length > 1) {
      // Twist: across serpentine turns, the stripe stack reverses so top becomes bottom.
      prev = [...prev].reverse();
    }
    slices.forEach((slice) => {
      let order = slice.activePhases.length > 0
        ? stablePhaseIdOrder(prev, slice.activePhases)
        : [DEFAULT_PIPE_ID];

      out.set(slice.id, order);
      // Default-only slices (no active phases) should not wipe ordering context. If they do,
      // turns that land on an "empty" boundary slice can lose their lane orientation and the
      // arc->linear ordering becomes arbitrary.
      if (slice.activePhases.length > 0) prev = order;
    });
  });
  return out;
});

function pipeIdsForSlice(slice: FlowSlice) {
  return slicePipeOrderById.value.get(slice.id) ?? [DEFAULT_PIPE_ID];
}

function phaseCenterYForSlice(row: RowVisual, slice: FlowSlice, phaseId: string) {
  const ids = pipeIdsForSlice(slice);
  const index = ids.indexOf(phaseId);
  if (index === -1) return null;
  const offsets = pipeOffsets(ids.length);
  return row.centerY + PIPE_RENDER_NUDGE_PX + (offsets[index] ?? 0);
}

const turnPipeIdsByRowIndex = computed(() => {
  const out = new Map<number, string[]>();
  for (let rowIndex = 0; rowIndex < rowSlices.value.length - 1; rowIndex += 1) {
    const nextRowSlices = rowSlices.value[rowIndex + 1]?.slices ?? null;
    // Use the slice that touches the next-row start edge (the segment that the arc connects into).
    // `rowSlices` is already ordered by flow direction, so this is always the first entry.
    const incomingSlice = nextRowSlices?.[0] ?? null;
    if (!incomingSlice) continue;
    out.set(rowIndex, clampPhaseIds(pipeIdsForSlice(incomingSlice)));
  }
  return out;
});

function transitionWidthPx(current: FlowSlice, next: FlowSlice) {
  const currentWidth = Math.abs(current.right - current.left);
  const nextWidth = Math.abs(next.right - next.left);
  const max = Math.max(6, Math.min(PHASE_PIPE_TRANSITION_PX, currentWidth * 0.45, nextWidth * 0.45));
  return Math.floor(max);
}

function transitionSpanPx(current: FlowSlice, next: FlowSlice) {
  const base = transitionWidthPx(current, next);
  // Use an average runway so 1->2 and 2->1 transitions remain symmetric when slice widths swap.
  // Using `min()` makes one side of a symmetric change look "compact" purely due to neighbor width.
  const local = (Math.abs(current.right - current.left) + Math.abs(next.right - next.left)) / 2;
  // Keep transitions long enough to read as a flowing curve (not a hard elbow), but still
  // bounded so short slices aren't dominated by the transition styling.
  return Math.max(1.15, Math.min(base * 0.88, local * 0.36));
}

function clampBoundarySpanPx(spanPx: number, availablePx: number, reservePx = 0.35) {
  if (availablePx <= 0) return 0;
  return Math.max(0, Math.min(spanPx, Math.max(0, availablePx - reservePx)));
}

function transitionTrimSpanPx(args: { localLenPx: number; dyPx: number; compact: boolean }) {
  const local = Math.max(0, args.localLenPx);
  if (local <= 0.01) return 0;
  const maxByLocal = Math.max(0, local * 0.48);
  if (args.compact) {
    // Keep compact transitions visibly smooth, but shorten the runway so tight 2->3 / 3->2
    // clusters do not collapse into one swollen knot.
    const base = Math.max(1.3, (local * 0.26) + (Math.abs(args.dyPx) * 0.12));
    return clampNumber(base, 1.1, Math.min(4.4, maxByLocal));
  }
  const dy = Math.abs(args.dyPx);
  // Longer vertical re-centering needs more runway to feel "flowy".
  const base = Math.max(1.45, (dy * 0.42) + (local * 0.1) + 0.55);
  return clampNumber(base, 1.25, Math.min(9.2, maxByLocal));
}

const TURN_BEZIER_K = 0.5522847498; // quarter-ellipse approximation (same as quarter-circle kappa)

type BezierPoint = { x: number; y: number };
type CubicBezier = {
  p0: BezierPoint;
  p1: BezierPoint;
  p2: BezierPoint;
  p3: BezierPoint;
};

function cubicPoint(curve: CubicBezier, t: number) {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  const a = mt2 * mt;
  const b = 3 * mt2 * t;
  const c = 3 * mt * t2;
  const d = t * t2;
  return {
    x: (curve.p0.x * a) + (curve.p1.x * b) + (curve.p2.x * c) + (curve.p3.x * d),
    y: (curve.p0.y * a) + (curve.p1.y * b) + (curve.p2.y * c) + (curve.p3.y * d)
  };
}

function cubicTangentUnit(curve: CubicBezier, t: number) {
  const mt = 1 - t;
  const a = 3 * mt * mt;
  const b = 6 * mt * t;
  const c = 3 * t * t;
  const dx = (curve.p1.x - curve.p0.x) * a + (curve.p2.x - curve.p1.x) * b + (curve.p3.x - curve.p2.x) * c;
  const dy = (curve.p1.y - curve.p0.y) * a + (curve.p2.y - curve.p1.y) * b + (curve.p3.y - curve.p2.y) * c;
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

function lerpPoint(left: BezierPoint, right: BezierPoint, t: number): BezierPoint {
  return {
    x: left.x + ((right.x - left.x) * t),
    y: left.y + ((right.y - left.y) * t)
  };
}

function splitCubic(curve: CubicBezier, t: number) {
  const p01 = lerpPoint(curve.p0, curve.p1, t);
  const p12 = lerpPoint(curve.p1, curve.p2, t);
  const p23 = lerpPoint(curve.p2, curve.p3, t);
  const p012 = lerpPoint(p01, p12, t);
  const p123 = lerpPoint(p12, p23, t);
  const p0123 = lerpPoint(p012, p123, t);
  return {
    left: { p0: curve.p0, p1: p01, p2: p012, p3: p0123 } satisfies CubicBezier,
    right: { p0: p0123, p1: p123, p2: p23, p3: curve.p3 } satisfies CubicBezier
  };
}

function cubicSubsegment(curve: CubicBezier, startT: number, endT: number) {
  const t0 = clampNumber(startT, 0, 1);
  const t1 = clampNumber(endT, t0, 1);
  if (t0 <= 0 && t1 >= 1) return curve;
  if (t1 <= t0) return null;
  const first = t1 < 1 ? splitCubic(curve, t1).left : curve;
  if (t0 <= 0) return first;
  const relativeT = t0 / t1;
  return splitCubic(first, relativeT).right;
}

function cubicLengthFractions(curve: CubicBezier, fraction: number) {
  const sampleCount = 24;
  const target = clampNumber(fraction, 0, 1);
  if (target <= 0) return 0;
  if (target >= 1) return 1;

  const lengths: number[] = [0];
  let total = 0;
  let prev = curve.p0;
  for (let index = 1; index <= sampleCount; index += 1) {
    const t = index / sampleCount;
    const point = cubicPoint(curve, t);
    total += Math.hypot(point.x - prev.x, point.y - prev.y);
    lengths.push(total);
    prev = point;
  }
  const targetLength = total * target;
  for (let index = 1; index < lengths.length; index += 1) {
    const current = lengths[index]!;
    if (current < targetLength) continue;
    const previous = lengths[index - 1]!;
    const span = current - previous || 1;
    const inner = (targetLength - previous) / span;
    return ((index - 1) + inner) / sampleCount;
  }
  return 1;
}

function cubicApproxLength(curve: CubicBezier) {
  const sampleCount = 24;
  let total = 0;
  let prev = curve.p0;
  for (let index = 1; index <= sampleCount; index += 1) {
    const t = index / sampleCount;
    const point = cubicPoint(curve, t);
    total += Math.hypot(point.x - prev.x, point.y - prev.y);
    prev = point;
  }
  return total;
}

function cubicPath(curve: CubicBezier) {
  return `M ${curve.p0.x} ${curve.p0.y} C ${curve.p1.x} ${curve.p1.y}, ${curve.p2.x} ${curve.p2.y}, ${curve.p3.x} ${curve.p3.y}`;
}

function cubicRibbonPatchPath(curve: CubicBezier, width: number, roundStart = true, roundEnd = true) {
  const half = width / 2;
  // Important: rounded caps drawn around an endpoint extend by `half` along the tangent.
  // For connector/arc patches where the endpoint corresponds to a real time boundary (year tick
  // or phase boundary), that overshoots the intended span and visually "adds length".
  // Fix: when rounding is enabled, inset the curve by `half` (like `lineRibbonPatchPath` does
  // via innerLeft/innerRight) so the cap reaches the boundary without extending past it.
  const insetPx = half;
  // Higher sampling avoids visible facets (straight “vertical” lines) along rounded caps,
  // especially in arc segments and short transitions.
  const approxLen = cubicApproxLength(curve);
  const safeInsetStart = roundStart ? Math.min(insetPx, Math.max(0, approxLen / 2)) : 0;
  const safeInsetEnd = roundEnd ? Math.min(insetPx, Math.max(0, approxLen / 2)) : 0;
  const trimmed = (() => {
    if ((!roundStart && !roundEnd) || approxLen <= 0.01) return curve;
    const startFrac = clampNumber(safeInsetStart / approxLen, 0, 1);
    const endFrac = clampNumber(1 - (safeInsetEnd / approxLen), startFrac, 1);
    const startT = cubicLengthFractions(curve, startFrac);
    const endT = cubicLengthFractions(curve, endFrac);
    return cubicSubsegment(curve, startT, endT) ?? curve;
  })();
  const trimmedLen = cubicApproxLength(trimmed);
  const sampleCount = Math.max(20, Math.min(100, Math.ceil(trimmedLen / 1.4)));
  const upper: BezierPoint[] = [];
  const lower: BezierPoint[] = [];
  const startTangent = cubicTangentUnit(trimmed, 0);
  const endTangent = cubicTangentUnit(trimmed, 1);
  const sampleCap = (center: BezierPoint, normal: BezierPoint, tangent: BezierPoint, startToEnd: boolean) => {
    const points: BezierPoint[] = [];
    const steps = 22;
    for (let index = 1; index < steps; index += 1) {
      const angle = (Math.PI * index) / steps;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const tangentSign = startToEnd ? 1 : -1;
      points.push({
        x: center.x + (normal.x * half * cos) + (tangent.x * half * sin * tangentSign),
        y: center.y + (normal.y * half * cos) + (tangent.y * half * sin * tangentSign)
      });
    }
    return points;
  };
  for (let index = 0; index <= sampleCount; index += 1) {
    const t = index / sampleCount;
    const point = cubicPoint(trimmed, t);
    const tangent = cubicTangentUnit(trimmed, t);
    const normalX = -tangent.y;
    const normalY = tangent.x;
    upper.push({ x: point.x + (normalX * half), y: point.y + (normalY * half) });
    lower.push({ x: point.x - (normalX * half), y: point.y - (normalY * half) });
  }
  if (upper.length < 2 || lower.length < 2) return '';
  const head = upper[0]!;
  const upperPath = upper.slice(1).map((point) => `L ${point.x} ${point.y}`).join(' ');
  const endCap = roundEnd
    ? sampleCap(trimmed.p3, { x: -endTangent.y, y: endTangent.x }, endTangent, true)
        .map((point) => `L ${point.x} ${point.y}`)
        .join(' ')
    : '';
  const lowerPath = [...lower].reverse().map((point) => `L ${point.x} ${point.y}`).join(' ');
  const startCap = roundStart
    ? sampleCap(trimmed.p0, { x: startTangent.y, y: -startTangent.x }, startTangent, false)
        .map((point) => `L ${point.x} ${point.y}`)
        .join(' ')
    : '';
  return `M ${head.x} ${head.y} ${upperPath} ${endCap} ${lowerPath} ${startCap} Z`;
}

function lineRibbonPatchPath(startX: number, endX: number, centerY: number, width: number, roundStart = true, roundEnd = true) {
  const half = width / 2;
  const leftX = Math.min(startX, endX);
  const rightX = Math.max(startX, endX);
  if (rightX - leftX <= 0.01) return '';
  const radius = Math.min(half, (rightX - leftX) / 2);
  const innerLeft = leftX + (roundStart ? radius : 0);
  const innerRight = rightX - (roundEnd ? radius : 0);
  const parts = [`M ${innerLeft} ${centerY - half}`, `L ${innerRight} ${centerY - half}`];
  if (roundEnd) {
    parts.push(`A ${radius} ${radius} 0 0 1 ${innerRight} ${centerY + half}`);
  } else {
    parts.push(`L ${rightX} ${centerY - half}`, `L ${rightX} ${centerY + half}`);
  }
  parts.push(`L ${innerLeft} ${centerY + half}`);
  if (roundStart) {
    parts.push(`A ${radius} ${radius} 0 0 1 ${innerLeft} ${centerY - half}`);
  } else {
    parts.push(`L ${leftX} ${centerY + half}`, `L ${leftX} ${centerY - half}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

type BandInterval = {
  top: number;
  bottom: number;
  thickness: number;
};

function bandIntervalWithEpsilon(band: BandInterval, epsPx = PHASE_TRANSITION_EPS_THICKNESS_PX): BandInterval {
  if (band.thickness > 0) return band;
  const center = band.top;
  const half = epsPx / 2;
  return { top: center - half, bottom: center + half, thickness: epsPx };
}

function inflateBandInterval(band: BandInterval, inflatePx: number): BandInterval {
  if (inflatePx <= 0) return band;
  const half = inflatePx / 2;
  return {
    top: band.top - half,
    bottom: band.bottom + half,
    thickness: band.thickness + inflatePx
  };
}

function actualPipeIds(ids: string[]) {
  return ids.filter((id) => id !== DEFAULT_PIPE_ID);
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

function bandIntervalsForOrder(order: string[], activeIds: string[]) {
  const activeSet = new Set(activeIds);
  const totalHeight = activeIds.length * PHASE_PIPE_HEIGHT_PX;
  const intervals = new Map<string, BandInterval>();
  let cursor = -totalHeight / 2;

  order.forEach((phaseId) => {
    if (!activeSet.has(phaseId)) {
      intervals.set(phaseId, { top: cursor, bottom: cursor, thickness: 0 });
      return;
    }
    const top = cursor;
    const bottom = top + PHASE_PIPE_HEIGHT_PX;
    intervals.set(phaseId, { top, bottom, thickness: PHASE_PIPE_HEIGHT_PX });
    cursor = bottom;
  });

  return intervals;
}

function intervalsDiffer(left: BandInterval | undefined, right: BandInterval | undefined) {
  if (!left || !right) return true;
  return Math.abs(left.top - right.top) > 0.01 || Math.abs(left.bottom - right.bottom) > 0.01;
}

function cubicFromTangents(
  start: BezierPoint,
  startTangent: BezierPoint,
  end: BezierPoint,
  endTangent: BezierPoint,
  spanPx: number
) {
  return {
    p0: start,
    p1: { x: start.x + (startTangent.x * spanPx), y: start.y + (startTangent.y * spanPx) },
    p2: { x: end.x - (endTangent.x * spanPx), y: end.y - (endTangent.y * spanPx) },
    p3: end
  } satisfies CubicBezier;
}

function normalizeVec(vec: BezierPoint, fallback: BezierPoint = { x: 1, y: 0 }) {
  const len = Math.hypot(vec.x, vec.y);
  if (!Number.isFinite(len) || len <= 1e-6) return fallback;
  return { x: vec.x / len, y: vec.y / len };
}

function lerpVec(a: BezierPoint, b: BezierPoint, t: number) {
  const clamped = clampNumber(t, 0, 1);
  return { x: a.x + ((b.x - a.x) * clamped), y: a.y + ((b.y - a.y) * clamped) };
}

function smootherStep01(value: number) {
  const t = clampNumber(value, 0, 1);
  return t * t * t * (t * ((t * 6) - 15) + 10);
}

function dotVec(a: BezierPoint, b: BezierPoint) {
  return (a.x * b.x) + (a.y * b.y);
}

function shapeConnectorTangent(
  tangent: BezierPoint,
  chord: BezierPoint,
  compact: boolean
) {
  const unit = normalizeVec(tangent, chord);
  const normal = { x: -chord.y, y: chord.x };
  const forward = Math.max(0.12, dotVec(unit, chord));
  const lateral = dotVec(unit, normal);
  // Preserve the existing connector footprint by keeping the span fixed and only reshaping the
  // local tangent inside chord space. A bounded lateral component softens shoulders globally
  // without letting compact clusters bulge into new routing.
  const lateralScale = compact ? 1 : 0.88;
  const maxLateral = compact ? 0.5 : 0.42;
  const shapedLateral = clampNumber(lateral * lateralScale, -maxLateral, maxLateral);
  return normalizeVec({
    x: (chord.x * forward) + (normal.x * shapedLateral),
    y: (chord.y * forward) + (normal.y * shapedLateral)
  }, chord);
}

function movePointAlong(point: BezierPoint, tangent: BezierPoint, distance: number) {
  const unit = normalizeVec(tangent);
  return {
    x: point.x + (unit.x * distance),
    y: point.y + (unit.y * distance)
  };
}

	function transitionConnectorCurve(args: {
	  start: BezierPoint;
	  end: BezierPoint;
	  startTangent: BezierPoint;
	  endTangent: BezierPoint;
	  suggestedSpanPx: number;
	  compact: boolean;
	}) {
	  const chord = normalizeVec({ x: args.end.x - args.start.x, y: args.end.y - args.start.y });
	  const travel = Math.hypot(args.end.x - args.start.x, args.end.y - args.start.y);
	  let startTangent = shapeConnectorTangent(args.startTangent, chord, args.compact);
	  let endTangent = shapeConnectorTangent(args.endTangent, chord, args.compact);
  // Avoid tangents that point backwards along the travel direction.
  const startDot = dotVec(startTangent, chord);
  const endDot = dotVec(endTangent, chord);
  if (startDot < 0.12) startTangent = chord;
  if (endDot < 0.12) endTangent = chord;

	  const dy = Math.abs(args.end.y - args.start.y);
	  const minSpan = args.compact ? 0.6 : Math.max(1.2, dy * 0.35);
	  // For smooth “eased” lane changes on nearly-horizontal segments, a good default is to place
	  // control points at ~1/3 of the connector length (classic cubic smoothstep). This avoids the
	  // diagonal/pipe-like look when boundaries cluster tightly.
	  const idealSpan = args.compact
	    ? (travel * 0.28)
	    : (dy <= (PHASE_PIPE_HEIGHT_PX * 0.75) ? (travel * 0.32) : (travel * 0.45));
	  // Allow longer control spans for smoother curvature; clamp to avoid loops on very short travel.
	  const spanPx = clampNumber(Math.max(args.suggestedSpanPx, idealSpan, minSpan), 0.5, Math.max(0.6, travel * 0.75));
	  return cubicFromTangents(args.start, startTangent, args.end, endTangent, spanPx);
	}

function buildCenterlineTransition(
  leftPoint: BezierPoint,
  rightPoint: BezierPoint,
  leftTangent: BezierPoint,
  rightTangent: BezierPoint,
  suggestedSpanPx: number,
  compact: boolean
) {
  return transitionConnectorCurve({
    start: leftPoint,
    end: rightPoint,
    startTangent: leftTangent,
    endTangent: rightTangent,
    suggestedSpanPx,
    compact
  });
}

function retargetCubicStart(curve: CubicBezier, newStart: BezierPoint) {
  const dx = newStart.x - curve.p0.x;
  const dy = newStart.y - curve.p0.y;
  return {
    p0: newStart,
    p1: { x: curve.p1.x + dx, y: curve.p1.y + dy },
    p2: curve.p2,
    p3: curve.p3
  } satisfies CubicBezier;
}

function collapseTinyResidualSpanPx(startTrimPx: number, endTrimPx: number, totalLenPx: number, minResidualPx: number) {
  if (startTrimPx <= 0 || endTrimPx <= 0 || totalLenPx <= 0) {
    return { startTrimPx, endTrimPx };
  }

  const residualPx = totalLenPx - startTrimPx - endTrimPx;
  if (residualPx >= minResidualPx) {
    return { startTrimPx, endTrimPx };
  }

  const targetResidualPx = 0;
  const extraTrimPx = Math.max(0, residualPx - targetResidualPx);
  const start = startTrimPx + (extraTrimPx / 2);
  const end = endTrimPx + (extraTrimPx / 2);
  const maxTotalTrimPx = Math.max(0, totalLenPx - 0.01);

  if ((start + end) <= maxTotalTrimPx) {
    return { startTrimPx: start, endTrimPx: end };
  }

  const scale = maxTotalTrimPx / Math.max(0.01, start + end);
  return {
    startTrimPx: start * scale,
    endTrimPx: end * scale
  };
}

function thickenCenterlineToRibbon(
  geometry: { kind: 'line'; startX: number; endX: number; centerY: number } | { kind: 'cubic'; curve: CubicBezier },
  thickness: number,
  roundStart = true,
  roundEnd = true
) {
  return geometry.kind === 'line'
    ? lineRibbonPatchPath(geometry.startX, geometry.endX, geometry.centerY, thickness, roundStart, roundEnd)
    : cubicRibbonPatchPath(geometry.curve, thickness, roundStart, roundEnd);
}

function centerlineGeometryStartPoint(geometry: CenterlineGeometry) {
  return geometry.kind === 'line'
    ? { x: geometry.startX, y: geometry.centerY }
    : geometry.curve.p0;
}

function centerlineGeometryEndPoint(geometry: CenterlineGeometry) {
  return geometry.kind === 'line'
    ? { x: geometry.endX, y: geometry.centerY }
    : geometry.curve.p3;
}

function centerlineGeometryLength(geometry: CenterlineGeometry) {
  return geometry.kind === 'line'
    ? Math.abs(geometry.endX - geometry.startX)
    : cubicApproxLength(geometry.curve);
}

function appendCenterlineGeometryPath(
  parts: string[],
  pen: BezierPoint | null,
  geometry: CenterlineGeometry
) {
  const start = centerlineGeometryStartPoint(geometry);
  if (!pen || Math.hypot(pen.x - start.x, pen.y - start.y) > 0.35) {
    parts.push(`M ${start.x} ${start.y}`);
  } else if (Math.hypot(pen.x - start.x, pen.y - start.y) > 0.01) {
    parts.push(`L ${start.x} ${start.y}`);
  }

  if (geometry.kind === 'line') {
    parts.push(`L ${geometry.endX} ${geometry.centerY}`);
  } else {
    parts.push(`C ${geometry.curve.p1.x} ${geometry.curve.p1.y}, ${geometry.curve.p2.x} ${geometry.curve.p2.y}, ${geometry.curve.p3.x} ${geometry.curve.p3.y}`);
  }

  return centerlineGeometryEndPoint(geometry);
}

function trimLineEndpoints(
  start: BezierPoint,
  end: BezierPoint,
  trimStartPx: number,
  trimEndPx: number
) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy);
  if (len <= 0.01) return null;
  const safeTrimStart = clampNumber(trimStartPx, 0, len / 2);
  const safeTrimEnd = clampNumber(trimEndPx, 0, len / 2);
  if ((safeTrimStart + safeTrimEnd) >= (len - 0.01)) return null;
  const ux = dx / len;
  const uy = dy / len;
  return {
    start: {
      x: start.x + (ux * safeTrimStart),
      y: start.y + (uy * safeTrimStart)
    },
    end: {
      x: end.x - (ux * safeTrimEnd),
      y: end.y - (uy * safeTrimEnd)
    }
  };
}

function trimCurveEndpoints(curve: CubicBezier, trimStartPx: number, trimEndPx: number) {
  const len = cubicApproxLength(curve);
  if (len <= 0.01) return null;
  const safeTrimStart = clampNumber(trimStartPx, 0, len / 2);
  const safeTrimEnd = clampNumber(trimEndPx, 0, len / 2);
  if ((safeTrimStart + safeTrimEnd) >= (len - 0.01)) return null;
  const startFrac = clampNumber(safeTrimStart / len, 0, 1);
  const endFrac = clampNumber(1 - (safeTrimEnd / len), startFrac, 1);
  const startT = cubicLengthFractions(curve, startFrac);
  const endT = cubicLengthFractions(curve, endFrac);
  return cubicSubsegment(curve, startT, endT);
}

function ribbonPatchBetweenCurves(top: CubicBezier, bottom: CubicBezier) {
  return [
    `M ${top.p0.x} ${top.p0.y}`,
    `C ${top.p1.x} ${top.p1.y}, ${top.p2.x} ${top.p2.y}, ${top.p3.x} ${top.p3.y}`,
    `L ${bottom.p3.x} ${bottom.p3.y}`,
    `C ${bottom.p2.x} ${bottom.p2.y}, ${bottom.p1.x} ${bottom.p1.y}, ${bottom.p0.x} ${bottom.p0.y}`,
    'Z'
  ].join(' ');
}

function snapHalfPx(value: number) {
  // SVG anti-alias seams typically show up when adjacent paths land on slightly different
  // subpixel boundaries. Snapping to a 0.5px grid keeps joins stable across device pixel ratios.
  return Math.round(value * 2) / 2;
}

function snapHalfPxPoint(point: BezierPoint): BezierPoint {
  return { x: snapHalfPx(point.x), y: snapHalfPx(point.y) };
}

function offsetPointAlongTangent(point: BezierPoint, tangentUnit: BezierPoint, px: number): BezierPoint {
  return { x: point.x + (tangentUnit.x * px), y: point.y + (tangentUnit.y * px) };
}

function firstHalfTurnCurve(startX: number, startY: number, tickX: number, tickY: number): CubicBezier {
  const dx = tickX - startX;
  const dy = tickY - startY;
  return {
    p0: { x: startX, y: startY },
    p1: { x: startX + (dx * TURN_BEZIER_K), y: startY },
    p2: { x: tickX, y: tickY - (dy * TURN_BEZIER_K) },
    p3: { x: tickX, y: tickY }
  };
}

function secondHalfTurnCurve(tickX: number, tickY: number, endX: number, endY: number): CubicBezier {
  const dx = endX - tickX;
  const dy = endY - tickY;
  return {
    p0: { x: tickX, y: tickY },
    p1: { x: tickX, y: tickY + (dy * TURN_BEZIER_K) },
    p2: { x: endX - (dx * TURN_BEZIER_K), y: endY },
    p3: { x: endX, y: endY }
  };
}

function arcTerminalTrimPx(args: {
  curve: CubicBezier;
  fraction: number;
  side: 'start' | 'end';
  capInsetPx: number;
}) {
  // With square caps we shouldn't trim arc endpoints, otherwise we create visible gaps.
  if (args.capInsetPx <= 0.01) return 0;
  const t = cubicLengthFractions(args.curve, clampNumber(args.fraction, 0, 1));
  const tangent = cubicTangentUnit(args.curve, t);
  const horizontalBias = clampNumber(1 - Math.abs(tangent.y), 0, 1);
  const edgeBias = args.side === 'start'
    ? clampNumber(1 - (args.fraction / 0.22), 0, 1)
    : clampNumber(1 - ((1 - args.fraction) / 0.22), 0, 1);
  return args.capInsetPx + (horizontalBias * edgeBias * (PHASE_PIPE_HEIGHT_PX * 0.6));
}

function routePieceLength(piece: RoutePiece) {
  return Math.max(0, piece.routeEnd - piece.routeStart);
}

function routePiecePointAt(piece: RoutePiece, routeS: number) {
  const len = routePieceLength(piece);
  const t = len <= 0.01
    ? 0
    : clampNumber((routeS - piece.routeStart) / len, 0, 1);
  if (piece.kind === 'line') {
    return {
      x: piece.start.x + ((piece.end.x - piece.start.x) * t),
      y: piece.start.y + ((piece.end.y - piece.start.y) * t)
    } satisfies BezierPoint;
  }
  const curveT = cubicLengthFractions(piece.curve, t);
  return cubicPoint(piece.curve, curveT);
}

function routePieceTangentAt(piece: RoutePiece, routeS: number) {
  if (piece.kind === 'line') {
    return normalizeVec({
      x: piece.end.x - piece.start.x,
      y: piece.end.y - piece.start.y
    });
  }
  const len = routePieceLength(piece);
  const t = len <= 0.01
    ? 0
    : clampNumber((routeS - piece.routeStart) / len, 0, 1);
  const curveT = cubicLengthFractions(piece.curve, t);
  return cubicTangentUnit(piece.curve, curveT);
}

function routePieceNormalAt(piece: RoutePiece, routeS: number) {
  const tangent = routePieceTangentAt(piece, routeS);
  return normalizeVec({ x: -tangent.y, y: tangent.x }, { x: 0, y: 1 });
}

function scalarSplineSlopes(xs: number[], ys: number[]) {
  if (xs.length <= 1) return ys.map(() => 0);
  if (xs.length === 2) {
    const dx = Math.max(1e-6, xs[1]! - xs[0]!);
    const slope = (ys[1]! - ys[0]!) / dx;
    return [slope, slope];
  }

  const hs = new Array(xs.length - 1).fill(0) as number[];
  const ds = new Array(xs.length - 1).fill(0) as number[];
  for (let index = 0; index < xs.length - 1; index += 1) {
    hs[index] = Math.max(1e-6, xs[index + 1]! - xs[index]!);
    ds[index] = (ys[index + 1]! - ys[index]!) / hs[index]!;
  }

  const slopes = new Array(xs.length).fill(0) as number[];
  slopes[0] = ds[0] ?? 0;
  slopes[slopes.length - 1] = ds[ds.length - 1] ?? 0;

  for (let index = 1; index < xs.length - 1; index += 1) {
    const leftSlope = ds[index - 1] ?? 0;
    const rightSlope = ds[index] ?? 0;
    if (Math.abs(leftSlope) <= 1e-6 || Math.abs(rightSlope) <= 1e-6 || Math.sign(leftSlope) !== Math.sign(rightSlope)) {
      slopes[index] = 0;
      continue;
    }
    const h0 = hs[index - 1] ?? 1;
    const h1 = hs[index] ?? 1;
    const w1 = (2 * h1) + h0;
    const w2 = h1 + (2 * h0);
    slopes[index] = (w1 + w2) / ((w1 / leftSlope) + (w2 / rightSlope));
  }
  return slopes;
}

function evalScalarSpline(xs: number[], ys: number[], slopes: number[], x: number) {
  if (xs.length === 0) return 0;
  if (xs.length === 1) return ys[0] ?? 0;
  if (x <= xs[0]!) return ys[0] ?? 0;
  if (x >= xs[xs.length - 1]!) return ys[ys.length - 1] ?? 0;

  let index = 0;
  while (index < xs.length - 2 && x > (xs[index + 1] ?? Number.POSITIVE_INFINITY)) {
    index += 1;
  }

  const x0 = xs[index] ?? 0;
  const x1 = xs[index + 1] ?? x0 + 1;
  const y0 = ys[index] ?? 0;
  const y1 = ys[index + 1] ?? y0;
  const m0 = slopes[index] ?? 0;
  const m1 = slopes[index + 1] ?? 0;
  const span = Math.max(1e-6, x1 - x0);
  const t = clampNumber((x - x0) / span, 0, 1);
  const t2 = t * t;
  const t3 = t2 * t;
  const h00 = (2 * t3) - (3 * t2) + 1;
  const h10 = t3 - (2 * t2) + t;
  const h01 = (-2 * t3) + (3 * t2);
  const h11 = t3 - t2;
  return (h00 * y0) + (h10 * span * m0) + (h01 * y1) + (h11 * span * m1);
}

function sliceFractionsWithinVisual(slice: FlowSlice, visual: YearVisual) {
  const duration = Math.max(1, visual.segmentEndMs - visual.segmentStartMs);
  return {
    start: clampNumber((slice.startMs - visual.segmentStartMs) / duration, 0, 1),
    end: clampNumber((slice.endMs - visual.segmentStartMs) / duration, 0, 1)
  };
}

const routePieces = computed<RoutePiece[]>(() => {
  const pieces: RoutePiece[] = [];
  let routeCursor = 0;

  const pushLinePiece = (args: {
    id: string;
    start: BezierPoint;
    end: BezierPoint;
    orderIds: string[];
    rowIndex: number;
    direction: 'ltr' | 'rtl';
  }) => {
    const len = Math.hypot(args.end.x - args.start.x, args.end.y - args.start.y);
    if (len <= 0.35) return;
    pieces.push({
      kind: 'line',
      id: args.id,
      start: args.start,
      end: args.end,
      orderIds: actualPipeIds(args.orderIds),
      rowIndex: args.rowIndex,
      direction: args.direction,
      routeStart: routeCursor,
      routeEnd: routeCursor + len
    });
    routeCursor += len;
  };

  const pushCurvePiece = (args: {
    id: string;
    curve: CubicBezier;
    orderIds: string[];
    rowIndex: number;
    direction: 'ltr' | 'rtl';
  }) => {
    const len = cubicApproxLength(args.curve);
    if (len <= 0.35) return;
    pieces.push({
      kind: 'curve',
      id: args.id,
      curve: args.curve,
      orderIds: actualPipeIds(args.orderIds),
      rowIndex: args.rowIndex,
      direction: args.direction,
      routeStart: routeCursor,
      routeEnd: routeCursor + len
    });
    routeCursor += len;
  };

  for (let rowIndex = 0; rowIndex < rowSlices.value.length; rowIndex += 1) {
    const { row, slices } = rowSlices.value[rowIndex]!;
    const dirSign = row.direction === 'ltr' ? 1 : -1;
    const baseY = row.centerY + PIPE_RENDER_NUDGE_PX;

    slices.forEach((slice, sliceIndex) => {
      const startX = row.direction === 'ltr' ? slice.left : slice.right;
      const endX = row.direction === 'ltr' ? slice.right : slice.left;
      pushLinePiece({
        id: `route-row-${rowIndex}-${sliceIndex}`,
        start: { x: snapHalfPx(startX), y: snapHalfPx(baseY) },
        end: { x: snapHalfPx(endX), y: snapHalfPx(baseY) },
        orderIds: pipeIdsForSlice(slice),
        rowIndex,
        direction: row.direction
      });
    });

    const isLastRow = rowIndex === rowSlices.value.length - 1;
    if (isLastRow) continue;

    const nextRowEntry = rowSlices.value[rowIndex + 1] ?? null;
    const nextRow = nextRowEntry?.row ?? null;
    const nextRowSlices = nextRowEntry?.slices ?? null;
    const turnYearDraft = turnYearDraftByRowIndex.value.get(rowIndex) ?? null;
    const turnYear = turnYearDraft?.yearData.year ?? null;
    const turnYearVisual = turnYearVisualByRowIndex.value.get(rowIndex) ?? null;
    const boundaryYearVisual = row.items[row.items.length - 1] ?? null;
    if (!turnYear || !turnYearVisual || !boundaryYearVisual || !nextRow) continue;

    const rowEdgeX = row.direction === 'ltr' ? flowEndX.value : flowStartX.value;
    const turnMidY = (row.centerY + nextRow.centerY) / 2;
    const turnTickX = rowEdgeX + (dirSign * TURN_RADIUS_PX);
    const firstBaseCurve = firstHalfTurnCurve(rowEdgeX, baseY, turnTickX, turnMidY);
    const secondBaseCurve = secondHalfTurnCurve(turnTickX, turnMidY, rowEdgeX, nextRow.centerY + PIPE_RENDER_NUDGE_PX);

    const boundarySlices = [...boundaryYearVisual.slices].sort((left, right) => left.startMs - right.startMs);
    boundarySlices.forEach((boundarySlice, boundaryIndex) => {
      const fractions = sliceFractionsWithinVisual(boundarySlice, boundaryYearVisual);
      const startT = cubicLengthFractions(firstBaseCurve, fractions.start);
      const endT = cubicLengthFractions(firstBaseCurve, fractions.end);
      const subcurve = cubicSubsegment(firstBaseCurve, startT, endT);
      if (!subcurve) return;
      pushCurvePiece({
        id: `route-turn-a-${rowIndex}-${boundaryIndex}`,
        curve: subcurve,
        orderIds: pipeIdsForSlice(boundarySlice),
        rowIndex,
        direction: row.direction
      });
    });

    const rowTailSlice = (() => {
      for (let index = slices.length - 1; index >= 0; index -= 1) {
        const slice = slices[index]!;
        if (Math.abs(slice.right - slice.left) > 0.35) return slice;
      }
      return null;
    })();
    const rowTailIds = rowTailSlice ? pipeIdsForSlice(rowTailSlice) : [DEFAULT_PIPE_ID];
    let prevTurnIds = boundarySlices.length
      ? pipeIdsForSlice(boundarySlices[boundarySlices.length - 1]!)
      : (() => {
          const incoming = nextRowSlices?.[0] ? pipeIdsForSlice(nextRowSlices[0]) : [DEFAULT_PIPE_ID];
          return incoming.length > 1 ? [...incoming].reverse() : incoming;
        })();
    if (actualPipeIds(prevTurnIds).length === 0 && actualPipeIds(rowTailIds).length > 0) {
      prevTurnIds = rowTailIds;
    }

    [...turnYearVisual.slices].sort((left, right) => left.startMs - right.startMs).forEach((turnSlice, turnIndex) => {
      const ids = turnSlice.activePhases.length > 0
        ? stablePhaseIdOrder(prevTurnIds, turnSlice.activePhases)
        : [DEFAULT_PIPE_ID];
      prevTurnIds = ids;
      const fractions = sliceFractionsWithinVisual(turnSlice, turnYearVisual);
      const startT = cubicLengthFractions(secondBaseCurve, fractions.start);
      const endT = cubicLengthFractions(secondBaseCurve, fractions.end);
      const subcurve = cubicSubsegment(secondBaseCurve, startT, endT);
      if (!subcurve) return;
      pushCurvePiece({
        id: `route-turn-b-${rowIndex}-${turnIndex}`,
        curve: subcurve,
        orderIds: ids,
        rowIndex,
        direction: row.direction
      });
    });
  }

  return pieces;
});

const phaseStrokePaths = computed<PhaseStrokePath[]>(() => {
  const basePaths: PhaseStrokePath[] = [];
  const phaseList = props.phases ?? [];
  const paintList: Array<{ id: string; title: string; stroke: string; interactive: boolean }> = [
    {
      id: DEFAULT_PIPE_ID,
      title: 'Default track',
      stroke: DEFAULT_PIPE_STROKE,
      interactive: false
    },
    ...phaseList.map((phase) => ({
      id: phase.id,
      title: phase.title,
      stroke: phaseFill(phase, activePhaseFocusId.value),
      interactive: true
    }))
  ];

  const buildPathForPhase = (phaseId: string, phaseTitle: string, stroke: string, interactive: boolean) => {
    const layerState: Record<CenterlinePrimitiveLayer, { parts: string[]; pen: BezierPoint | null }> = {
      under: { parts: [], pen: null },
      main: { parts: [], pen: null },
      overlay: { parts: [], pen: null }
    };
    const layerDepth: Record<CenterlinePrimitiveLayer, { ySum: number; count: number }> = {
      under: { ySum: 0, count: 0 },
      main: { ySum: 0, count: 0 },
      overlay: { ySum: 0, count: 0 }
    };
    // Slightly larger join tolerance so tiny float drift at arc/bridge seams doesn't force a new
    // subpath (which creates visible caps/gaps at the join).
    const JOIN_EPS = 2.5;
    const strokeWidth = PHASE_PIPE_HEIGHT_PX;
    const terminalCapInsetPx = PHASE_OVERLAY_LINECAP === 'round' ? (strokeWidth / 2) : 0;

    const appendLineToLayer = (
      layer: CenterlinePrimitiveLayer,
      startPoint: BezierPoint,
      endPoint: BezierPoint
    ) => {
      const state = layerState[layer];
      const joinDistance = state.pen
        ? Math.hypot(state.pen.x - startPoint.x, state.pen.y - startPoint.y)
        : Number.POSITIVE_INFINITY;
      if (!state.pen || joinDistance > JOIN_EPS) {
        state.parts.push(`M ${startPoint.x} ${startPoint.y}`);
      }
      state.parts.push(`L ${endPoint.x} ${endPoint.y}`);
      state.pen = endPoint;
      layerDepth[layer].ySum += (startPoint.y + endPoint.y) / 2;
      layerDepth[layer].count += 1;
    };

    const appendSmoothPointsToLayer = (
      layer: CenterlinePrimitiveLayer,
      points: BezierPoint[]
    ) => {
      const simplifyPoints = (rawPoints: BezierPoint[]) => {
        if (rawPoints.length <= 2) return rawPoints;
        const out: BezierPoint[] = [rawPoints[0]!];
        for (let index = 1; index < rawPoints.length - 1; index += 1) {
          const prev = out[out.length - 1]!;
          const current = rawPoints[index]!;
          const next = rawPoints[index + 1]!;
          const dx = next.x - prev.x;
          const dy = next.y - prev.y;
          const len = Math.hypot(dx, dy);
          if (len <= 0.01) continue;
          const distance = Math.abs(((current.x - prev.x) * dy) - ((current.y - prev.y) * dx)) / len;
          const nearPrev = Math.hypot(current.x - prev.x, current.y - prev.y) < 2.8;
          const nearNext = Math.hypot(next.x - current.x, next.y - current.y) < 2.8;
          if (distance < 0.22 && (nearPrev || nearNext || Math.abs(dy) < 0.14 || Math.abs(dx) < 0.14)) continue;
          out.push(current);
        }
        out.push(rawPoints[rawPoints.length - 1]!);
        return out;
      };

      const smoothPoints = simplifyPoints(points);
      if (smoothPoints.length < 2) return;
      if (smoothPoints.length === 2) {
        appendLineToLayer(layer, smoothPoints[0]!, smoothPoints[1]!);
        return;
      }
      for (let index = 0; index < smoothPoints.length - 1; index += 1) {
        const prev = smoothPoints[Math.max(0, index - 1)]!;
        const start = smoothPoints[index]!;
        const end = smoothPoints[index + 1]!;
        const next = smoothPoints[Math.min(smoothPoints.length - 1, index + 2)]!;
        const curve = {
          p0: start,
          p1: {
            x: start.x + ((end.x - prev.x) / 6),
            y: start.y + ((end.y - prev.y) / 6)
          },
          p2: {
            x: end.x - ((next.x - start.x) / 6),
            y: end.y - ((next.y - start.y) / 6)
          },
          p3: end
        } satisfies CubicBezier;
        appendCubicToLayer(layer, curve);
      }
    };

    const appendCubicToLayer = (
      layer: CenterlinePrimitiveLayer,
      curve: CubicBezier,
      options: { roundStart?: boolean; roundEnd?: boolean } = {}
    ) => {
      const capInset = PHASE_OVERLAY_LINECAP === 'round' ? (strokeWidth / 2) : 0;
      let trimmed = trimCurveEndpoints(
        curve,
        options.roundStart ? capInset : 0,
        options.roundEnd ? capInset : 0
      );
      if (!trimmed) return;
      const state = layerState[layer];
      let trimmedCurve = trimmed;
      const startPoint = trimmedCurve.p0;
      const joinDistance = state.pen
        ? Math.hypot(state.pen.x - startPoint.x, state.pen.y - startPoint.y)
        : Number.POSITIVE_INFINITY;
      if (!state.pen || joinDistance > JOIN_EPS) {
        state.parts.push(`M ${startPoint.x} ${startPoint.y}`);
      } else if (joinDistance > 0.01 && state.pen) {
        trimmedCurve = retargetCubicStart(trimmedCurve, state.pen);
      }
      state.parts.push(`C ${trimmedCurve.p1.x} ${trimmedCurve.p1.y}, ${trimmedCurve.p2.x} ${trimmedCurve.p2.y}, ${trimmedCurve.p3.x} ${trimmedCurve.p3.y}`);
      state.pen = trimmedCurve.p3;
      layerDepth[layer].ySum += (trimmedCurve.p0.y + trimmedCurve.p1.y + trimmedCurve.p2.y + trimmedCurve.p3.y) / 4;
      layerDepth[layer].count += 1;
    };

    const appendCurveFraction = (
      layer: CenterlinePrimitiveLayer,
      curve: CubicBezier,
      startFraction: number,
      endFraction: number
    ) => {
      const startT = cubicLengthFractions(curve, startFraction);
      const endT = cubicLengthFractions(curve, endFraction);
      const subcurve = cubicSubsegment(curve, startT, endT);
      if (!subcurve) return null;
      appendCubicToLayer(layer, subcurve);
      return subcurve.p3;
    };

    for (let rowIndex = 0; rowIndex < rowSlices.value.length; rowIndex += 1) {
      const { row, slices } = rowSlices.value[rowIndex]!;
      const dirSign = row.direction === 'ltr' ? 1 : -1;
      const rowTerminalX = row.direction === 'ltr' ? flowEndX.value : flowStartX.value;
      const isLastRow = rowIndex === rowSlices.value.length - 1;
      const nextRowEntry = !isLastRow ? rowSlices.value[rowIndex + 1] : null;
      const nextRow = nextRowEntry?.row ?? null;
      const nextRowSlices = nextRowEntry?.slices ?? null;
      // During HMR/scheduler flushes, computed maps can briefly surface as `undefined`.
      // Treat that as "no turn" rather than crashing the whole render tree.
      const turnYearDraftMap = !isLastRow ? turnYearDraftByRowIndex.value : null;
      const turnYearDraft = !isLastRow ? (turnYearDraftMap?.get?.(rowIndex) ?? null) : null;
      const turnYear = turnYearDraft?.yearData.year ?? null;
      const turnMidY = !isLastRow && nextRow ? (row.centerY + nextRow.centerY) / 2 : null;
      const turnTickX = turnMidY != null
        ? (row.direction === 'ltr' ? flowEndX.value : flowStartX.value) + (dirSign * TURN_RADIUS_PX)
        : null;
      let compactTurnClusterRowStartSliceIndex = -1;

      const appendTurnArcSlices = () => {
        if (!turnYear || turnMidY == null || turnTickX == null || !nextRow) return;
        const boundaryYearVisual = row.items[row.items.length - 1] ?? null;
        const turnYearVisual = turnYearVisualByRowIndex.value.get(rowIndex) ?? null;
        if (!boundaryYearVisual || !turnYearVisual) return;
        const rowEdgeX = row.direction === 'ltr' ? flowEndX.value : flowStartX.value;

        type ArcEntry = {
          ids: string[];
          startFrac: number;
          endFrac: number;
          curveForOffset: (laneOffset: number) => CubicBezier;
        };

        const boundarySlices = [...boundaryYearVisual.slices].sort((left, right) => left.startMs - right.startMs);
        const firstHalfEntries: ArcEntry[] = boundarySlices.map((boundarySlice) => {
          const ids = pipeIdsForSlice(boundarySlice);
          const fractions = sliceFractionsWithinVisual(boundarySlice, boundaryYearVisual);
          return {
            ids,
            startFrac: fractions.start,
            endFrac: fractions.end,
            curveForOffset: (laneOffset: number) => {
              // Arc lanes are offset along curve normals to keep concentric non-intersecting turns.
              const startY = row.centerY + PIPE_RENDER_NUDGE_PX + laneOffset;
              const tickX = turnTickX - (dirSign * laneOffset);
              return firstHalfTurnCurve(rowEdgeX, startY, tickX, turnMidY);
            }
          };
        });

        const rowTailSlice = (() => {
          for (let index = slices.length - 1; index >= 0; index -= 1) {
            const slice = slices[index]!;
            if (Math.abs(slice.right - slice.left) > 0.35) return slice;
          }
          return null;
        })();
        const rowTailIds = rowTailSlice ? pipeIdsForSlice(rowTailSlice) : [DEFAULT_PIPE_ID];

        let prevTurnIds = boundarySlices.length
          ? pipeIdsForSlice(boundarySlices[boundarySlices.length - 1]!)
          : (() => {
              const incoming = nextRowSlices?.[0] ? pipeIdsForSlice(nextRowSlices[0]) : [DEFAULT_PIPE_ID];
              return incoming.length > 1 ? [...incoming].reverse() : incoming;
            })();
        // If the boundary tick year is default-only, don't let it wipe the lane ordering coming
        // into the turn. Otherwise multi-lane arcs can become arbitrarily ordered relative to
        // the linear lanes and produce visible bulges/kinks at the split point.
        if (actualPipeIds(prevTurnIds).length === 0 && actualPipeIds(rowTailIds).length > 0) {
          prevTurnIds = rowTailIds;
        }

        const secondHalfEntries: ArcEntry[] = [];
        for (const turnSlice of [...turnYearVisual.slices].sort((left, right) => left.startMs - right.startMs)) {
          const ids = turnSlice.activePhases.length > 0
            ? stablePhaseIdOrder(prevTurnIds, turnSlice.activePhases)
            : [DEFAULT_PIPE_ID];
          prevTurnIds = ids;
          const fractions = sliceFractionsWithinVisual(turnSlice, turnYearVisual);
          secondHalfEntries.push({
            ids,
            startFrac: fractions.start,
            endFrac: fractions.end,
            curveForOffset: (laneOffset: number) => {
              const tickX = turnTickX - (dirSign * laneOffset);
              // Full turn flips lane stack top<->bottom at the next row edge.
              const rowStartY = nextRow.centerY + PIPE_RENDER_NUDGE_PX - laneOffset;
              return secondHalfTurnCurve(tickX, turnMidY, rowEdgeX, rowStartY);
            }
          });
        }

        const arcEntries: ArcEntry[] = [...firstHalfEntries, ...secondHalfEntries];

	        // Mirror the row transition style in arcs:
	        // - trim a small window around each boundary
	        // - bridge the gap with a short symmetric elbow
	        const startTrimByIndex = new Array(arcEntries.length).fill(0) as number[];
	        const endTrimByIndex = new Array(arcEntries.length).fill(0) as number[];
        type ArcBoundaryBridge = {
          curve: CubicBezier;
          overlay: boolean;
          kind: 'continuation' | 'start' | 'end';
          compact: boolean;
          edge?: 'start' | 'end';
        };
	        type ArcBoundaryMeta = {
	          entryIndex: number;
	          kind: 'continuation' | 'start' | 'end';
	          leftPresent: boolean;
	          rightPresent: boolean;
	          leftCenter: number;
	          rightCenter: number;
	          leftEntry: ArcEntry;
	          rightEntry: ArcEntry;
	          boundaryFrac: number;
	          leftCurve: CubicBezier;
	          rightCurve: CubicBezier;
	          leftBoundaryT: number;
	          rightBoundaryT: number;
	          leftBoundaryPoint: BezierPoint;
	          rightBoundaryPoint: BezierPoint;
	          leftTangent: BezierPoint;
	          rightTangent: BezierPoint;
	          spanPx: number;
	          compact: boolean;
	        };
        const boundaryMetas: ArcBoundaryMeta[] = [];
        const boundaryBridges: Array<ArcBoundaryBridge | null> = new Array(Math.max(0, arcEntries.length - 1)).fill(null);
        const arcEdgeBridges: ArcBoundaryBridge[] = [];

	        for (let entryIndex = 0; entryIndex < arcEntries.length - 1; entryIndex += 1) {
	          const leftEntry = arcEntries[entryIndex]!;
	          const rightEntry = arcEntries[entryIndex + 1]!;
	          const leftActual = actualPipeIds(leftEntry.ids);
	          const rightActual = actualPipeIds(rightEntry.ids);
	          const unionOrder = transitionPhaseOrder(leftActual, rightActual);
	          if (!unionOrder.includes(phaseId)) continue;

	          const leftPresent = leftActual.includes(phaseId);
	          const rightPresent = rightActual.includes(phaseId);
	          if (!leftPresent && !rightPresent) continue;

	          const leftCenter = getPhaseCenter('left', phaseId, unionOrder, leftActual, 0);
	          const rightCenter = getPhaseCenter('right', phaseId, unionOrder, rightActual, 0);
	          const kind = leftPresent && rightPresent ? 'continuation' : (leftPresent ? 'end' : 'start');
	          if (leftPresent === rightPresent && Math.abs(leftCenter - rightCenter) <= 0.01) continue;

	          const leftCurve = leftEntry.curveForOffset(leftCenter);
	          const rightCurve = rightEntry.curveForOffset(rightCenter);
	          const boundaryFrac = clampNumber((leftEntry.endFrac + rightEntry.startFrac) / 2, 0, 1);

	          const boundaryLeftT = cubicLengthFractions(leftCurve, boundaryFrac);
	          const boundaryRightT = cubicLengthFractions(rightCurve, boundaryFrac);
	          const boundaryLeftPoint = cubicPoint(leftCurve, boundaryLeftT);
	          const boundaryRightPoint = cubicPoint(rightCurve, boundaryRightT);

	          const boundaryDistance = Math.hypot(boundaryRightPoint.x - boundaryLeftPoint.x, boundaryRightPoint.y - boundaryLeftPoint.y);
	          if (boundaryDistance <= 0.05 && (leftPresent !== rightPresent)) {
	            continue;
	          }

	          const leftLen = cubicApproxLength(leftCurve);
	          const rightLen = cubicApproxLength(rightCurve);
	          const len = Math.max(1, Math.min(leftLen, rightLen));
	          const leftFracSpan = Math.max(0, leftEntry.endFrac - leftEntry.startFrac);
	          const rightFracSpan = Math.max(0, rightEntry.endFrac - rightEntry.startFrac);
	          const localLenPx = len * Math.min(1, leftFracSpan + rightFracSpan);
	          const compact = localLenPx < PHASE_TRANSITION_MIN_RENDER_PX;
	          const spanPx = clampNumber(transitionTrimSpanPx({
	            localLenPx,
	            dyPx: rightCenter - leftCenter,
	            compact
	          }), 0.9, Math.min(PHASE_PIPE_TRANSITION_PX * 0.72, Math.max(1, localLenPx * 0.45)));
	          const trimFrac = clampNumber(spanPx / len, 0.004, 0.06);

	          const leftTangent = cubicTangentUnit(leftCurve, boundaryLeftT);
	          const rightTangent = cubicTangentUnit(rightCurve, boundaryRightT);
	          if (leftPresent) {
	            endTrimByIndex[entryIndex] = Math.max(endTrimByIndex[entryIndex]!, trimFrac);
	          }
	          if (rightPresent) {
	            startTrimByIndex[entryIndex + 1] = Math.max(startTrimByIndex[entryIndex + 1]!, trimFrac);
	          }

	          boundaryMetas.push({
	            entryIndex,
	            kind,
	            leftPresent,
	            rightPresent,
	            leftCenter,
	            rightCenter,
	            leftEntry,
	            rightEntry,
	            boundaryFrac,
	            leftCurve,
	            rightCurve,
	            leftBoundaryT: boundaryLeftT,
	            rightBoundaryT: boundaryRightT,
	            leftBoundaryPoint: boundaryLeftPoint,
	            rightBoundaryPoint: boundaryRightPoint,
	            leftTangent,
	            rightTangent,
	            spanPx,
	            compact
	          });
	        }

        const suppressedArcBridgeIndices = new Set<number>();
        const compactArcMetas = boundaryMetas
          .filter((meta) => meta.compact)
          .sort((left, right) => left.entryIndex - right.entryIndex);
        const compactArcClusters: ArcBoundaryMeta[][] = [];
        compactArcMetas.forEach((meta) => {
          const previousCluster = compactArcClusters[compactArcClusters.length - 1];
          const previousMeta = previousCluster?.[previousCluster.length - 1] ?? null;
          if (!previousCluster || !previousMeta || meta.entryIndex > previousMeta.entryIndex + 1) {
            compactArcClusters.push([meta]);
            return;
          }
          previousCluster.push(meta);
        });
        compactArcClusters.forEach((cluster) => {
          if (cluster.length < 2) return;
          cluster.forEach((meta) => {
            if (meta.kind === 'continuation') return;
            suppressedArcBridgeIndices.add(meta.entryIndex);
            if (meta.leftPresent) endTrimByIndex[meta.entryIndex] = 0;
            if (meta.rightPresent) startTrimByIndex[meta.entryIndex + 1] = 0;
          });
        });

        const rowTailActual = actualPipeIds(rowTailIds);
        const startCompactBoundaryIndices: number[] = [];
        for (let entryIndex = 0; entryIndex < arcEntries.length - 1; entryIndex += 1) {
          const leftActual = actualPipeIds(arcEntries[entryIndex]!.ids);
          const rightActual = actualPipeIds(arcEntries[entryIndex + 1]!.ids);
          const setChanges = leftActual.length !== rightActual.length
            || leftActual.some((id, index) => id !== rightActual[index]);
          if (!setChanges) {
            if (entryIndex === 0) continue;
            break;
          }
          const leftCurve = arcEntries[entryIndex]!.curveForOffset(0);
          const rightCurve = arcEntries[entryIndex + 1]!.curveForOffset(0);
          const leftLen = Math.max(1, cubicApproxLength(leftCurve)) * Math.max(0, arcEntries[entryIndex]!.endFrac - arcEntries[entryIndex]!.startFrac);
          const rightLen = Math.max(1, cubicApproxLength(rightCurve)) * Math.max(0, arcEntries[entryIndex + 1]!.endFrac - arcEntries[entryIndex + 1]!.startFrac);
          const localLenPx = leftLen + rightLen;
          if (localLenPx >= PHASE_TRANSITION_MIN_RENDER_PX) {
            if (entryIndex === 0) continue;
            break;
          }
          if (entryIndex > 0 && entryIndex !== (startCompactBoundaryIndices[startCompactBoundaryIndices.length - 1]! + 1)) break;
          startCompactBoundaryIndices.push(entryIndex);
        }
        const startCompactClusterEndEntryIndex = startCompactBoundaryIndices.length
          ? (startCompactBoundaryIndices[startCompactBoundaryIndices.length - 1]! + 1)
          : -1;
        const nextRowStartCompactBoundaryIndices: number[] = [];
        if (nextRowSlices && nextRowSlices.length > 1) {
          for (let sliceIndex = 0; sliceIndex < nextRowSlices.length - 1; sliceIndex += 1) {
            const leftSlice = nextRowSlices[sliceIndex]!;
            const rightSlice = nextRowSlices[sliceIndex + 1]!;
            const leftActual = actualPipeIds(pipeIdsForSlice(leftSlice));
            const rightActual = actualPipeIds(pipeIdsForSlice(rightSlice));
            const setChanges = leftActual.length !== rightActual.length
              || leftActual.some((id, index) => id !== rightActual[index]);
            if (!setChanges) {
              if (sliceIndex === 0) continue;
              break;
            }
            const localLenPx = Math.abs(leftSlice.right - leftSlice.left) + Math.abs(rightSlice.right - rightSlice.left);
            if (localLenPx >= PHASE_TRANSITION_MIN_RENDER_PX) {
              if (sliceIndex === 0) continue;
              break;
            }
            if (sliceIndex > 0 && sliceIndex !== (nextRowStartCompactBoundaryIndices[nextRowStartCompactBoundaryIndices.length - 1]! + 1)) break;
            nextRowStartCompactBoundaryIndices.push(sliceIndex);
          }
        }
        const hasCompactNextRowStartCluster = nextRowStartCompactBoundaryIndices.length > 0;

        for (let entryIndex = 0; entryIndex < arcEntries.length; entryIndex += 1) {
          const entry = arcEntries[entryIndex]!;
          const laneIndex = entry.ids.indexOf(phaseId);
	          if (laneIndex === -1) continue;
	          const segmentFrac = Math.max(0, entry.endFrac - entry.startFrac);
	          const totalTrimFrac = (startTrimByIndex[entryIndex] ?? 0) + (endTrimByIndex[entryIndex] ?? 0);
	          const maxTrimFrac = Math.max(0, segmentFrac - 0.0008);
	          if (totalTrimFrac <= maxTrimFrac || totalTrimFrac <= 0) continue;
	          const scale = maxTrimFrac / totalTrimFrac;
	          startTrimByIndex[entryIndex] = (startTrimByIndex[entryIndex] ?? 0) * scale;
          endTrimByIndex[entryIndex] = (endTrimByIndex[entryIndex] ?? 0) * scale;
        }

        for (let entryIndex = 0; entryIndex < arcEntries.length; entryIndex += 1) {
          const entry = arcEntries[entryIndex]!;
          const laneIndex = entry.ids.indexOf(phaseId);
          if (laneIndex === -1) continue;

          const startTrimFrac = startTrimByIndex[entryIndex] ?? 0;
          const endTrimFrac = endTrimByIndex[entryIndex] ?? 0;
          if (startTrimFrac <= 0 || endTrimFrac <= 0) continue;

          const offsets = pipeOffsets(entry.ids.length);
          const laneOffset = offsets[laneIndex] ?? 0;
          const curve = entry.curveForOffset(laneOffset);
          const curveLen = Math.max(1, cubicApproxLength(curve));
          const totalLenPx = curveLen * Math.max(0, entry.endFrac - entry.startFrac);
          const collapsed = collapseTinyResidualSpanPx(
            startTrimFrac * curveLen,
            endTrimFrac * curveLen,
            totalLenPx,
            PHASE_INLINE_FRAGMENT_MIN_PX
          );
          startTrimByIndex[entryIndex] = collapsed.startTrimPx / curveLen;
          endTrimByIndex[entryIndex] = collapsed.endTrimPx / curveLen;
        }

        const lastNonZeroSlice = (() => {
          for (let index = slices.length - 1; index >= 0; index -= 1) {
            const slice = slices[index]!;
            if (Math.abs(slice.right - slice.left) > 0.35) return slice;
          }
          return null;
        })();
        const nextRowFirstSlice = nextRowSlices?.[0] ?? null;

        const renderCompactStartCluster = () => {
          if (!lastNonZeroSlice || startCompactClusterEndEntryIndex < 0) return false;

          const clusterEntries = arcEntries.slice(0, startCompactClusterEndEntryIndex + 1);
          if (!clusterEntries.length) return false;

          const rowActual = actualPipeIds(pipeIdsForSlice(lastNonZeroSlice));
          const includeRowTail = compactRowEndStartSliceIndex >= 0;
          const rowClusterStartIndex = includeRowTail
            ? Math.max(0, compactRowEndStartSliceIndex - 1)
            : -1;
          const clusterRowSlices = includeRowTail ? slices.slice(rowClusterStartIndex) : [];
          const rowStartPosBySliceIndex = clusterRowSlices.map((slice) => (((row.direction === 'ltr' ? slice.left : slice.right) - rowEdgeX) * dirSign));
          const rowEndPosBySliceIndex = clusterRowSlices.map((slice) => (((row.direction === 'ltr' ? slice.right : slice.left) - rowEdgeX) * dirSign));
          const rowActualBySliceIndex = clusterRowSlices.map((slice) => actualPipeIds(pipeIdsForSlice(slice)));
          const clusterOrder = clusterEntries.reduce(
            (order, entry) => transitionPhaseOrder(order, actualPipeIds(entry.ids)),
            [...rowActual]
          );
          if (!clusterOrder.includes(phaseId)) return false;

          type LocalPhaseEvent = {
            boundaryPos: number;
            startPos: number;
            endPos: number;
            leftPresent: boolean;
            rightPresent: boolean;
            leftCenter: number;
            rightCenter: number;
          };

          const entryStarts: number[] = [];
          const entryEnds: number[] = [];
          let cursorPos = 0;
          for (const entry of clusterEntries) {
            entryStarts.push(cursorPos);
            const curve = entry.curveForOffset(0);
            const segLen = Math.max(1, cubicApproxLength(curve)) * Math.max(0, entry.endFrac - entry.startFrac);
            cursorPos += segLen;
            entryEnds.push(cursorPos);
          }
          const clusterEndPos = cursorPos;
          if (clusterEndPos <= 0.5) return false;

          const evalProjectedOffsets = (phaseOffsets: Map<string, number>) => {
            const activeOrder = clusterOrder.filter((id) => phaseOffsets.has(id));
            if (activeOrder.length <= 1) return phaseOffsets;
            const midIndex = (activeOrder.length - 1) / 2;
            const anchorOffset = Number.isInteger(midIndex)
              ? (phaseOffsets.get(activeOrder[midIndex]!) ?? 0)
              : (((phaseOffsets.get(activeOrder[Math.floor(midIndex)]!) ?? 0) + (phaseOffsets.get(activeOrder[Math.ceil(midIndex)]!) ?? 0)) / 2);
            const base = anchorOffset - (midIndex * PHASE_PIPE_HEIGHT_PX);
            const projected = new Map<string, number>();
            activeOrder.forEach((id, index) => projected.set(id, base + (index * PHASE_PIPE_HEIGHT_PX)));
            return projected;
          };

          const evalBounded = (xs: number[], ys: number[], x: number) => {
            if (xs.length === 0) return 0;
            if (x <= xs[0]!) return ys[0]!;
            if (x >= xs[xs.length - 1]!) return ys[ys.length - 1]!;
            for (let index = 1; index < xs.length; index += 1) {
              if (x <= xs[index]!) {
                const span = Math.max(1e-6, xs[index]! - xs[index - 1]!);
                const t = (x - xs[index - 1]!) / span;
                const smooth = smootherStep01(t);
                return ys[index - 1]! + ((ys[index]! - ys[index - 1]!) * smooth);
              }
            }
            return ys[ys.length - 1]!;
          };

          const phaseData = new Map<string, { startPos: number; endPos: number; xs: number[]; ys: number[] }>();
          clusterOrder.forEach((clusterPhaseId) => {
            const anchors = new Map<number, number>();
            const events: LocalPhaseEvent[] = [];

            const firstActual = actualPipeIds(clusterEntries[0]!.ids);
            const rowUnion = transitionPhaseOrder(rowActual, firstActual);
            if (rowUnion.includes(clusterPhaseId)) {
              const rowCenter = getPhaseCenter('left', clusterPhaseId, rowUnion, rowActual, 0);
              anchors.set(0, rowCenter);
            }

            clusterRowSlices.forEach((_, localIndex) => {
              const actual = rowActualBySliceIndex[localIndex] ?? [];
              const laneIndex = actual.indexOf(clusterPhaseId);
              if (laneIndex === -1) return;
              const centers = getLaneCenters(actual);
              const center = centers[laneIndex] ?? 0;
              const startPos = rowStartPosBySliceIndex[localIndex] ?? 0;
              const endPos = rowEndPosBySliceIndex[localIndex] ?? 0;
              const midPos = (startPos + endPos) / 2;
              const width = Math.abs(endPos - startPos);
              if (localIndex === 0 || width >= (PHASE_PIPE_HEIGHT_PX * 2)) {
                anchors.set(midPos, center);
              }
            });

            compactRowEndBoundaryMetas.forEach((meta) => {
              const leftSlice = slices[meta.sliceIndex]!;
              const rightSlice = slices[meta.sliceIndex + 1]!;
              const leftActual = actualPipeIds(pipeIdsForSlice(leftSlice));
              const rightActual = actualPipeIds(pipeIdsForSlice(rightSlice));
              const unionOrder = transitionPhaseOrder(leftActual, rightActual);
              if (!unionOrder.includes(clusterPhaseId)) return;
              const leftPresent = leftActual.includes(clusterPhaseId);
              const rightPresent = rightActual.includes(clusterPhaseId);
              if (!leftPresent && !rightPresent) return;
              const boundaryPos = (meta.boundaryX - rowEdgeX) * dirSign;
              const leftCenter = getPhaseCenter('left', clusterPhaseId, unionOrder, leftActual, 0);
              const rightCenter = getPhaseCenter('right', clusterPhaseId, unionOrder, rightActual, 0);
              anchors.set(boundaryPos, (leftCenter + rightCenter) / 2);
            });

            for (let entryIndex = 0; entryIndex < clusterEntries.length - 1; entryIndex += 1) {
              const leftActual = actualPipeIds(clusterEntries[entryIndex]!.ids);
              const rightActual = actualPipeIds(clusterEntries[entryIndex + 1]!.ids);
              const unionOrder = transitionPhaseOrder(leftActual, rightActual);
              if (!unionOrder.includes(clusterPhaseId)) continue;
              const leftPresent = leftActual.includes(clusterPhaseId);
              const rightPresent = rightActual.includes(clusterPhaseId);
              if (!leftPresent && !rightPresent) continue;

              const leftCenter = getPhaseCenter('left', clusterPhaseId, unionOrder, leftActual, 0);
              const rightCenter = getPhaseCenter('right', clusterPhaseId, unionOrder, rightActual, 0);
              if (leftPresent === rightPresent && Math.abs(leftCenter - rightCenter) <= 0.01) continue;

              const boundaryPos = entryEnds[entryIndex]!;
              const localLenPx = (entryEnds[entryIndex]! - entryStarts[entryIndex]!) + (entryEnds[entryIndex + 1]! - entryStarts[entryIndex + 1]!);
              const compact = localLenPx < PHASE_TRANSITION_MIN_RENDER_PX;
              const spanPx = transitionTrimSpanPx({
                localLenPx,
                dyPx: rightCenter - leftCenter,
                compact
              });
              events.push({
                boundaryPos,
                startPos: clampNumber(boundaryPos - spanPx, 0, boundaryPos),
                endPos: clampNumber(boundaryPos + spanPx, boundaryPos, clusterEndPos),
                leftPresent,
                rightPresent,
                leftCenter,
                rightCenter
              });
              anchors.set(boundaryPos, (leftCenter + rightCenter) / 2);
            }

            const presentEntryIndices = clusterEntries
              .map((entry, index) => (actualPipeIds(entry.ids).includes(clusterPhaseId) ? index : -1))
              .filter((index) => index >= 0);

            if (!presentEntryIndices.length && !events.length) return;

            const firstPresentIndex = presentEntryIndices[0] ?? -1;
            const lastPresentIndex = presentEntryIndices[presentEntryIndices.length - 1] ?? -1;
            let startPos = Math.min(
              events[0]?.startPos ?? Number.POSITIVE_INFINITY,
              firstPresentIndex >= 0 ? entryStarts[firstPresentIndex]! : Number.POSITIVE_INFINITY
            );
            let endPos = Math.max(
              events[events.length - 1]?.endPos ?? Number.NEGATIVE_INFINITY,
              lastPresentIndex >= 0 ? entryEnds[lastPresentIndex]! : Number.NEGATIVE_INFINITY
            );
            clusterRowSlices.forEach((_, localIndex) => {
              const actual = rowActualBySliceIndex[localIndex] ?? [];
              if (!actual.includes(clusterPhaseId)) return;
              startPos = Math.min(startPos, rowStartPosBySliceIndex[localIndex] ?? 0);
              endPos = Math.max(endPos, rowEndPosBySliceIndex[localIndex] ?? 0);
            });
            if (!Number.isFinite(startPos) || !Number.isFinite(endPos) || endPos <= startPos + 0.01) return;

            if (firstPresentIndex >= 0) {
              const firstCenters = getLaneCenters(actualPipeIds(clusterEntries[firstPresentIndex]!.ids));
              const firstLaneIndex = actualPipeIds(clusterEntries[firstPresentIndex]!.ids).indexOf(clusterPhaseId);
              anchors.set(startPos, firstCenters[firstLaneIndex] ?? 0);
            }
            if (lastPresentIndex >= 0) {
              const lastCenters = getLaneCenters(actualPipeIds(clusterEntries[lastPresentIndex]!.ids));
              const lastLaneIndex = actualPipeIds(clusterEntries[lastPresentIndex]!.ids).indexOf(clusterPhaseId);
              anchors.set(endPos, lastCenters[lastLaneIndex] ?? 0);
            }
            if (firstPresentIndex === -1 && events.length > 0) {
              const firstEvent = events[0]!;
              const fallbackStartCenter = firstEvent.rightPresent ? firstEvent.rightCenter : firstEvent.leftCenter;
              const fallbackEndCenter = events[events.length - 1]!.leftPresent
                ? events[events.length - 1]!.leftCenter
                : events[events.length - 1]!.rightCenter;
              anchors.set(startPos, fallbackStartCenter);
              anchors.set(endPos, fallbackEndCenter);
            }

            presentEntryIndices.forEach((entryIndex) => {
              const midPos = (entryStarts[entryIndex]! + entryEnds[entryIndex]!) / 2;
              if ((entryEnds[entryIndex]! - entryStarts[entryIndex]!) < (PHASE_PIPE_HEIGHT_PX * 1.8)) return;
              const actual = actualPipeIds(clusterEntries[entryIndex]!.ids);
              const laneIndex = actual.indexOf(clusterPhaseId);
              const centers = getLaneCenters(actual);
              anchors.set(midPos, centers[laneIndex] ?? 0);
            });

            const sortedAnchors = [...anchors.entries()]
              .sort((left, right) => left[0] - right[0])
              .filter((entry, index, arr) => index === 0 || Math.abs(entry[0] - arr[index - 1]![0]) > 0.01);
            if (sortedAnchors.length < 2) return;

            phaseData.set(clusterPhaseId, {
              startPos,
              endPos,
              xs: sortedAnchors.map(([x]) => x),
              ys: sortedAnchors.map(([, y]) => y)
            });
          });

          const currentPhase = phaseData.get(phaseId);
          if (!currentPhase) return false;

          const clusterPoints: BezierPoint[] = [];
          const stepCount = Math.max(8, Math.ceil((currentPhase.endPos - currentPhase.startPos) / 0.8));
          for (let step = 0; step <= stepCount; step += 1) {
            const pos = currentPhase.startPos + (((currentPhase.endPos - currentPhase.startPos) * step) / stepCount);
            const rawOffsets = new Map<string, number>();
            phaseData.forEach((data, clusterPhaseId) => {
              if (pos < data.startPos - 0.01 || pos > data.endPos + 0.01) return;
              rawOffsets.set(clusterPhaseId, evalBounded(data.xs, data.ys, pos));
            });
            const projectedOffsets = evalProjectedOffsets(rawOffsets);
            const offset = projectedOffsets.get(phaseId);
            if (offset == null) continue;

            if (pos < -0.01) {
              clusterPoints.push({
                x: rowEdgeX + (dirSign * pos),
                y: row.centerY + PIPE_RENDER_NUDGE_PX + offset
              });
              continue;
            }

            if (pos <= 0.01) {
              clusterPoints.push({
                x: rowEdgeX,
                y: row.centerY + PIPE_RENDER_NUDGE_PX + offset
              });
              continue;
            }

            let entryIndex = clusterEntries.length - 1;
            for (let index = 0; index < clusterEntries.length; index += 1) {
              if (pos <= entryEnds[index]! + 0.01) {
                entryIndex = index;
                break;
              }
            }
            const entry = clusterEntries[entryIndex]!;
            const startPosForEntry = entryStarts[entryIndex]!;
            const endPosForEntry = entryEnds[entryIndex]!;
            const localFrac = endPosForEntry <= startPosForEntry + 0.01
              ? entry.endFrac
              : (entry.startFrac + (((entry.endFrac - entry.startFrac) * (pos - startPosForEntry)) / (endPosForEntry - startPosForEntry)));
            const curve = entry.curveForOffset(offset);
            const curveT = cubicLengthFractions(curve, clampNumber(localFrac, entry.startFrac, entry.endFrac));
            const point = cubicPoint(curve, curveT);
            clusterPoints.push({
              x: point.x,
              y: point.y
            });
          }

          if (clusterPoints.length < 2) return false;
          if (includeRowTail) compactTurnClusterRowStartSliceIndex = rowClusterStartIndex;
          appendSmoothPointsToLayer('main', clusterPoints);
          return true;
        };

	        const pushArcEdgeBridge = (args: {
	          leftActual: string[];
	          rightActual: string[];
	          leftPoint: BezierPoint;
	          rightPoint: BezierPoint;
	          leftTangent: BezierPoint;
	          rightTangent: BezierPoint;
	          arcTrimIndex: number;
	          arcTrimSide: 'start' | 'end';
	          arcCurve: CubicBezier;
	          arcPresent: boolean;
	          spanPx: number;
	          compact: boolean;
	        }) => {
	          const order = transitionPhaseOrder(args.leftActual, args.rightActual);
	          if (!order.includes(phaseId)) return;

	          const leftPresent = args.leftActual.includes(phaseId);
	          const rightPresent = args.rightActual.includes(phaseId);
	          if (!leftPresent && !rightPresent) return;

	          const kind = leftPresent && rightPresent
	            ? 'continuation'
	            : (leftPresent ? 'end' : 'start');
	          if (isSinglePhaseToDefaultTransition({ kind, leftActual: args.leftActual, rightActual: args.rightActual, phaseId })) return;

	          const leftCenter = getPhaseCenter('left', phaseId, order, args.leftActual, 0);
	          const rightCenter = getPhaseCenter('right', phaseId, order, args.rightActual, 0);
	          // Only generate explicit edge connectors when the phase actually starts/ends or
	          // changes lanes. When the centerline stays in the same lane, the arc/row segments
	          // meet directly (especially with square caps), and a connector introduces bumps.
	          const needsBridge = leftPresent !== rightPresent || Math.abs(leftCenter - rightCenter) > 0.01;
	          if (!needsBridge) return;

	          // Keep same-phase stroke segments perfectly continuous across boundaries even when
	          // connectors are painted in a different z-layer. Overlap the connector into the
	          // present-side segments by a tiny amount so we don't get 1px holes at joins.
		          const seamOverlapPx = args.compact ? 0.08 : PHASE_TRANSITION_SEAM_OVERLAP_PX;
		          const startOverlapPx = leftPresent ? seamOverlapPx : 0;
		          const endOverlapPx = rightPresent ? seamOverlapPx : 0;
		          const startPoint = snapHalfPxPoint(offsetPointAlongTangent(args.leftPoint, args.leftTangent, -startOverlapPx));
		          const endPoint = snapHalfPxPoint(offsetPointAlongTangent(args.rightPoint, args.rightTangent, endOverlapPx));

	          arcEdgeBridges.push({
	            curve: buildCenterlineTransition(
	              startPoint,
	              endPoint,
	              args.leftTangent,
	              args.rightTangent,
	              args.spanPx,
	              args.compact
	            ),
	            overlay: kind === 'continuation',
	            kind,
              compact: args.compact,
              edge: args.arcTrimSide
	          });
	        };

        const renderedCompactStartCluster = renderCompactStartCluster();

        if (lastNonZeroSlice && arcEntries.length > 0 && !renderedCompactStartCluster) {
          const leftActual = actualPipeIds(pipeIdsForSlice(lastNonZeroSlice));
          const rightActual = actualPipeIds(arcEntries[0]!.ids);
          const order = transitionPhaseOrder(leftActual, rightActual);
          if (order.includes(phaseId) && (leftActual.includes(phaseId) || rightActual.includes(phaseId))) {
            const leftCenter = centerlineForPhaseInLayout(order, leftActual, phaseId);
            const rightCenter = centerlineForPhaseInLayout(order, rightActual, phaseId);
            const leftPresent = leftActual.includes(phaseId);
            const rightPresent = rightActual.includes(phaseId);
            const arcCurve = arcEntries[0]!.curveForOffset(rightCenter);
            const arcLen = Math.max(1, cubicApproxLength(arcCurve));
            const rowLen = Math.max(1, Math.abs(lastNonZeroSlice.right - lastNonZeroSlice.left));
	            // Use total available runway across the row+arc edge so entry/exit transitions stay
	            // symmetric even when one side is much shorter (common with responsive widths).
	            const localLenPx = rowLen + arcLen;
            if (localLenPx >= PHASE_TRANSITION_COMPACT_MIN_PX) {
              const compact = localLenPx < PHASE_TRANSITION_MIN_RENDER_PX;
              const spanPx = transitionTrimSpanPx({
                localLenPx,
                dyPx: rightCenter - leftCenter,
                compact
              });
              // Edge transitions are visually sensitive in the arc. Keep seam overlap minimal
              // so we don't get small triangular wedges where adjacent lanes touch.
              const seam = 0.25;
              const rightSpanPx = rightPresent ? (spanPx + seam) : 0;
              // Keep split/merge transitions out of the linear section at the row edge. The arc
              // itself provides the necessary runway, and starting the elbow inside the row
              // creates visible wedges (e.g. amber "blob" appearing before the arc).
              const leftPoint = { x: snapHalfPx(rowEdgeX), y: row.centerY + PIPE_RENDER_NUDGE_PX + leftCenter };
              const rightFrac = clampNumber(rightSpanPx / arcLen, 0, 0.12);
              const rightT = cubicLengthFractions(arcCurve, rightFrac);
              const rightPoint = cubicPoint(arcCurve, rightT);
              const rightTangent = cubicTangentUnit(arcCurve, rightT);
              const needsBridge = leftPresent !== rightPresent
                || Math.abs(leftCenter - rightCenter) > 0.01
                || Math.hypot(rightPoint.x - leftPoint.x, rightPoint.y - leftPoint.y) > 0.35;

              if (needsBridge) {
                pushArcEdgeBridge({
                  leftActual,
                  rightActual,
                  leftPoint,
                  rightPoint,
                  leftTangent: { x: dirSign, y: 0 },
                  rightTangent,
                  arcTrimIndex: 0,
                  arcTrimSide: 'start',
                  arcCurve,
                  arcPresent: rightPresent,
                  spanPx,
                  compact
                });
              }
            }
          }
        }

        if (nextRowFirstSlice && arcEntries.length > 0) {
          const leftActual = actualPipeIds(arcEntries[arcEntries.length - 1]!.ids);
          const rightActual = actualPipeIds(pipeIdsForSlice(nextRowFirstSlice));
          const order = transitionPhaseOrder(leftActual, rightActual);
          if (order.includes(phaseId) && (leftActual.includes(phaseId) || rightActual.includes(phaseId))) {
            const leftCenter = centerlineForPhaseInLayout(order, leftActual, phaseId);
            const rightCenter = centerlineForPhaseInLayout(order, rightActual, phaseId);
            const leftPresent = leftActual.includes(phaseId);
            const rightPresent = rightActual.includes(phaseId);
            const arcCurve = arcEntries[arcEntries.length - 1]!.curveForOffset(leftCenter);
            const arcLen = Math.max(1, cubicApproxLength(arcCurve));
            const rowLen = Math.max(1, Math.abs(nextRowFirstSlice.right - nextRowFirstSlice.left));
	            const localLenPx = rowLen + arcLen;
            if (localLenPx >= PHASE_TRANSITION_COMPACT_MIN_PX) {
              const compact = localLenPx < PHASE_TRANSITION_MIN_RENDER_PX;
              const spanPx = transitionTrimSpanPx({
                localLenPx,
                dyPx: rightCenter - leftCenter,
                compact
              });
              const seam = 0.25;
              const leftSpanPx = leftPresent ? (spanPx + seam) : 0;
              const leftFrac = clampNumber(1 - (leftSpanPx / arcLen), 0, 1);
              const leftT = cubicLengthFractions(arcCurve, leftFrac);
              const leftPoint = cubicPoint(arcCurve, leftT);
              const leftTangent = cubicTangentUnit(arcCurve, leftT);
              const nextDirSign = nextRow.direction === 'ltr' ? 1 : -1;
              // Mirror the enter rule: terminate at the row edge so arc-runway contains the elbow.
              const rightPoint = { x: snapHalfPx(rowEdgeX), y: nextRow.centerY + PIPE_RENDER_NUDGE_PX + rightCenter };
              const needsBridge = leftPresent !== rightPresent
                || Math.abs(leftCenter - rightCenter) > 0.01
                || Math.hypot(rightPoint.x - leftPoint.x, rightPoint.y - leftPoint.y) > 0.35;

              if (needsBridge) {
                pushArcEdgeBridge({
                  leftActual,
                  rightActual,
                  leftPoint,
                  rightPoint,
                  leftTangent,
                  rightTangent: { x: nextDirSign, y: 0 },
                  arcTrimIndex: arcEntries.length - 1,
                  arcTrimSide: 'end',
                  arcCurve,
                  arcPresent: leftPresent,
                  spanPx,
                  compact
                });
              }
            }
          }
        }

        for (const meta of boundaryMetas) {
	          const {
	            entryIndex,
	            kind,
	            leftPresent,
	            rightPresent,
	            leftEntry,
	            rightEntry,
	            boundaryFrac,
	            leftCurve,
	            rightCurve,
	            spanPx,
	            compact
	          } = meta;
	          const leftEdge = !leftPresent
	            ? clampNumber(
	                boundaryFrac - (startTrimByIndex[entryIndex + 1] ?? 0),
	                leftEntry.startFrac,
	                leftEntry.endFrac
	              )
	            : clampNumber(leftEntry.endFrac - (endTrimByIndex[entryIndex] ?? 0), leftEntry.startFrac, leftEntry.endFrac);
	          const rightEdge = !rightPresent
	            ? clampNumber(
	                boundaryFrac + (endTrimByIndex[entryIndex] ?? 0),
	                rightEntry.startFrac,
	                rightEntry.endFrac
	              )
	            : clampNumber(rightEntry.startFrac + (startTrimByIndex[entryIndex + 1] ?? 0), rightEntry.startFrac, rightEntry.endFrac);
	          const leftEdgeT = cubicLengthFractions(leftCurve, leftEdge);
	          const rightEdgeT = cubicLengthFractions(rightCurve, rightEdge);
	          const leftPoint = cubicPoint(leftCurve, leftEdgeT);
	          const rightPoint = cubicPoint(rightCurve, rightEdgeT);
	          if (Math.hypot(rightPoint.x - leftPoint.x, rightPoint.y - leftPoint.y) <= 0.05) {
	            continue;
	          }
	          // Use tangents at the trimmed join points so the bridge meets the arc segments
	          // with a smooth C1 join (prevents wedges/dents at split points).
	          const leftTangent = cubicTangentUnit(leftCurve, leftEdgeT);
	          const rightTangent = cubicTangentUnit(rightCurve, rightEdgeT);
	          // Overlap connectors slightly into the neighboring arc segments to avoid AA seams.
	          const seamOverlapPx = compact ? 0.08 : PHASE_TRANSITION_SEAM_OVERLAP_PX;
	          const startOverlapPx = leftPresent ? seamOverlapPx : 0;
	          const endOverlapPx = rightPresent ? seamOverlapPx : 0;
	          const startPoint = snapHalfPxPoint(offsetPointAlongTangent(leftPoint, leftTangent, -startOverlapPx));
	          const endPoint = snapHalfPxPoint(offsetPointAlongTangent(rightPoint, rightTangent, endOverlapPx));
	          boundaryBridges[entryIndex] = {
	            curve: buildCenterlineTransition(startPoint, endPoint, leftTangent, rightTangent, spanPx, compact),
	            overlay: kind === 'continuation',
	            kind,
              compact
	          };
        }

        for (let entryIndex = 0; entryIndex < arcEntries.length; entryIndex += 1) {
          if (renderedCompactStartCluster && entryIndex <= startCompactClusterEndEntryIndex) continue;
	          const entry = arcEntries[entryIndex]!;
	          const laneIndex = entry.ids.indexOf(phaseId);
	          if (laneIndex !== -1) {
	            const prevHas = entryIndex > 0 ? arcEntries[entryIndex - 1]!.ids.includes(phaseId) : false;
	            const nextHas = entryIndex < arcEntries.length - 1 ? arcEntries[entryIndex + 1]!.ids.includes(phaseId) : false;
	            const offsets = pipeOffsets(entry.ids.length);
	            const laneOffset = offsets[laneIndex] ?? 0;
	            const curve = entry.curveForOffset(laneOffset);
	            const curveLen = Math.max(1, cubicApproxLength(curve));

	            let startFrac = clampNumber(entry.startFrac + (startTrimByIndex[entryIndex] ?? 0), entry.startFrac, entry.endFrac);
	            let endFrac = clampNumber(entry.endFrac - (endTrimByIndex[entryIndex] ?? 0), entry.startFrac, entry.endFrac);
	            // Inscribed round caps for arc subpaths.
	            if (!prevHas) {
	              const trimPx = arcTerminalTrimPx({
	                curve,
	                fraction: startFrac,
	                side: 'start',
	                capInsetPx: terminalCapInsetPx
	              });
	              const trimFrac = clampNumber(trimPx / curveLen, 0, 0.1);
	              startFrac = clampNumber(startFrac + trimFrac, entry.startFrac, endFrac);
	            }
	            if (!nextHas) {
	              const trimPx = arcTerminalTrimPx({
	                curve,
	                fraction: endFrac,
	                side: 'end',
	                capInsetPx: terminalCapInsetPx
	              });
	              const trimFrac = clampNumber(trimPx / curveLen, 0, 0.1);
	              endFrac = clampNumber(endFrac - trimFrac, startFrac, entry.endFrac);
	            }
	            if (endFrac > startFrac + 0.0005) {
	              appendCurveFraction('main', curve, startFrac, endFrac);
	            }
	          }

        const bridge = boundaryBridges[entryIndex] ?? null;
        if (renderedCompactStartCluster && entryIndex <= (startCompactClusterEndEntryIndex - 1)) continue;
        if (bridge && !suppressedArcBridgeIndices.has(entryIndex)) {
          const bridgeLayer = bridge.compact && bridge.kind !== 'continuation'
            ? 'main'
            : (bridge.overlay ? 'overlay' : 'under');
          appendCubicToLayer(
            bridgeLayer,
            bridge.curve,
            {
              roundStart: bridge.kind === 'start',
              roundEnd: bridge.kind === 'end'
            }
          );
        }
      }

      for (const bridge of arcEdgeBridges) {
        if (renderedCompactStartCluster) continue;
        if (bridge.edge === 'end' && hasCompactNextRowStartCluster && bridge.kind !== 'continuation') continue;
        const bridgeLayer = bridge.compact && bridge.kind !== 'continuation'
          ? 'main'
          : (bridge.overlay ? 'overlay' : 'under');
        appendCubicToLayer(
          bridgeLayer,
          bridge.curve,
          {
            roundStart: bridge.kind === 'start',
            roundEnd: bridge.kind === 'end'
          }
        );
      }
      };

      type RowBoundaryBridge = {
        curve: CubicBezier;
        overlay: boolean;
        continuesAfter: boolean;
        kind: 'continuation' | 'start' | 'end';
      };
	      const rowStartTrimPx = new Array(slices.length).fill(0) as number[];
	      const rowEndTrimPx = new Array(slices.length).fill(0) as number[];
	      const rowBoundaryBridges: Array<RowBoundaryBridge | null> = new Array(Math.max(0, slices.length - 1)).fill(null);

	      type RowBoundaryMeta = {
	        sliceIndex: number;
	        kind: 'continuation' | 'start' | 'end';
	        boundaryX: number;
	        leftPresent: boolean;
	        rightPresent: boolean;
	        leftCenter: number;
	        rightCenter: number;
	        spanPx: number;
	        compact: boolean;
	      };
	      const rowBoundaryMetas: RowBoundaryMeta[] = [];

	      for (let sliceIndex = 0; sliceIndex < slices.length - 1; sliceIndex += 1) {
	        const leftSlice = slices[sliceIndex]!;
	        const rightSlice = slices[sliceIndex + 1]!;
	        const boundaryX = row.direction === 'ltr' ? leftSlice.right : leftSlice.left;
	        const isTurnHandoff = nextRow != null && Math.abs(boundaryX - rowTerminalX) <= 0.01;
	        if (isTurnHandoff) continue;

	        const leftActual = actualPipeIds(pipeIdsForSlice(leftSlice));
	        const rightActual = actualPipeIds(pipeIdsForSlice(rightSlice));
	        const unionOrder = transitionPhaseOrder(leftActual, rightActual);
	        if (!unionOrder.includes(phaseId)) continue;

	        const leftPresent = leftActual.includes(phaseId);
	        const rightPresent = rightActual.includes(phaseId);
	        if (!leftPresent && !rightPresent) continue;

	        const leftCenter = getPhaseCenter('left', phaseId, unionOrder, leftActual, 0);
	        const rightCenter = getPhaseCenter('right', phaseId, unionOrder, rightActual, 0);
	        if (leftPresent === rightPresent && Math.abs(leftCenter - rightCenter) <= 0.25) continue;

	        const kind = leftPresent && rightPresent
	          ? 'continuation'
	          : (leftPresent ? 'end' : 'start');
	        const spanPx = transitionSpanPx(leftSlice, rightSlice);
	        // Use total runway around the boundary rather than `min(left,right)` for "compact"
	        // classification so symmetric 1↔2↔1 changes don't get different shaping.
	        const localLenPx = Math.abs(leftSlice.right - leftSlice.left) + Math.abs(rightSlice.right - rightSlice.left);
	        const compact = localLenPx < PHASE_TRANSITION_MIN_RENDER_PX;
	        if (leftPresent) rowEndTrimPx[sliceIndex] = Math.max(rowEndTrimPx[sliceIndex]!, spanPx);
	        if (rightPresent) rowStartTrimPx[sliceIndex + 1] = Math.max(rowStartTrimPx[sliceIndex + 1]!, spanPx);
	        rowBoundaryMetas.push({
	          sliceIndex,
	          kind,
	          boundaryX,
	          leftPresent,
	          rightPresent,
	          leftCenter,
	          rightCenter,
	          spanPx,
	          compact
	        });
	      }

	      const yBySliceIndex = slices.map((slice) => phaseCenterYForSlice(row, slice, phaseId));

        const compactRowEndBoundaryMetas: RowBoundaryMeta[] = [];
        const sortedRowBoundaryMetasDesc = [...rowBoundaryMetas].sort((left, right) => right.sliceIndex - left.sliceIndex);
        for (const meta of sortedRowBoundaryMetasDesc) {
          const expectedIndex = slices.length - 2 - compactRowEndBoundaryMetas.length;
          if (meta.sliceIndex !== expectedIndex) break;
          if (!meta.compact) break;
          compactRowEndBoundaryMetas.unshift(meta);
        }
        const compactRowEndStartSliceIndex = compactRowEndBoundaryMetas.length
          ? compactRowEndBoundaryMetas[0]!.sliceIndex
          : -1;
        const compactRowStartBoundaryMetas: RowBoundaryMeta[] = [];
        for (const meta of rowBoundaryMetas) {
          const expectedIndex = compactRowStartBoundaryMetas.length;
          if (meta.sliceIndex !== expectedIndex) break;
          if (!meta.compact) break;
          compactRowStartBoundaryMetas.push(meta);
        }
        const compactRowStartEndSliceIndex = compactRowStartBoundaryMetas.length
          ? (compactRowStartBoundaryMetas[compactRowStartBoundaryMetas.length - 1]!.sliceIndex + 1)
          : -1;

	      for (let sliceIndex = 0; sliceIndex < slices.length; sliceIndex += 1) {
	        const slice = slices[sliceIndex]!;
	        const y = yBySliceIndex[sliceIndex] ?? null;
	        if (y == null) continue;
	        const startX = row.direction === 'ltr' ? slice.left : slice.right;
	        const endX = row.direction === 'ltr' ? slice.right : slice.left;
	        const lenPx = Math.abs(endX - startX);
	        const totalTrimPx = (rowStartTrimPx[sliceIndex] ?? 0) + (rowEndTrimPx[sliceIndex] ?? 0);
	        const maxTrimPx = Math.max(0, lenPx - 0.35);
	        if (totalTrimPx <= maxTrimPx || totalTrimPx <= 0) continue;
	        const scale = maxTrimPx / totalTrimPx;
	        rowStartTrimPx[sliceIndex] = (rowStartTrimPx[sliceIndex] ?? 0) * scale;
	        rowEndTrimPx[sliceIndex] = (rowEndTrimPx[sliceIndex] ?? 0) * scale;
	      }

	      for (let sliceIndex = 0; sliceIndex < slices.length; sliceIndex += 1) {
	        const slice = slices[sliceIndex]!;
	        const y = yBySliceIndex[sliceIndex] ?? null;
	        if (y == null) continue;

	        const startTrimPx = rowStartTrimPx[sliceIndex] ?? 0;
	        const endTrimPx = rowEndTrimPx[sliceIndex] ?? 0;
	        if (startTrimPx <= 0 || endTrimPx <= 0) continue;

	        const rawStartX = row.direction === 'ltr' ? slice.left : slice.right;
	        const rawEndX = row.direction === 'ltr' ? slice.right : slice.left;
	        const totalLenPx = Math.abs(rawEndX - rawStartX);
	        const collapsed = collapseTinyResidualSpanPx(
	          startTrimPx,
	          endTrimPx,
	          totalLenPx,
	          PHASE_INLINE_FRAGMENT_MIN_PX
	        );
	        rowStartTrimPx[sliceIndex] = collapsed.startTrimPx;
	        rowEndTrimPx[sliceIndex] = collapsed.endTrimPx;
	      }

	      for (const meta of rowBoundaryMetas) {
	        const leftTrimPx = rowEndTrimPx[meta.sliceIndex] ?? 0;
	        const rightTrimPx = rowStartTrimPx[meta.sliceIndex + 1] ?? 0;
	        // Keep linear start/end transitions horizontally symmetric around the boundary.
	        // Using a shortened tail for the disappearing/appearing side is what makes the
	        // pill-exit green termination and blue start look lopsided.
	        const leftTailPx = !meta.leftPresent ? rightTrimPx : 0;
	        const rightTailPx = !meta.rightPresent ? leftTrimPx : 0;
	        const leftPointRaw = {
	          x: meta.boundaryX - (dirSign * (meta.leftPresent ? leftTrimPx : leftTailPx)),
	          y: row.centerY + PIPE_RENDER_NUDGE_PX + meta.leftCenter
	        };
	        const rightPointRaw = {
	          x: meta.boundaryX + (dirSign * (meta.rightPresent ? rightTrimPx : rightTailPx)),
	          y: row.centerY + PIPE_RENDER_NUDGE_PX + meta.rightCenter
	        };

	        if (Math.hypot(rightPointRaw.x - leftPointRaw.x, rightPointRaw.y - leftPointRaw.y) <= 0.05) continue;

	        const tangent = { x: dirSign, y: 0 };
	        // Same-phase continuity: overlap the bridge into the present-side segments so there is
	        // never a 1px hole at the join (connector might be painted in a different layer).
	        const seamOverlapPx = PHASE_TRANSITION_SEAM_OVERLAP_PX;
	        const startOverlapPx = meta.leftPresent ? seamOverlapPx : 0;
	        const endOverlapPx = meta.rightPresent ? seamOverlapPx : 0;
	        const leftPoint = snapHalfPxPoint(offsetPointAlongTangent(leftPointRaw, tangent, -startOverlapPx));
	        const rightPoint = snapHalfPxPoint(offsetPointAlongTangent(rightPointRaw, tangent, endOverlapPx));
        rowBoundaryBridges[meta.sliceIndex] = {
          curve: buildCenterlineTransition(
            leftPoint,
	            rightPoint,
	            tangent,
	            tangent,
	            meta.spanPx,
	            meta.compact
          ),
          overlay: meta.kind === 'continuation',
          continuesAfter: meta.kind !== 'end',
          kind: meta.kind
        };
      }

        const renderCompactRowEndCluster = () => {
          if (compactRowEndStartSliceIndex < 0) return false;
          const clusterSlices = slices.slice(compactRowEndStartSliceIndex);
          if (clusterSlices.length < 2) return false;

          let clusterOrder = clusterSlices.reduce(
            (order, slice) => transitionPhaseOrder(order, actualPipeIds(pipeIdsForSlice(slice))),
            [] as string[]
          );
          compactRowEndBoundaryMetas.forEach((meta) => {
            const leftSlice = slices[meta.sliceIndex]!;
            const rightSlice = slices[meta.sliceIndex + 1]!;
            const leftActual = actualPipeIds(pipeIdsForSlice(leftSlice));
            const rightActual = actualPipeIds(pipeIdsForSlice(rightSlice));
            clusterOrder = transitionPhaseOrder(clusterOrder, transitionPhaseOrder(leftActual, rightActual));
          });
          if (!clusterOrder.includes(phaseId)) return false;

          const anchors = new Map<number, number>();
          clusterSlices.forEach((slice, localIndex) => {
            const actual = actualPipeIds(pipeIdsForSlice(slice));
            const laneIndex = actual.indexOf(phaseId);
            if (laneIndex === -1) return;
            const centers = getLaneCenters(actual);
            const center = centers[laneIndex] ?? 0;
            const centerX = (slice.left + slice.right) / 2;
            const width = Math.abs(slice.right - slice.left);
            if (localIndex === 0 || width >= (PHASE_PIPE_HEIGHT_PX * 2)) {
              anchors.set(centerX, center);
            }
          });

          compactRowEndBoundaryMetas.forEach((meta) => {
            anchors.set(meta.boundaryX, (meta.leftCenter + meta.rightCenter) / 2);
          });

          const lastSlice = clusterSlices[clusterSlices.length - 1]!;
          const lastActual = actualPipeIds(pipeIdsForSlice(lastSlice));
          const lastLaneIndex = lastActual.indexOf(phaseId);
          if (lastLaneIndex !== -1) {
            const lastCenters = getLaneCenters(lastActual);
            const rowEndX = row.direction === 'ltr' ? lastSlice.right : lastSlice.left;
            anchors.set(rowEndX, lastCenters[lastLaneIndex] ?? 0);
          }

          const sortedAnchors = [...anchors.entries()]
            .sort((left, right) => left[0] - right[0])
            .filter((entry, index, arr) => index === 0 || Math.abs(entry[0] - arr[index - 1]![0]) > 0.01);
          if (sortedAnchors.length < 2) return false;

          const evalOffset = (x: number, anchorEntries: Array<[number, number]>) => {
            if (x <= anchorEntries[0]![0]) return anchorEntries[0]![1];
            if (x >= anchorEntries[anchorEntries.length - 1]![0]) return anchorEntries[anchorEntries.length - 1]![1];
            for (let index = 1; index < anchorEntries.length; index += 1) {
              if (x <= anchorEntries[index]![0]) {
                const [leftX, leftY] = anchorEntries[index - 1]!;
                const [rightX, rightY] = anchorEntries[index]!;
                const span = Math.max(1e-6, rightX - leftX);
                const t = (x - leftX) / span;
                const smooth = smootherStep01(t);
                return leftY + ((rightY - leftY) * smooth);
              }
            }
            return anchorEntries[anchorEntries.length - 1]![1];
          };

          const phaseAnchorsById = new Map<string, Array<[number, number]>>();
          clusterOrder.forEach((clusterPhaseId) => {
            const phaseAnchors = new Map<number, number>();
            clusterSlices.forEach((slice, localIndex) => {
              const actual = actualPipeIds(pipeIdsForSlice(slice));
              const laneIndex = actual.indexOf(clusterPhaseId);
              if (laneIndex === -1) return;
              const centers = getLaneCenters(actual);
              const center = centers[laneIndex] ?? 0;
              const centerX = (slice.left + slice.right) / 2;
              const width = Math.abs(slice.right - slice.left);
              if (localIndex === 0 || width >= (PHASE_PIPE_HEIGHT_PX * 2)) {
                phaseAnchors.set(centerX, center);
              }
            });
            compactRowEndBoundaryMetas.forEach((meta) => {
              const leftSlice = slices[meta.sliceIndex]!;
              const rightSlice = slices[meta.sliceIndex + 1]!;
              const leftActual = actualPipeIds(pipeIdsForSlice(leftSlice));
              const rightActual = actualPipeIds(pipeIdsForSlice(rightSlice));
              const unionOrder = transitionPhaseOrder(leftActual, rightActual);
              if (!unionOrder.includes(clusterPhaseId)) return;
              const leftPresent = leftActual.includes(clusterPhaseId);
              const rightPresent = rightActual.includes(clusterPhaseId);
              if (!leftPresent && !rightPresent) return;
              const leftCenter = getPhaseCenter('left', clusterPhaseId, unionOrder, leftActual, 0);
              const rightCenter = getPhaseCenter('right', clusterPhaseId, unionOrder, rightActual, 0);
              phaseAnchors.set(meta.boundaryX, (leftCenter + rightCenter) / 2);
            });
            const lastSliceLocal = clusterSlices[clusterSlices.length - 1]!;
            const lastActualLocal = actualPipeIds(pipeIdsForSlice(lastSliceLocal));
            const lastIndexLocal = lastActualLocal.indexOf(clusterPhaseId);
            if (lastIndexLocal !== -1) {
              const lastCentersLocal = getLaneCenters(lastActualLocal);
              const rowEndX = row.direction === 'ltr' ? lastSliceLocal.right : lastSliceLocal.left;
              phaseAnchors.set(rowEndX, lastCentersLocal[lastIndexLocal] ?? 0);
            }
            const sorted = [...phaseAnchors.entries()]
              .sort((left, right) => left[0] - right[0])
              .filter((entry, index, arr) => index === 0 || Math.abs(entry[0] - arr[index - 1]![0]) > 0.01);
            if (sorted.length >= 2) phaseAnchorsById.set(clusterPhaseId, sorted);
          });

          const points: BezierPoint[] = [];
          const xStart = sortedAnchors[0]![0];
          const xEnd = sortedAnchors[sortedAnchors.length - 1]![0];
          const steps = Math.max(8, Math.ceil(Math.abs(xEnd - xStart) / 0.8));
          for (let step = 0; step <= steps; step += 1) {
            const x = xStart + (((xEnd - xStart) * step) / steps);
            const activeOrder = clusterOrder.filter((clusterPhaseId) => {
              const inAnySlice = clusterSlices.some((slice) => {
                const minX = Math.min(slice.left, slice.right) - 0.01;
                const maxX = Math.max(slice.left, slice.right) + 0.01;
                return x >= minX && x <= maxX && actualPipeIds(pipeIdsForSlice(slice)).includes(clusterPhaseId);
              });
              if (inAnySlice) return true;
              const anchors = phaseAnchorsById.get(clusterPhaseId);
              if (!anchors || anchors.length < 2) return false;
              const first = anchors[0]!;
              const last = anchors[anchors.length - 1]!;
              return x >= (first[0] - 0.01) && x <= (last[0] + 0.01);
            });
            const rawOffsets = activeOrder.map((clusterPhaseId) => evalOffset(x, phaseAnchorsById.get(clusterPhaseId) ?? sortedAnchors));
            const targetIndex = activeOrder.indexOf(phaseId);
            if (targetIndex === -1) continue;
            const midIndex = (activeOrder.length - 1) / 2;
            const anchorOffset = Number.isInteger(midIndex)
              ? (rawOffsets[midIndex] ?? 0)
              : (((rawOffsets[Math.floor(midIndex)] ?? 0) + (rawOffsets[Math.ceil(midIndex)] ?? 0)) / 2);
            const base = anchorOffset - (midIndex * PHASE_PIPE_HEIGHT_PX);
            const projectedOffset = base + (targetIndex * PHASE_PIPE_HEIGHT_PX);
            points.push({
              x,
              y: row.centerY + PIPE_RENDER_NUDGE_PX + projectedOffset
            });
          }

          if (points.length < 2) return false;
          appendSmoothPointsToLayer('main', points);
          return true;
        };

        const renderCompactRowStartCluster = () => {
          if (compactRowStartEndSliceIndex < 1) return false;
          const clusterSlices = slices.slice(0, compactRowStartEndSliceIndex + 1);
          if (clusterSlices.length < 2) return false;

          let clusterOrder = clusterSlices.reduce(
            (order, slice) => transitionPhaseOrder(order, actualPipeIds(pipeIdsForSlice(slice))),
            [] as string[]
          );
          compactRowStartBoundaryMetas.forEach((meta) => {
            const leftSlice = slices[meta.sliceIndex]!;
            const rightSlice = slices[meta.sliceIndex + 1]!;
            const leftActual = actualPipeIds(pipeIdsForSlice(leftSlice));
            const rightActual = actualPipeIds(pipeIdsForSlice(rightSlice));
            clusterOrder = transitionPhaseOrder(clusterOrder, transitionPhaseOrder(leftActual, rightActual));
          });
          if (!clusterOrder.includes(phaseId)) return false;

          const anchors = new Map<number, number>();
          clusterSlices.forEach((slice, localIndex) => {
            const actual = actualPipeIds(pipeIdsForSlice(slice));
            const laneIndex = actual.indexOf(phaseId);
            if (laneIndex === -1) return;
            const centers = getLaneCenters(actual);
            const center = centers[laneIndex] ?? 0;
            const centerX = (slice.left + slice.right) / 2;
            const width = Math.abs(slice.right - slice.left);
            if (localIndex === 0 || width >= (PHASE_PIPE_HEIGHT_PX * 2)) {
              anchors.set(centerX, center);
            }
          });

          compactRowStartBoundaryMetas.forEach((meta) => {
            anchors.set(meta.boundaryX, (meta.leftCenter + meta.rightCenter) / 2);
          });

          const firstSlice = clusterSlices[0]!;
          const firstActual = actualPipeIds(pipeIdsForSlice(firstSlice));
          const firstLaneIndex = firstActual.indexOf(phaseId);
          if (firstLaneIndex !== -1) {
            const firstCenters = getLaneCenters(firstActual);
            const rowStartX = row.direction === 'ltr' ? firstSlice.left : firstSlice.right;
            anchors.set(rowStartX, firstCenters[firstLaneIndex] ?? 0);
          }

          const sortedAnchors = [...anchors.entries()]
            .sort((left, right) => left[0] - right[0])
            .filter((entry, index, arr) => index === 0 || Math.abs(entry[0] - arr[index - 1]![0]) > 0.01);
          if (sortedAnchors.length < 2) return false;

          const evalOffset = (x: number, anchorEntries: Array<[number, number]>) => {
            if (x <= anchorEntries[0]![0]) return anchorEntries[0]![1];
            if (x >= anchorEntries[anchorEntries.length - 1]![0]) return anchorEntries[anchorEntries.length - 1]![1];
            for (let index = 1; index < anchorEntries.length; index += 1) {
              if (x <= anchorEntries[index]![0]) {
                const [leftX, leftY] = anchorEntries[index - 1]!;
                const [rightX, rightY] = anchorEntries[index]!;
                const span = Math.max(1e-6, rightX - leftX);
                const t = (x - leftX) / span;
                const smooth = smootherStep01(t);
                return leftY + ((rightY - leftY) * smooth);
              }
            }
            return anchorEntries[anchorEntries.length - 1]![1];
          };

          const phaseAnchorsById = new Map<string, Array<[number, number]>>();
          clusterOrder.forEach((clusterPhaseId) => {
            const phaseAnchors = new Map<number, number>();
            clusterSlices.forEach((slice, localIndex) => {
              const actual = actualPipeIds(pipeIdsForSlice(slice));
              const laneIndex = actual.indexOf(clusterPhaseId);
              if (laneIndex === -1) return;
              const centers = getLaneCenters(actual);
              const center = centers[laneIndex] ?? 0;
              const centerX = (slice.left + slice.right) / 2;
              const width = Math.abs(slice.right - slice.left);
              if (localIndex === 0 || width >= (PHASE_PIPE_HEIGHT_PX * 2)) {
                phaseAnchors.set(centerX, center);
              }
            });
            compactRowStartBoundaryMetas.forEach((meta) => {
              const leftSlice = slices[meta.sliceIndex]!;
              const rightSlice = slices[meta.sliceIndex + 1]!;
              const leftActual = actualPipeIds(pipeIdsForSlice(leftSlice));
              const rightActual = actualPipeIds(pipeIdsForSlice(rightSlice));
              const unionOrder = transitionPhaseOrder(leftActual, rightActual);
              if (!unionOrder.includes(clusterPhaseId)) return;
              const leftPresent = leftActual.includes(clusterPhaseId);
              const rightPresent = rightActual.includes(clusterPhaseId);
              if (!leftPresent && !rightPresent) return;
              const leftCenter = getPhaseCenter('left', clusterPhaseId, unionOrder, leftActual, 0);
              const rightCenter = getPhaseCenter('right', clusterPhaseId, unionOrder, rightActual, 0);
              phaseAnchors.set(meta.boundaryX, (leftCenter + rightCenter) / 2);
            });
            const firstSliceLocal = clusterSlices[0]!;
            const firstActualLocal = actualPipeIds(pipeIdsForSlice(firstSliceLocal));
            const firstIndexLocal = firstActualLocal.indexOf(clusterPhaseId);
            if (firstIndexLocal !== -1) {
              const firstCentersLocal = getLaneCenters(firstActualLocal);
              const rowStartX = row.direction === 'ltr' ? firstSliceLocal.left : firstSliceLocal.right;
              phaseAnchors.set(rowStartX, firstCentersLocal[firstIndexLocal] ?? 0);
            }
            const sorted = [...phaseAnchors.entries()]
              .sort((left, right) => left[0] - right[0])
              .filter((entry, index, arr) => index === 0 || Math.abs(entry[0] - arr[index - 1]![0]) > 0.01);
            if (sorted.length >= 2) phaseAnchorsById.set(clusterPhaseId, sorted);
          });

          const points: BezierPoint[] = [];
          const xStart = sortedAnchors[0]![0];
          const xEnd = sortedAnchors[sortedAnchors.length - 1]![0];
          const steps = Math.max(8, Math.ceil(Math.abs(xEnd - xStart) / 0.8));
          for (let step = 0; step <= steps; step += 1) {
            const x = xStart + (((xEnd - xStart) * step) / steps);
            const activeOrder = clusterOrder.filter((clusterPhaseId) => {
              const inAnySlice = clusterSlices.some((slice) => {
                const minX = Math.min(slice.left, slice.right) - 0.01;
                const maxX = Math.max(slice.left, slice.right) + 0.01;
                return x >= minX && x <= maxX && actualPipeIds(pipeIdsForSlice(slice)).includes(clusterPhaseId);
              });
              if (inAnySlice) return true;
              const anchors = phaseAnchorsById.get(clusterPhaseId);
              if (!anchors || anchors.length < 2) return false;
              const first = anchors[0]!;
              const last = anchors[anchors.length - 1]!;
              return x >= (first[0] - 0.01) && x <= (last[0] + 0.01);
            });
            const rawOffsets = activeOrder.map((clusterPhaseId) => evalOffset(x, phaseAnchorsById.get(clusterPhaseId) ?? sortedAnchors));
            const targetIndex = activeOrder.indexOf(phaseId);
            if (targetIndex === -1) continue;
            const midIndex = (activeOrder.length - 1) / 2;
            const anchorOffset = Number.isInteger(midIndex)
              ? (rawOffsets[midIndex] ?? 0)
              : (((rawOffsets[Math.floor(midIndex)] ?? 0) + (rawOffsets[Math.ceil(midIndex)] ?? 0)) / 2);
            const base = anchorOffset - (midIndex * PHASE_PIPE_HEIGHT_PX);
            const projectedOffset = base + (targetIndex * PHASE_PIPE_HEIGHT_PX);
            points.push({
              x,
              y: row.centerY + PIPE_RENDER_NUDGE_PX + projectedOffset
            });
          }

          if (points.length < 2) return false;
          appendSmoothPointsToLayer('main', points);
          return true;
        };

        appendTurnArcSlices();
        const renderedCompactRowStartCluster = renderCompactRowStartCluster();
        const compactTurnClusterSkipSliceIndex = compactTurnClusterRowStartSliceIndex >= 0
          ? Math.max(0, compactTurnClusterRowStartSliceIndex - 1)
          : -1;
        const renderedCompactRowEndCluster = compactTurnClusterRowStartSliceIndex >= 0
          ? false
          : renderCompactRowEndCluster();

	      for (let sliceIndex = 0; sliceIndex < slices.length; sliceIndex += 1) {
          if ((compactTurnClusterSkipSliceIndex >= 0 && sliceIndex >= compactTurnClusterSkipSliceIndex)
            || (renderedCompactRowStartCluster && sliceIndex <= compactRowStartEndSliceIndex)
            || (renderedCompactRowEndCluster && sliceIndex >= compactRowEndStartSliceIndex)) continue;
	        const slice = slices[sliceIndex]!;
	        const y = yBySliceIndex[sliceIndex] ?? null;
	        if (y != null) {
	          const prevY = sliceIndex > 0 ? (yBySliceIndex[sliceIndex - 1] ?? null) : null;
	          const nextY = sliceIndex < slices.length - 1 ? (yBySliceIndex[sliceIndex + 1] ?? null) : null;
	          const hasIncomingBridge = sliceIndex > 0
	            ? (rowBoundaryBridges[sliceIndex - 1]?.continuesAfter ?? false)
	            : false;
	          const hasOutgoingBridge = rowBoundaryBridges[sliceIndex] != null;
			          const rawStartX = row.direction === 'ltr' ? slice.left : slice.right;
			          const rawEndX = row.direction === 'ltr' ? slice.right : slice.left;
			          const rawLenPx = Math.abs(rawEndX - rawStartX);
			          if (rawLenPx <= 0.35) {
			            const bridge = rowBoundaryBridges[sliceIndex] ?? null;
                    if (bridge) {
                      appendCubicToLayer(bridge.overlay ? 'overlay' : 'under', bridge.curve, {
                        roundStart: bridge.kind === 'start',
                        roundEnd: bridge.kind === 'end'
                      });
                    }
                    continue;
                  }
			          let actualStartX = rawStartX + (dirSign * (rowStartTrimPx[sliceIndex] ?? 0));
			          let actualEndX = rawEndX - (dirSign * (rowEndTrimPx[sliceIndex] ?? 0));
			          if (!hasIncomingBridge && prevY == null) {
			            actualStartX += dirSign * terminalCapInsetPx;
			          }
			          if (!hasOutgoingBridge && nextY == null) {
			            actualEndX -= dirSign * terminalCapInsetPx;
			          }
			          const startX = snapHalfPx(actualStartX);
			          const endX = snapHalfPx(actualEndX);
			          const snappedY = snapHalfPx(y);
			          const spanPx = Math.abs(endX - startX);
			          if (spanPx > 0.01) {
			            appendLineToLayer('main', { x: startX, y: snappedY }, { x: endX, y: snappedY });
			          }
        }

        const bridge = rowBoundaryBridges[sliceIndex] ?? null;
        if ((compactTurnClusterSkipSliceIndex >= 0 && sliceIndex >= compactTurnClusterSkipSliceIndex)
          || (renderedCompactRowStartCluster && sliceIndex <= compactRowStartEndSliceIndex)
          || (renderedCompactRowEndCluster && sliceIndex >= compactRowEndStartSliceIndex)) continue;
        if (!bridge) continue;
        appendCubicToLayer(
          bridge.overlay ? 'overlay' : 'under',
          bridge.curve,
          {
          roundStart: bridge.kind === 'start',
          roundEnd: bridge.kind === 'end'
          }
        );
      }
    }

    const layered = (Object.entries(layerState) as Array<[CenterlinePrimitiveLayer, { parts: string[]; pen: BezierPoint | null }]>)
      .flatMap(([layer, state]) => {
        const d = state.parts.join(' ');
        if (!d) return [];
        return [{
          id: `phase-${phaseId}-${layer}`,
          phaseId,
          phaseTitle,
          layer,
          d,
          stroke,
          strokeWidth,
          interactive,
          zIndex: layerDepth[layer].count > 0 ? (layerDepth[layer].ySum / layerDepth[layer].count) : 0,
          tooltipX: 0,
          tooltipY: 0
        } satisfies PhaseStrokePath];
      });
    return { layered };
  };

  paintList.forEach((meta) => {
    const built = buildPathForPhase(meta.id, meta.title, meta.stroke, meta.interactive);
    basePaths.push(...built.layered);
  });

  return basePaths;
});

const phaseFillPaths = computed<PhaseFillPath[]>(() => {
  const basePaths: PhaseFillPath[] = [];
  const phaseList = props.phases ?? [];
  const paintList: Array<{ id: string; fill: string }> = phaseList.map((phase) => ({
    id: phase.id,
    fill: phaseFill(phase, activePhaseFocusId.value)
  }));

  const buildFillForPhase = (phaseId: string, fill: string) => {
    const fillPatches: PhaseFillPath[] = [];
    let patchSeq = 0;

    const pushPatch = (
      layer: CenterlinePrimitiveLayer,
      d: string,
      patchFill: string
    ) => {
      if (!d) return;
      fillPatches.push({
        id: `phase-fill-${phaseId}-${layer}-${patchSeq++}`,
        phaseId,
        layer,
        d,
        fill: patchFill
      });
    };

    const patchWidth = PHASE_PIPE_HEIGHT_PX + PHASE_COLOR_OVERDRAW_PX;

    for (let rowIndex = 0; rowIndex < rowSlices.value.length; rowIndex += 1) {
      const { row, slices } = rowSlices.value[rowIndex]!;
      const dirSign = row.direction === 'ltr' ? 1 : -1;
      const rowTerminalX = row.direction === 'ltr' ? flowEndX.value : flowStartX.value;
      const isLastRow = rowIndex === rowSlices.value.length - 1;
      const nextRowEntry = !isLastRow ? rowSlices.value[rowIndex + 1] : null;
      const nextRow = nextRowEntry?.row ?? null;
      const nextRowSlices = nextRowEntry?.slices ?? null;
      const turnYearDraftMap = !isLastRow ? turnYearDraftByRowIndex.value : null;
      const turnYearDraft = !isLastRow ? (turnYearDraftMap?.get?.(rowIndex) ?? null) : null;
      const turnYear = turnYearDraft?.yearData.year ?? null;
      const turnMidY = !isLastRow && nextRow ? (row.centerY + nextRow.centerY) / 2 : null;
      const turnTickX = turnMidY != null
        ? (row.direction === 'ltr' ? flowEndX.value : flowStartX.value) + (dirSign * TURN_RADIUS_PX)
        : null;

      const pushLinePatch = (
        layer: CenterlinePrimitiveLayer,
        startPoint: BezierPoint,
        endPoint: BezierPoint,
        roundStart = false,
        roundEnd = false
      ) => {
        pushPatch(layer, lineRibbonPatchPath(startPoint.x, endPoint.x, startPoint.y, patchWidth, roundStart, roundEnd), fill);
      };

    const pushCurvePatch = (
      layer: CenterlinePrimitiveLayer,
      curve: CubicBezier,
      roundStart = false,
      roundEnd = false
    ) => {
      const connectorLen = cubicApproxLength(curve);
      const allowRoundedCaps = connectorLen >= (PHASE_PIPE_HEIGHT_PX * 1.45);
      pushPatch(
        layer,
        cubicRibbonPatchPath(
          curve,
          patchWidth,
          allowRoundedCaps ? roundStart : false,
          allowRoundedCaps ? roundEnd : false
        ),
        fill
      );
    };

      const pushCurveFractionPatch = (
        layer: CenterlinePrimitiveLayer,
        curve: CubicBezier,
        startFraction: number,
        endFraction: number
      ) => {
        const startT = cubicLengthFractions(curve, startFraction);
        const endT = cubicLengthFractions(curve, endFraction);
        const subcurve = cubicSubsegment(curve, startT, endT);
        if (!subcurve) return null;
        pushCurvePatch(layer, subcurve);
        return subcurve.p3;
      };

      const appendTurnArcSlices = () => {
        if (!turnYear || turnMidY == null || turnTickX == null || !nextRow) return;
        const boundaryYearVisual = row.items[row.items.length - 1] ?? null;
        const turnYearVisual = turnYearVisualByRowIndex.value.get(rowIndex) ?? null;
        if (!boundaryYearVisual || !turnYearVisual) return;
        const rowEdgeX = row.direction === 'ltr' ? flowEndX.value : flowStartX.value;

        type ArcEntry = {
          ids: string[];
          startFrac: number;
          endFrac: number;
          curveForOffset: (laneOffset: number) => CubicBezier;
        };

        const boundarySlices = [...boundaryYearVisual.slices].sort((left, right) => left.startMs - right.startMs);
        const firstHalfEntries: ArcEntry[] = boundarySlices.map((boundarySlice) => {
          const ids = pipeIdsForSlice(boundarySlice);
          const fractions = sliceFractionsWithinVisual(boundarySlice, boundaryYearVisual);
          return {
            ids,
            startFrac: fractions.start,
            endFrac: fractions.end,
            curveForOffset: (laneOffset: number) => {
              const startY = row.centerY + PIPE_RENDER_NUDGE_PX + laneOffset;
              const tickX = turnTickX - (dirSign * laneOffset);
              return firstHalfTurnCurve(rowEdgeX, startY, tickX, turnMidY);
            }
          };
        });

        const rowTailSlice = (() => {
          for (let index = slices.length - 1; index >= 0; index -= 1) {
            const slice = slices[index]!;
            if (Math.abs(slice.right - slice.left) > 0.35) return slice;
          }
          return null;
        })();
        const rowTailIds = rowTailSlice ? pipeIdsForSlice(rowTailSlice) : [DEFAULT_PIPE_ID];

        let prevTurnIds = boundarySlices.length
          ? pipeIdsForSlice(boundarySlices[boundarySlices.length - 1]!)
          : (() => {
              const incoming = nextRowSlices?.[0] ? pipeIdsForSlice(nextRowSlices[0]) : [DEFAULT_PIPE_ID];
              return incoming.length > 1 ? [...incoming].reverse() : incoming;
            })();
        if (actualPipeIds(prevTurnIds).length === 0 && actualPipeIds(rowTailIds).length > 0) {
          prevTurnIds = rowTailIds;
        }

        const secondHalfEntries: ArcEntry[] = [];
        for (const turnSlice of [...turnYearVisual.slices].sort((left, right) => left.startMs - right.startMs)) {
          const ids = turnSlice.activePhases.length > 0
            ? stablePhaseIdOrder(prevTurnIds, turnSlice.activePhases)
            : [DEFAULT_PIPE_ID];
          prevTurnIds = ids;
          const fractions = sliceFractionsWithinVisual(turnSlice, turnYearVisual);
          secondHalfEntries.push({
            ids,
            startFrac: fractions.start,
            endFrac: fractions.end,
            curveForOffset: (laneOffset: number) => {
              const tickX = turnTickX - (dirSign * laneOffset);
              const rowStartY = nextRow.centerY + PIPE_RENDER_NUDGE_PX - laneOffset;
              return secondHalfTurnCurve(tickX, turnMidY, rowEdgeX, rowStartY);
            }
          });
        }

        const arcEntries: ArcEntry[] = [...firstHalfEntries, ...secondHalfEntries];
        const startTrimByIndex = new Array(arcEntries.length).fill(0) as number[];
        const endTrimByIndex = new Array(arcEntries.length).fill(0) as number[];
        type ArcBoundaryBridge = {
          curve: CubicBezier;
          overlay: boolean;
          kind: 'continuation' | 'start' | 'end';
        };
        type ArcBoundaryMeta = {
          entryIndex: number;
          kind: 'continuation' | 'start' | 'end';
          leftPresent: boolean;
          rightPresent: boolean;
          leftCenter: number;
          rightCenter: number;
          leftEntry: ArcEntry;
          rightEntry: ArcEntry;
          boundaryFrac: number;
          leftCurve: CubicBezier;
          rightCurve: CubicBezier;
          spanPx: number;
          compact: boolean;
        };
        const boundaryMetas: ArcBoundaryMeta[] = [];
        const boundaryBridges: Array<ArcBoundaryBridge | null> = new Array(Math.max(0, arcEntries.length - 1)).fill(null);
        const arcEdgeBridges: ArcBoundaryBridge[] = [];

        for (let entryIndex = 0; entryIndex < arcEntries.length - 1; entryIndex += 1) {
          const leftEntry = arcEntries[entryIndex]!;
          const rightEntry = arcEntries[entryIndex + 1]!;
          const leftActual = actualPipeIds(leftEntry.ids);
          const rightActual = actualPipeIds(rightEntry.ids);
          const unionOrder = transitionPhaseOrder(leftActual, rightActual);
          if (!unionOrder.includes(phaseId)) continue;
          const leftPresent = leftActual.includes(phaseId);
          const rightPresent = rightActual.includes(phaseId);
          if (!leftPresent && !rightPresent) continue;
          const leftCenter = getPhaseCenter('left', phaseId, unionOrder, leftActual, 0);
          const rightCenter = getPhaseCenter('right', phaseId, unionOrder, rightActual, 0);
          const kind = leftPresent && rightPresent ? 'continuation' : (leftPresent ? 'end' : 'start');
          if (leftPresent === rightPresent && Math.abs(leftCenter - rightCenter) <= 0.01) continue;

          const leftCurve = leftEntry.curveForOffset(leftCenter);
          const rightCurve = rightEntry.curveForOffset(rightCenter);
          const boundaryFrac = clampNumber((leftEntry.endFrac + rightEntry.startFrac) / 2, 0, 1);
          const len = Math.max(1, Math.min(cubicApproxLength(leftCurve), cubicApproxLength(rightCurve)));
          const leftFracSpan = Math.max(0, leftEntry.endFrac - leftEntry.startFrac);
          const rightFracSpan = Math.max(0, rightEntry.endFrac - rightEntry.startFrac);
          const localLenPx = len * Math.min(1, leftFracSpan + rightFracSpan);
          const compact = localLenPx < PHASE_TRANSITION_MIN_RENDER_PX;
          const spanPx = clampNumber(transitionTrimSpanPx({
            localLenPx,
            dyPx: rightCenter - leftCenter,
            compact
          }), 0.9, Math.min(PHASE_PIPE_TRANSITION_PX * 0.72, Math.max(1, localLenPx * 0.45)));
          const trimFrac = clampNumber(spanPx / len, 0.004, 0.06);

          if (leftPresent) endTrimByIndex[entryIndex] = Math.max(endTrimByIndex[entryIndex]!, trimFrac);
          if (rightPresent) startTrimByIndex[entryIndex + 1] = Math.max(startTrimByIndex[entryIndex + 1]!, trimFrac);

          boundaryMetas.push({
            entryIndex,
            kind,
            leftPresent,
            rightPresent,
            leftCenter,
            rightCenter,
            leftEntry,
            rightEntry,
            boundaryFrac,
            leftCurve,
            rightCurve,
            spanPx,
            compact
          });
        }

        for (let entryIndex = 0; entryIndex < arcEntries.length; entryIndex += 1) {
          const entry = arcEntries[entryIndex]!;
          const laneIndex = entry.ids.indexOf(phaseId);
          if (laneIndex === -1) continue;
          const segmentFrac = Math.max(0, entry.endFrac - entry.startFrac);
          const totalTrimFrac = (startTrimByIndex[entryIndex] ?? 0) + (endTrimByIndex[entryIndex] ?? 0);
          const maxTrimFrac = Math.max(0, segmentFrac - 0.0008);
          if (totalTrimFrac > maxTrimFrac && totalTrimFrac > 0) {
            const scale = maxTrimFrac / totalTrimFrac;
            startTrimByIndex[entryIndex] = (startTrimByIndex[entryIndex] ?? 0) * scale;
            endTrimByIndex[entryIndex] = (endTrimByIndex[entryIndex] ?? 0) * scale;
          }
        }

        for (let entryIndex = 0; entryIndex < arcEntries.length; entryIndex += 1) {
          const entry = arcEntries[entryIndex]!;
          const laneIndex = entry.ids.indexOf(phaseId);
          if (laneIndex === -1) continue;
          const startTrimFrac = startTrimByIndex[entryIndex] ?? 0;
          const endTrimFrac = endTrimByIndex[entryIndex] ?? 0;
          if (startTrimFrac <= 0 || endTrimFrac <= 0) continue;
          const offsets = pipeOffsets(entry.ids.length);
          const laneOffset = offsets[laneIndex] ?? 0;
          const curve = entry.curveForOffset(laneOffset);
          const curveLen = Math.max(1, cubicApproxLength(curve));
          const totalLenPx = curveLen * Math.max(0, entry.endFrac - entry.startFrac);
          const collapsed = collapseTinyResidualSpanPx(
            startTrimFrac * curveLen,
            endTrimFrac * curveLen,
            totalLenPx,
            PHASE_INLINE_FRAGMENT_MIN_PX
          );
          startTrimByIndex[entryIndex] = collapsed.startTrimPx / curveLen;
          endTrimByIndex[entryIndex] = collapsed.endTrimPx / curveLen;
        }

        const lastNonZeroSlice = (() => {
          for (let index = slices.length - 1; index >= 0; index -= 1) {
            const slice = slices[index]!;
            if (Math.abs(slice.right - slice.left) > 0.35) return slice;
          }
          return null;
        })();
        const nextRowFirstSlice = nextRowSlices?.[0] ?? null;

        const pushArcEdgeBridge = (args: {
          leftActual: string[];
          rightActual: string[];
          leftPoint: BezierPoint;
          rightPoint: BezierPoint;
          leftTangent: BezierPoint;
          rightTangent: BezierPoint;
          spanPx: number;
          compact: boolean;
        }) => {
          const order = transitionPhaseOrder(args.leftActual, args.rightActual);
          if (!order.includes(phaseId)) return;
          const leftPresent = args.leftActual.includes(phaseId);
          const rightPresent = args.rightActual.includes(phaseId);
          if (!leftPresent && !rightPresent) return;
          const kind = leftPresent && rightPresent ? 'continuation' : (leftPresent ? 'end' : 'start');
          if (isSinglePhaseToDefaultTransition({ kind, leftActual: args.leftActual, rightActual: args.rightActual, phaseId })) return;
          const leftCenter = getPhaseCenter('left', phaseId, order, args.leftActual, 0);
          const rightCenter = getPhaseCenter('right', phaseId, order, args.rightActual, 0);
          const needsBridge = leftPresent !== rightPresent || Math.abs(leftCenter - rightCenter) > 0.01;
          if (!needsBridge) return;
          const seamOverlapPx = PHASE_TRANSITION_SEAM_OVERLAP_PX;
          const startOverlapPx = leftPresent ? seamOverlapPx : 0;
          const endOverlapPx = rightPresent ? seamOverlapPx : 0;
          const startPoint = snapHalfPxPoint(offsetPointAlongTangent(args.leftPoint, args.leftTangent, -startOverlapPx));
          const endPoint = snapHalfPxPoint(offsetPointAlongTangent(args.rightPoint, args.rightTangent, endOverlapPx));
          arcEdgeBridges.push({
            curve: buildCenterlineTransition(startPoint, endPoint, args.leftTangent, args.rightTangent, args.spanPx, args.compact),
            overlay: kind === 'continuation',
            kind
          });
        };

        if (lastNonZeroSlice && arcEntries.length > 0) {
          const leftActual = actualPipeIds(pipeIdsForSlice(lastNonZeroSlice));
          const rightActual = actualPipeIds(arcEntries[0]!.ids);
          const order = transitionPhaseOrder(leftActual, rightActual);
          if (order.includes(phaseId) && (leftActual.includes(phaseId) || rightActual.includes(phaseId))) {
            const leftCenter = centerlineForPhaseInLayout(order, leftActual, phaseId);
            const rightCenter = centerlineForPhaseInLayout(order, rightActual, phaseId);
            const leftPresent = leftActual.includes(phaseId);
            const rightPresent = rightActual.includes(phaseId);
            const arcCurve = arcEntries[0]!.curveForOffset(rightCenter);
            const arcLen = Math.max(1, cubicApproxLength(arcCurve));
            const rowLen = Math.max(1, Math.abs(lastNonZeroSlice.right - lastNonZeroSlice.left));
            const localLenPx = rowLen + arcLen;
            if (localLenPx >= PHASE_TRANSITION_COMPACT_MIN_PX) {
              const compact = localLenPx < PHASE_TRANSITION_MIN_RENDER_PX;
              const spanPx = transitionTrimSpanPx({ localLenPx, dyPx: rightCenter - leftCenter, compact });
              const seam = 0.25;
              const rightSpanPx = rightPresent ? (spanPx + seam) : 0;
              const leftPoint = { x: snapHalfPx(rowEdgeX), y: row.centerY + PIPE_RENDER_NUDGE_PX + leftCenter };
              const rightFrac = clampNumber(rightSpanPx / arcLen, 0, 0.12);
              const rightT = cubicLengthFractions(arcCurve, rightFrac);
              const rightPoint = cubicPoint(arcCurve, rightT);
              const rightTangent = cubicTangentUnit(arcCurve, rightT);
              const needsBridge = leftPresent !== rightPresent
                || Math.abs(leftCenter - rightCenter) > 0.01
                || Math.hypot(rightPoint.x - leftPoint.x, rightPoint.y - leftPoint.y) > 0.35;
              if (needsBridge) {
                pushArcEdgeBridge({
                  leftActual,
                  rightActual,
                  leftPoint,
                  rightPoint,
                  leftTangent: { x: dirSign, y: 0 },
                  rightTangent,
                  spanPx,
                  compact
                });
              }
            }
          }
        }

        if (nextRowFirstSlice && arcEntries.length > 0) {
          const leftActual = actualPipeIds(arcEntries[arcEntries.length - 1]!.ids);
          const rightActual = actualPipeIds(pipeIdsForSlice(nextRowFirstSlice));
          const order = transitionPhaseOrder(leftActual, rightActual);
          if (order.includes(phaseId) && (leftActual.includes(phaseId) || rightActual.includes(phaseId))) {
            const leftCenter = centerlineForPhaseInLayout(order, leftActual, phaseId);
            const rightCenter = centerlineForPhaseInLayout(order, rightActual, phaseId);
            const leftPresent = leftActual.includes(phaseId);
            const rightPresent = rightActual.includes(phaseId);
            const arcCurve = arcEntries[arcEntries.length - 1]!.curveForOffset(leftCenter);
            const arcLen = Math.max(1, cubicApproxLength(arcCurve));
            const rowLen = Math.max(1, Math.abs(nextRowFirstSlice.right - nextRowFirstSlice.left));
            const localLenPx = rowLen + arcLen;
            if (localLenPx >= PHASE_TRANSITION_COMPACT_MIN_PX) {
              const compact = localLenPx < PHASE_TRANSITION_MIN_RENDER_PX;
              const spanPx = transitionTrimSpanPx({ localLenPx, dyPx: rightCenter - leftCenter, compact });
              const seam = 0.25;
              const leftSpanPx = leftPresent ? (spanPx + seam) : 0;
              const leftFrac = clampNumber(1 - (leftSpanPx / arcLen), 0, 1);
              const leftT = cubicLengthFractions(arcCurve, leftFrac);
              const leftPoint = cubicPoint(arcCurve, leftT);
              const leftTangent = cubicTangentUnit(arcCurve, leftT);
              const nextDirSign = nextRow.direction === 'ltr' ? 1 : -1;
              const rightPoint = { x: snapHalfPx(rowEdgeX), y: nextRow.centerY + PIPE_RENDER_NUDGE_PX + rightCenter };
              const needsBridge = leftPresent !== rightPresent
                || Math.abs(leftCenter - rightCenter) > 0.01
                || Math.hypot(rightPoint.x - leftPoint.x, rightPoint.y - leftPoint.y) > 0.35;
              if (needsBridge) {
                pushArcEdgeBridge({
                  leftActual,
                  rightActual,
                  leftPoint,
                  rightPoint,
                  leftTangent,
                  rightTangent: { x: nextDirSign, y: 0 },
                  spanPx,
                  compact
                });
              }
            }
          }
        }

        for (const meta of boundaryMetas) {
          const { entryIndex, kind, leftPresent, rightPresent, leftEntry, rightEntry, boundaryFrac, leftCurve, rightCurve, spanPx, compact } = meta;
          const leftEdge = !leftPresent
            ? clampNumber(boundaryFrac - ((startTrimByIndex[entryIndex + 1] ?? 0) * PHASE_TRANSITION_TAIL_FRACTION), leftEntry.startFrac, leftEntry.endFrac)
            : clampNumber(leftEntry.endFrac - (endTrimByIndex[entryIndex] ?? 0), leftEntry.startFrac, leftEntry.endFrac);
          const rightEdge = !rightPresent
            ? clampNumber(boundaryFrac + ((endTrimByIndex[entryIndex] ?? 0) * PHASE_TRANSITION_TAIL_FRACTION), rightEntry.startFrac, rightEntry.endFrac)
            : clampNumber(rightEntry.startFrac + (startTrimByIndex[entryIndex + 1] ?? 0), rightEntry.startFrac, rightEntry.endFrac);
          const leftEdgeT = cubicLengthFractions(leftCurve, leftEdge);
          const rightEdgeT = cubicLengthFractions(rightCurve, rightEdge);
          const leftPoint = cubicPoint(leftCurve, leftEdgeT);
          const rightPoint = cubicPoint(rightCurve, rightEdgeT);
          if (Math.hypot(rightPoint.x - leftPoint.x, rightPoint.y - leftPoint.y) <= 0.05) continue;
          const leftTangent = cubicTangentUnit(leftCurve, leftEdgeT);
          const rightTangent = cubicTangentUnit(rightCurve, rightEdgeT);
          const seamOverlapPx = PHASE_TRANSITION_SEAM_OVERLAP_PX;
          const startOverlapPx = leftPresent ? seamOverlapPx : 0;
          const endOverlapPx = rightPresent ? seamOverlapPx : 0;
          const startPoint = snapHalfPxPoint(offsetPointAlongTangent(leftPoint, leftTangent, -startOverlapPx));
          const endPoint = snapHalfPxPoint(offsetPointAlongTangent(rightPoint, rightTangent, endOverlapPx));
          boundaryBridges[entryIndex] = {
            curve: buildCenterlineTransition(startPoint, endPoint, leftTangent, rightTangent, spanPx, compact),
            overlay: kind === 'continuation',
            kind
          };
        }

        for (let entryIndex = 0; entryIndex < arcEntries.length; entryIndex += 1) {
          const entry = arcEntries[entryIndex]!;
          const laneIndex = entry.ids.indexOf(phaseId);
          if (laneIndex !== -1) {
            const prevHas = entryIndex > 0 ? arcEntries[entryIndex - 1]!.ids.includes(phaseId) : false;
            const nextHas = entryIndex < arcEntries.length - 1 ? arcEntries[entryIndex + 1]!.ids.includes(phaseId) : false;
            const offsets = pipeOffsets(entry.ids.length);
            const laneOffset = offsets[laneIndex] ?? 0;
            const curve = entry.curveForOffset(laneOffset);
            const curveLen = Math.max(1, cubicApproxLength(curve));

            let startFrac = clampNumber(entry.startFrac + (startTrimByIndex[entryIndex] ?? 0), entry.startFrac, entry.endFrac);
            let endFrac = clampNumber(entry.endFrac - (endTrimByIndex[entryIndex] ?? 0), entry.startFrac, entry.endFrac);
            const roundStart = !prevHas;
            const roundEnd = !nextHas;
            if (roundStart) {
              const trimPx = arcTerminalTrimPx({ curve, fraction: startFrac, side: 'start', capInsetPx: 0 });
              const trimFrac = clampNumber(trimPx / curveLen, 0, 0.1);
              startFrac = clampNumber(startFrac + trimFrac, entry.startFrac, endFrac);
            }
            if (roundEnd) {
              const trimPx = arcTerminalTrimPx({ curve, fraction: endFrac, side: 'end', capInsetPx: 0 });
              const trimFrac = clampNumber(trimPx / curveLen, 0, 0.1);
              endFrac = clampNumber(endFrac - trimFrac, startFrac, entry.endFrac);
            }
            if (endFrac > startFrac + 0.0005) {
              pushCurveFractionPatch('main', curve, startFrac, endFrac);
            }
          }

          const bridge = boundaryBridges[entryIndex] ?? null;
          if (bridge) {
            pushCurvePatch(bridge.overlay ? 'overlay' : 'under', bridge.curve, bridge.kind === 'start', bridge.kind === 'end');
          }
        }

        for (const bridge of arcEdgeBridges) {
          pushCurvePatch(bridge.overlay ? 'overlay' : 'under', bridge.curve, bridge.kind === 'start', bridge.kind === 'end');
        }
      };

      type RowBoundaryBridge = {
        curve: CubicBezier;
        overlay: boolean;
        continuesAfter: boolean;
        kind: 'continuation' | 'start' | 'end';
      };
      const rowStartTrimPx = new Array(slices.length).fill(0) as number[];
      const rowEndTrimPx = new Array(slices.length).fill(0) as number[];
      const rowBoundaryBridges: Array<RowBoundaryBridge | null> = new Array(Math.max(0, slices.length - 1)).fill(null);
      type RowBoundaryMeta = {
        sliceIndex: number;
        kind: 'continuation' | 'start' | 'end';
        boundaryX: number;
        leftPresent: boolean;
        rightPresent: boolean;
        leftCenter: number;
        rightCenter: number;
        spanPx: number;
        compact: boolean;
      };
      const rowBoundaryMetas: RowBoundaryMeta[] = [];

      for (let sliceIndex = 0; sliceIndex < slices.length - 1; sliceIndex += 1) {
        const leftSlice = slices[sliceIndex]!;
        const rightSlice = slices[sliceIndex + 1]!;
        const boundaryX = row.direction === 'ltr' ? leftSlice.right : leftSlice.left;
        const isTurnHandoff = nextRow != null && Math.abs(boundaryX - rowTerminalX) <= 0.01;
        if (isTurnHandoff) continue;
        const leftActual = actualPipeIds(pipeIdsForSlice(leftSlice));
        const rightActual = actualPipeIds(pipeIdsForSlice(rightSlice));
        const unionOrder = transitionPhaseOrder(leftActual, rightActual);
        if (!unionOrder.includes(phaseId)) continue;
        const leftPresent = leftActual.includes(phaseId);
        const rightPresent = rightActual.includes(phaseId);
        if (!leftPresent && !rightPresent) continue;
        const leftCenter = getPhaseCenter('left', phaseId, unionOrder, leftActual, 0);
        const rightCenter = getPhaseCenter('right', phaseId, unionOrder, rightActual, 0);
        if (leftPresent === rightPresent && Math.abs(leftCenter - rightCenter) <= 0.25) continue;
        const kind = leftPresent && rightPresent ? 'continuation' : (leftPresent ? 'end' : 'start');
        const spanPx = transitionSpanPx(leftSlice, rightSlice);
        const localLenPx = Math.abs(leftSlice.right - leftSlice.left) + Math.abs(rightSlice.right - rightSlice.left);
        const compact = localLenPx < PHASE_TRANSITION_MIN_RENDER_PX;
        if (leftPresent) rowEndTrimPx[sliceIndex] = Math.max(rowEndTrimPx[sliceIndex]!, spanPx);
        if (rightPresent) rowStartTrimPx[sliceIndex + 1] = Math.max(rowStartTrimPx[sliceIndex + 1]!, spanPx);
        rowBoundaryMetas.push({ sliceIndex, kind, boundaryX, leftPresent, rightPresent, leftCenter, rightCenter, spanPx, compact });
      }

      const yBySliceIndex = slices.map((slice) => phaseCenterYForSlice(row, slice, phaseId));

      for (let sliceIndex = 0; sliceIndex < slices.length; sliceIndex += 1) {
        const slice = slices[sliceIndex]!;
        const y = yBySliceIndex[sliceIndex] ?? null;
        if (y == null) continue;
        const startX = row.direction === 'ltr' ? slice.left : slice.right;
        const endX = row.direction === 'ltr' ? slice.right : slice.left;
        const lenPx = Math.abs(endX - startX);
        const totalTrimPx = (rowStartTrimPx[sliceIndex] ?? 0) + (rowEndTrimPx[sliceIndex] ?? 0);
        const maxTrimPx = Math.max(0, lenPx - 0.35);
        if (totalTrimPx > maxTrimPx && totalTrimPx > 0) {
          const scale = maxTrimPx / totalTrimPx;
          rowStartTrimPx[sliceIndex] = (rowStartTrimPx[sliceIndex] ?? 0) * scale;
          rowEndTrimPx[sliceIndex] = (rowEndTrimPx[sliceIndex] ?? 0) * scale;
        }
      }

      for (let sliceIndex = 0; sliceIndex < slices.length; sliceIndex += 1) {
        const slice = slices[sliceIndex]!;
        const y = yBySliceIndex[sliceIndex] ?? null;
        if (y == null) continue;
        const startTrimPx = rowStartTrimPx[sliceIndex] ?? 0;
        const endTrimPx = rowEndTrimPx[sliceIndex] ?? 0;
        if (startTrimPx <= 0 || endTrimPx <= 0) continue;
        const rawStartX = row.direction === 'ltr' ? slice.left : slice.right;
        const rawEndX = row.direction === 'ltr' ? slice.right : slice.left;
        const totalLenPx = Math.abs(rawEndX - rawStartX);
        const collapsed = collapseTinyResidualSpanPx(startTrimPx, endTrimPx, totalLenPx, PHASE_INLINE_FRAGMENT_MIN_PX);
        rowStartTrimPx[sliceIndex] = collapsed.startTrimPx;
        rowEndTrimPx[sliceIndex] = collapsed.endTrimPx;
      }

      for (const meta of rowBoundaryMetas) {
        const leftTrimPx = rowEndTrimPx[meta.sliceIndex] ?? 0;
        const rightTrimPx = rowStartTrimPx[meta.sliceIndex + 1] ?? 0;
        const leftTailPx = !meta.leftPresent ? (rightTrimPx * PHASE_TRANSITION_TAIL_FRACTION) : 0;
        const rightTailPx = !meta.rightPresent ? (leftTrimPx * PHASE_TRANSITION_TAIL_FRACTION) : 0;
        const leftPointRaw = {
          x: meta.boundaryX - (dirSign * (meta.leftPresent ? leftTrimPx : -leftTailPx)),
          y: row.centerY + PIPE_RENDER_NUDGE_PX + meta.leftCenter
        };
        const rightPointRaw = {
          x: meta.boundaryX + (dirSign * (meta.rightPresent ? rightTrimPx : rightTailPx)),
          y: row.centerY + PIPE_RENDER_NUDGE_PX + meta.rightCenter
        };
        if (Math.hypot(rightPointRaw.x - leftPointRaw.x, rightPointRaw.y - leftPointRaw.y) <= 0.05) continue;
        const tangent = { x: dirSign, y: 0 };
        const seamOverlapPx = PHASE_TRANSITION_SEAM_OVERLAP_PX;
        const startOverlapPx = meta.leftPresent ? seamOverlapPx : 0;
        const endOverlapPx = meta.rightPresent ? seamOverlapPx : 0;
        const leftPoint = snapHalfPxPoint(offsetPointAlongTangent(leftPointRaw, tangent, -startOverlapPx));
        const rightPoint = snapHalfPxPoint(offsetPointAlongTangent(rightPointRaw, tangent, endOverlapPx));
        rowBoundaryBridges[meta.sliceIndex] = {
          curve: buildCenterlineTransition(leftPoint, rightPoint, tangent, tangent, meta.spanPx, meta.compact),
          overlay: meta.kind === 'continuation',
          continuesAfter: meta.kind !== 'end',
          kind: meta.kind
        };
      }

      for (let sliceIndex = 0; sliceIndex < slices.length; sliceIndex += 1) {
        const slice = slices[sliceIndex]!;
        const y = yBySliceIndex[sliceIndex] ?? null;
        if (y != null) {
          const prevY = sliceIndex > 0 ? (yBySliceIndex[sliceIndex - 1] ?? null) : null;
          const nextY = sliceIndex < slices.length - 1 ? (yBySliceIndex[sliceIndex + 1] ?? null) : null;
          const hasIncomingBridge = sliceIndex > 0 ? (rowBoundaryBridges[sliceIndex - 1]?.continuesAfter ?? false) : false;
          const hasOutgoingBridge = rowBoundaryBridges[sliceIndex] != null;
          const rawStartX = row.direction === 'ltr' ? slice.left : slice.right;
          const rawEndX = row.direction === 'ltr' ? slice.right : slice.left;
          const rawLenPx = Math.abs(rawEndX - rawStartX);
          if (rawLenPx <= 0.35) {
            const bridge = rowBoundaryBridges[sliceIndex] ?? null;
            if (bridge) {
              pushCurvePatch(bridge.overlay ? 'overlay' : 'under', bridge.curve, bridge.kind === 'start', bridge.kind === 'end');
            }
            continue;
          }
          let actualStartX = rawStartX + (dirSign * (rowStartTrimPx[sliceIndex] ?? 0));
          let actualEndX = rawEndX - (dirSign * (rowEndTrimPx[sliceIndex] ?? 0));
          if (!hasIncomingBridge && prevY == null) {
            actualStartX += dirSign * 0.01;
          }
          if (!hasOutgoingBridge && nextY == null) {
            actualEndX -= dirSign * 0.01;
          }
          const startX = snapHalfPx(actualStartX);
          const endX = snapHalfPx(actualEndX);
          const snappedY = snapHalfPx(y);
          const spanPx = Math.abs(endX - startX);
          if (spanPx > 0.01) {
            const roundStart = !hasIncomingBridge && prevY == null;
            const roundEnd = !hasOutgoingBridge && nextY == null;
            pushLinePatch('main', { x: startX, y: snappedY }, { x: endX, y: snappedY }, roundStart, roundEnd);
          }
        }

        const bridge = rowBoundaryBridges[sliceIndex] ?? null;
        if (!bridge) continue;
        pushCurvePatch(bridge.overlay ? 'overlay' : 'under', bridge.curve, bridge.kind === 'start', bridge.kind === 'end');
      }

      appendTurnArcSlices();
    }

    return fillPatches;
  };

  paintList.forEach((meta) => {
    basePaths.push(...buildFillForPhase(meta.id, meta.fill));
  });

  return basePaths;
});

const coloredPhaseFillPaths = computed(() => phaseFillPaths.value.filter((path) => path.phaseId !== DEFAULT_PIPE_ID));
const groupedColoredPhaseFillPaths = computed<GroupedPhaseFillPath[]>(() => {
  const grouped = new Map<string, GroupedPhaseFillPath>();

  for (const path of coloredPhaseFillPaths.value) {
    const key = `${path.phaseId}:${path.layer}:${path.fill}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.d = `${existing.d} ${path.d}`;
      continue;
    }
    grouped.set(key, {
      id: `grouped-${path.phaseId}-${path.layer}`,
      phaseId: path.phaseId,
      layer: path.layer,
      d: path.d,
      fill: path.fill
    });
  }

  return [...grouped.values()];
});
const coloredPhaseFillPathsUnder = computed(() => groupedColoredPhaseFillPaths.value.filter((path) => path.layer === 'under'));
const coloredPhaseFillPathsMain = computed(() => groupedColoredPhaseFillPaths.value.filter((path) => path.layer === 'main'));
const coloredPhaseFillPathsOverlay = computed(() => groupedColoredPhaseFillPaths.value.filter((path) => path.layer === 'overlay'));

const coloredPhaseStrokePaths = computed(() => {
  return phaseStrokePaths.value.filter((path) => path.phaseId !== DEFAULT_PIPE_ID);
});

const sortStrokeLayerPaths = (paths: PhaseStrokePath[]) => [...paths].sort((left, right) => right.zIndex - left.zIndex);
const coloredPhaseStrokePathsUnder = computed(() => sortStrokeLayerPaths(coloredPhaseStrokePaths.value.filter((path) => path.layer === 'under')));
const coloredPhaseStrokePathsMain = computed(() => sortStrokeLayerPaths(coloredPhaseStrokePaths.value.filter((path) => path.layer === 'main')));
const coloredPhaseStrokePathsOverlay = computed(() => sortStrokeLayerPaths(coloredPhaseStrokePaths.value.filter((path) => path.layer === 'overlay')));

const phaseHitStrokePaths = computed(() => {
  const grouped = new Map<string, { phaseId: string; phaseTitle: string; d: string; strokeWidth: number; interactive: boolean }>();
  for (const path of coloredPhaseStrokePaths.value) {
    const existing = grouped.get(path.phaseId);
    if (existing) {
      existing.d = `${existing.d} ${path.d}`;
      continue;
    }
    grouped.set(path.phaseId, {
      phaseId: path.phaseId,
      phaseTitle: path.phaseTitle,
      d: path.d,
      strokeWidth: path.strokeWidth,
      interactive: path.interactive
    });
  }
  return [...grouped.values()];
});

const sampledVisiblePhasePaths = computed<SampledVisiblePhasePath[]>(() => {
  const paths: SampledVisiblePhasePath[] = [];
  const sampleStepPx = 0.65;
  const clusterSampleStepPx = 0.35;
  const clusterMergeThresholdPx = PHASE_PIPE_HEIGHT_PX * 4;
  const halfWidth = PHASE_PIPE_HEIGHT_PX / 2;

  type SampledCenterPoint = BezierPoint & {
    offset: number;
    nx: number;
    ny: number;
    tx: number;
    ty: number;
  };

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
  type BoundaryTransition = {
    leftIndex: number;
    rightIndex: number;
    boundaryS: number;
    startS: number;
    endS: number;
    order: string[];
    transitions: BoundaryPhaseTransition[];
  };
  type GlobalCluster = {
    startS: number;
    endS: number;
    leftIndex: number;
    rightIndex: number;
    order: string[];
    boundaries: BoundaryTransition[];
  };
  type SubpathSegment = {
    points: SampledCenterPoint[];
    roundStart: boolean;
    roundEnd: boolean;
  };
  type PhaseSplineData = {
    phaseId: string;
    startS: number;
    endS: number;
    xs: number[];
    ys: number[];
    transitions: BoundaryPhaseTransition[];
    startRampEndS: number | null;
    endRampStartS: number | null;
  };
  type RibbonEdgePoint = BezierPoint & { offset: number };

  const pushSamplePoint = (subpath: SampledCenterPoint[], point: SampledCenterPoint) => {
    const prev = subpath[subpath.length - 1];
    if (prev && Math.hypot(prev.x - point.x, prev.y - point.y) <= 0.3) return;
    subpath.push(point);
  };

  const pushRibbonPoint = (points: RibbonEdgePoint[], point: RibbonEdgePoint) => {
    const prev = points[points.length - 1];
    if (prev && Math.hypot(prev.x - point.x, prev.y - point.y) <= 0.3) return;
    points.push(point);
  };

  const sampleCap = (center: SampledCenterPoint, direction: 1 | -1) => {
    const points: BezierPoint[] = [];
    const steps = 14;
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
  };

  const appendRoundedBoundary = (parts: string[], points: BezierPoint[], moveToStart = false) => {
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
      const turnCos = clampNumber((inUx * outUx) + (inUy * outUy), -1, 1);
      const cornerRadius = Math.min(halfWidth * 0.95, inLen * 0.42, outLen * 0.42);
      const shouldRound = turnCos < 0.992 && cornerRadius >= 0.75;

      if (!shouldRound) {
        const mid = {
          x: (current.x + next.x) / 2,
          y: (current.y + next.y) / 2
        };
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
  };

  const pathForRibbonEdges = (topPoints: BezierPoint[], bottomPoints: BezierPoint[]) => {
    if (topPoints.length < 2 || bottomPoints.length < 2) return '';
    const reversedBottom = [...bottomPoints].reverse();

    const parts: string[] = [];
    appendRoundedBoundary(parts, topPoints, true);
    appendRoundedBoundary(parts, reversedBottom, false);
    parts.push('Z');
    return parts.join(' ');
  };

  const pathForSubpath = (subpath: SampledCenterPoint[], roundStart = true, roundEnd = true) => {
    if (subpath.length < 2) return '';
    const upper = subpath.map((point) => ({
      x: point.x + (point.nx * halfWidth),
      y: point.y + (point.ny * halfWidth)
    }));
    const lower = subpath.map((point) => ({
      x: point.x - (point.nx * halfWidth),
      y: point.y - (point.ny * halfWidth)
    }));
    const start = subpath[0]!;
    const end = subpath[subpath.length - 1]!;
    const startUpper = upper[0]!;
    const endLower = lower[lower.length - 1]!;
    const parts: string[] = [];
    appendRoundedBoundary(parts, upper, true);
    if (roundEnd) {
      for (const point of sampleCap(end, 1)) {
        parts.push(`L ${point.x} ${point.y}`);
      }
      parts.push(`L ${endLower.x} ${endLower.y}`);
    } else {
      parts.push(`L ${lower[lower.length - 1]!.x} ${lower[lower.length - 1]!.y}`);
    }
    const reversedLower = [...lower].reverse();
    appendRoundedBoundary(parts, reversedLower, false);
    if (roundStart) {
      for (const point of sampleCap(start, -1)) {
        parts.push(`L ${point.x} ${point.y}`);
      }
    } else {
      parts.push(`L ${upper[0]!.x} ${upper[0]!.y}`);
    }
    parts.push('Z');
    return parts.join(' ');
  };

  const smoothBoundaryPoints = (points: RibbonEdgePoint[]) => {
    if (points.length <= 2) return points;
    return points.map((point, index) => {
      if (index === 0 || index === points.length - 1) return point;
      const prev = points[index - 1]!;
      const next = points[index + 1]!;
      return {
        x: (prev.x * 0.2) + (point.x * 0.6) + (next.x * 0.2),
        y: (prev.y * 0.2) + (point.y * 0.6) + (next.y * 0.2),
        offset: (prev.offset * 0.2) + (point.offset * 0.6) + (next.offset * 0.2)
      } satisfies RibbonEdgePoint;
    });
  };

  const evalBoundedInterp = (xs: number[], ys: number[], x: number): number => {
    if (xs.length === 0) return 0;
    if (x <= xs[0]!) return ys[0]!;
    if (x >= xs[xs.length - 1]!) return ys[ys.length - 1]!;
    for (let index = 1; index < xs.length; index += 1) {
      if (x <= xs[index]!) {
        const span = Math.max(1e-6, xs[index]! - xs[index - 1]!);
        const t = (x - xs[index - 1]!) / span;
        const smooth = smootherStep01(t);
        return ys[index - 1]! + ((ys[index]! - ys[index - 1]!) * smooth);
      }
    }
    return ys[ys.length - 1]!;
  };

  const pointForRouteOffset = (piece: RoutePiece, routeS: number, offset: number): SampledCenterPoint => {
    const point = routePiecePointAt(piece, routeS);
    const normal = routePieceNormalAt(piece, routeS);
    const tangent = routePieceTangentAt(piece, routeS);
    return {
      x: point.x + (normal.x * offset),
      y: point.y + (normal.y * offset),
      offset,
      nx: normal.x,
      ny: normal.y,
      tx: tangent.x,
      ty: tangent.y
    } satisfies SampledCenterPoint;
  };

  const pieceForRouteS = (routeS: number) => {
    const target = clampNumber(routeS, routePieces.value[0]?.routeStart ?? 0, routePieces.value[routePieces.value.length - 1]?.routeEnd ?? 0);
    for (let index = 0; index < routePieces.value.length; index += 1) {
      const piece = routePieces.value[index]!;
      if (target <= piece.routeEnd + 0.01) return piece;
    }
    return routePieces.value[routePieces.value.length - 1] ?? null;
  };

  const boundaryTransitions: BoundaryTransition[] = [];
  for (let boundaryIndex = 0; boundaryIndex < routePieces.value.length - 1; boundaryIndex += 1) {
    const leftPiece = routePieces.value[boundaryIndex]!;
    const rightPiece = routePieces.value[boundaryIndex + 1]!;
    const leftActual = leftPiece.orderIds;
    const rightActual = rightPiece.orderIds;
    const unionOrder = transitionPhaseOrder(leftActual, rightActual);
    const transitions: BoundaryPhaseTransition[] = [];
    let startS = Number.POSITIVE_INFINITY;
    let endS = Number.NEGATIVE_INFINITY;

    unionOrder.forEach((phaseId) => {
      const leftPresent = leftActual.includes(phaseId);
      const rightPresent = rightActual.includes(phaseId);
      if (!leftPresent && !rightPresent) return;
      const leftCenter = getPhaseCenter('left', phaseId, unionOrder, leftActual, 0);
      const rightCenter = getPhaseCenter('right', phaseId, unionOrder, rightActual, 0);
      const kind = leftPresent && rightPresent ? 'continuation' : (leftPresent ? 'end' : 'start');
      if (kind === 'continuation' && Math.abs(leftCenter - rightCenter) <= 0.01) return;
      const boundaryS = leftPiece.routeEnd;
      const localLenPx = routePieceLength(leftPiece) + routePieceLength(rightPiece);
      const compact = localLenPx < PHASE_TRANSITION_MIN_RENDER_PX;
      const spanPx = transitionTrimSpanPx({
        localLenPx,
        dyPx: rightCenter - leftCenter,
        compact
      });
      const transitionStartS = clampNumber(boundaryS - spanPx, leftPiece.routeStart, boundaryS);
      const transitionEndS = clampNumber(boundaryS + spanPx, boundaryS, rightPiece.routeEnd);
      startS = Math.min(startS, transitionStartS);
      endS = Math.max(endS, transitionEndS);
      transitions.push({
        phaseId,
        leftIndex: boundaryIndex,
        rightIndex: boundaryIndex + 1,
        boundaryS,
        startS: transitionStartS,
        endS: transitionEndS,
        leftPresent,
        rightPresent,
        leftCenter,
        rightCenter,
        kind
      });
    });

    if (!transitions.length || !Number.isFinite(startS) || !Number.isFinite(endS)) continue;
    boundaryTransitions.push({
      leftIndex: boundaryIndex,
      rightIndex: boundaryIndex + 1,
      boundaryS: leftPiece.routeEnd,
      startS,
      endS,
      order: unionOrder,
      transitions
    });
  }

  const globalClusters: GlobalCluster[] = [];
  boundaryTransitions.forEach((boundary) => {
    const previous = globalClusters[globalClusters.length - 1];
    if (!previous) {
      globalClusters.push({
        startS: boundary.startS,
        endS: boundary.endS,
        leftIndex: boundary.leftIndex,
        rightIndex: boundary.rightIndex,
        order: [...boundary.order],
        boundaries: [boundary]
      });
      return;
    }
    const prevBoundary = previous.boundaries[previous.boundaries.length - 1]!;
    const boundaryGap = boundary.boundaryS - prevBoundary.boundaryS;
    if (boundary.startS <= previous.endS + 0.01 || boundaryGap < clusterMergeThresholdPx) {
      previous.startS = Math.min(previous.startS, boundary.startS);
      previous.endS = Math.max(previous.endS, boundary.endS);
      previous.leftIndex = Math.min(previous.leftIndex, boundary.leftIndex);
      previous.rightIndex = Math.max(previous.rightIndex, boundary.rightIndex);
      previous.order = transitionPhaseOrder(previous.order, boundary.order);
      previous.boundaries.push(boundary);
      return;
    }
    globalClusters.push({
      startS: boundary.startS,
      endS: boundary.endS,
      leftIndex: boundary.leftIndex,
      rightIndex: boundary.rightIndex,
      order: [...boundary.order],
      boundaries: [boundary]
    });
  });

  const stableClusterOverlapPx = 1.15;
  const clusterPathsByPhase = new Map<string, Array<{ d: string; zIndex: number }>>();
  globalClusters.forEach((cluster, clusterIndex) => {
    const clusterPieces = routePieces.value.slice(cluster.leftIndex, cluster.rightIndex + 1);
    const resolveClusterOrder = () => {
      const scoredOrders = new Map<string, { order: string[]; score: number }>();
      clusterPieces.forEach((piece) => {
        const ids = actualPipeIds(piece.orderIds);
        if (ids.length <= 1) return;
        const key = ids.join('|');
        const weight = routePieceLength(piece) * (piece.kind === 'line' ? 4 : 1.25);
        const existing = scoredOrders.get(key);
        if (existing) {
          existing.score += weight;
          return;
        }
        scoredOrders.set(key, { order: [...ids], score: weight });
      });

      const preferred = [...scoredOrders.values()].sort((left, right) => right.score - left.score)[0]?.order ?? [...cluster.order];
      let merged = [...preferred];
      cluster.order.forEach((phaseId) => {
        if (!merged.includes(phaseId)) merged.push(phaseId);
      });
      clusterPieces.forEach((piece) => {
        actualPipeIds(piece.orderIds).forEach((phaseId) => {
          if (!merged.includes(phaseId)) merged.push(phaseId);
        });
      });
      return merged;
    };
    const clusterOrder = resolveClusterOrder();
    const renderStartS = Math.max(routePieces.value[cluster.leftIndex]!.routeStart, cluster.startS - stableClusterOverlapPx);
    const renderEndS = Math.min(routePieces.value[cluster.rightIndex]!.routeEnd, cluster.endS + stableClusterOverlapPx);
    type BoundaryAnchor = {
      s: number;
      offsets: number[];
      priority: number;
    };
    const stateOffsetsForOrder = (actualOrder: string[]) => {
      const activeSet = new Set(actualPipeIds(actualOrder));
      const activeCount = activeSet.size;
      let cursor = -(activeCount * PHASE_PIPE_HEIGHT_PX) / 2;
      const offsets = [cursor];
      clusterOrder.forEach((phaseId) => {
        if (activeSet.has(phaseId)) cursor += PHASE_PIPE_HEIGHT_PX;
        offsets.push(cursor);
      });
      return offsets;
    };

    const boundaryAnchors: BoundaryAnchor[] = [];
    const pushBoundaryAnchor = (s: number, actualOrder: string[], priority: number) => {
      boundaryAnchors.push({
        s,
        offsets: stateOffsetsForOrder(actualOrder),
        priority
      });
    };

    pushBoundaryAnchor(renderStartS, routePieces.value[cluster.leftIndex]!.orderIds, 1);
    cluster.boundaries.forEach((boundary) => {
      pushBoundaryAnchor(boundary.startS, routePieces.value[boundary.leftIndex]!.orderIds, 3);
      pushBoundaryAnchor(boundary.endS, routePieces.value[boundary.rightIndex]!.orderIds, 3);
    });
    const stableAnchorMinLenPx = Math.max(PHASE_PIPE_HEIGHT_PX * 3.25, clusterSampleStepPx * 2.5);
    clusterPieces.forEach((piece) => {
      const segStart = Math.max(renderStartS, piece.routeStart);
      const segEnd = Math.min(renderEndS, piece.routeEnd);
      if (segEnd <= segStart + 0.01) return;
      if (segEnd - segStart < stableAnchorMinLenPx) return;
      pushBoundaryAnchor((segStart + segEnd) / 2, piece.orderIds, 2);
    });
    pushBoundaryAnchor(renderEndS, routePieces.value[cluster.rightIndex]!.orderIds, 1);

    const mergedAnchors = [...boundaryAnchors]
      .sort((left, right) => left.s - right.s || right.priority - left.priority)
      .reduce<BoundaryAnchor[]>((acc, anchor) => {
        const prev = acc[acc.length - 1];
        if (!prev || Math.abs(prev.s - anchor.s) > 0.01) {
          acc.push(anchor);
        } else if (anchor.priority >= prev.priority) {
          acc[acc.length - 1] = anchor;
        }
        return acc;
      }, []);

    const boundaryTracks = Array.from({ length: clusterOrder.length + 1 }, () => ({ xs: [] as number[], ys: [] as number[] }));
    mergedAnchors.forEach((anchor) => {
      anchor.offsets.forEach((offset, index) => {
        boundaryTracks[index]!.xs.push(anchor.s);
        boundaryTracks[index]!.ys.push(offset);
      });
    });

    const boundaryPoints = Array.from({ length: clusterOrder.length + 1 }, () => [] as RibbonEdgePoint[]);
    const offsetTotals = new Map<string, { sum: number; count: number }>();
    const maxThicknessByPhase = new Map<string, number>();

    let pieceIndex = cluster.leftIndex;
    const steps = Math.max(12, Math.ceil((renderEndS - renderStartS) / clusterSampleStepPx));
    for (let step = 0; step <= steps; step += 1) {
      const s = renderStartS + (((renderEndS - renderStartS) * step) / steps);
      while (pieceIndex < routePieces.value.length - 1 && s > routePieces.value[pieceIndex]!.routeEnd + 0.01) {
        pieceIndex += 1;
      }
      const piece = routePieces.value[pieceIndex]!;
      const routePoint = routePiecePointAt(piece, s);
      const normal = routePieceNormalAt(piece, s);
      const boundaryOffsets = boundaryTracks.map((track) => evalBoundedInterp(track.xs, track.ys, s));
      boundaryOffsets.forEach((offset, index) => {
        pushRibbonPoint(boundaryPoints[index]!, {
          x: routePoint.x + (normal.x * offset),
          y: routePoint.y + (normal.y * offset),
          offset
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

    const smoothedBoundaries = boundaryPoints;
    clusterOrder.forEach((phaseId, phaseIndex) => {
      const topPoints = smoothedBoundaries[phaseIndex] ?? [];
      const bottomPoints = smoothedBoundaries[phaseIndex + 1] ?? [];
      if ((maxThicknessByPhase.get(phaseId) ?? 0) <= 0.2) return;
      if (topPoints.length < 2 || bottomPoints.length < 2) return;
      const d = pathForRibbonEdges(topPoints, bottomPoints);
      if (!d) return;
      const phase = phaseById.value.get(phaseId);
      if (!phase) return;
      const totals = offsetTotals.get(phaseId) ?? { sum: 0, count: 1 };
      const entries = clusterPathsByPhase.get(phaseId) ?? [];
      entries.push({
        d,
        zIndex: totals.sum / Math.max(1, totals.count)
      });
      clusterPathsByPhase.set(phaseId, entries);
    });
  });

  for (const phase of props.phases ?? []) {
    const phaseId = phase.id;
    const phaseTitle = phase.title;
    const phaseStroke = phaseFill(phase, activePhaseFocusId.value);
    const presentPieceIndices: number[] = [];
    routePieces.value.forEach((piece, index) => {
      if (piece.orderIds.includes(phaseId)) presentPieceIndices.push(index);
    });
    if (!presentPieceIndices.length) continue;

    const runs: Array<{ startIndex: number; endIndex: number }> = [];
    let runStart = presentPieceIndices[0]!;
    let prevIndex = runStart;
    for (let index = 1; index < presentPieceIndices.length; index += 1) {
      const current = presentPieceIndices[index]!;
      if (current !== prevIndex + 1) {
        runs.push({ startIndex: runStart, endIndex: prevIndex });
        runStart = current;
      }
      prevIndex = current;
    }
    runs.push({ startIndex: runStart, endIndex: prevIndex });

    const subpathSegments: SubpathSegment[] = [];

    const sampleStableRange = (
      runStartIndex: number,
      runEndIndex: number,
      startS: number,
      endS: number
    ) => {
      const subpath: SampledCenterPoint[] = [];
      for (let pieceIndex = runStartIndex; pieceIndex <= runEndIndex; pieceIndex += 1) {
        const piece = routePieces.value[pieceIndex]!;
        if (!piece.orderIds.includes(phaseId)) continue;
        const segStart = Math.max(startS, piece.routeStart);
        const segEnd = Math.min(endS, piece.routeEnd);
        if (segEnd <= segStart + 0.01) continue;
        const laneIndex = piece.orderIds.indexOf(phaseId);
        if (laneIndex === -1) continue;
        const centers = getLaneCenters(piece.orderIds);
        const offset = centers[laneIndex] ?? 0;
        const steps = Math.max(1, Math.ceil((segEnd - segStart) / sampleStepPx));
        for (let step = 0; step <= steps; step += 1) {
          const s = segStart + (((segEnd - segStart) * step) / steps);
          pushSamplePoint(subpath, pointForRouteOffset(piece, s, offset));
        }
      }
      return subpath;
    };

    for (const run of runs) {
      const runSegments: SubpathSegment[] = [];
      const runStartS = routePieces.value[run.startIndex]!.routeStart;
      const runEndS = routePieces.value[run.endIndex]!.routeEnd;
      let cursorS = runStartS;
      const overlappingClusters = globalClusters.filter((cluster) => cluster.endS > runStartS + 0.01 && cluster.startS < runEndS - 0.01);
      for (const cluster of overlappingClusters) {
        const stableEnd = Math.min(runEndS, cluster.startS);
        if (stableEnd > cursorS + 0.01) {
          const stableSubpath = sampleStableRange(run.startIndex, run.endIndex, cursorS, stableEnd);
          if (stableSubpath.length >= 2) runSegments.push({ points: stableSubpath, roundStart: false, roundEnd: false });
        }
        cursorS = Math.max(cursorS, cluster.endS);
      }

      if (cursorS < runEndS - 0.01) {
        const stableSubpath = sampleStableRange(run.startIndex, run.endIndex, cursorS, runEndS);
        if (stableSubpath.length >= 2) runSegments.push({ points: stableSubpath, roundStart: false, roundEnd: false });
      }

      if (runSegments.length > 0) {
        runSegments[0]!.roundStart = true;
        runSegments[runSegments.length - 1]!.roundEnd = true;
        subpathSegments.push(...runSegments);
      }
    }

    let segmentIndex = 0;
    for (const subpath of subpathSegments) {
      const d = pathForSubpath(subpath.points, subpath.roundStart, subpath.roundEnd);
      if (!d) continue;
      const avgOffset = subpath.points.reduce((sum, point) => sum + point.offset, 0) / subpath.points.length;
      paths.push({
        id: `sampled-phase-${phaseId}-${segmentIndex++}`,
        phaseId,
        phaseTitle,
        d,
        fill: phaseStroke,
        zIndex: avgOffset
      });
    }

    const clusterSegments = clusterPathsByPhase.get(phaseId) ?? [];
    clusterSegments.forEach((segment) => {
      paths.push({
        id: `sampled-phase-cluster-${phaseId}-${segmentIndex++}`,
        phaseId,
        phaseTitle,
        d: segment.d,
        fill: phaseStroke,
        zIndex: segment.zIndex
      });
    });
  }

  return [...paths].sort((left, right) => right.zIndex - left.zIndex);
});

function laneOffsetsForLaneCount(count: number) {
  const laneCount = clampNumber(Math.floor(count), 1, MAX_PHASE_PIPES);
  const centers = getLaneCenters(Array.from({ length: laneCount }, (_, index) => `lane-${index}`));
  if (laneCount === 1) return [0, 0, 0];
  if (laneCount === 2) {
    // Keep a continuous 3-lane system without introducing new “rail starts”.
    // Duplicate the TOP lane so the bottom lane stays stable as lane-2 across 3->2 merges.
    return [centers[0] ?? 0, centers[0] ?? 0, centers[1] ?? 0];
  }
  return [centers[0] ?? 0, centers[1] ?? 0, centers[2] ?? 0];
}

type LaneRailPath = {
  laneIndex: number;
  d: string;
};

// Centerline-based neutral rails (3 global lanes, collapsing when fewer lanes are active).
// This avoids composing the neutral track from many rounded filled patches.
const laneRailPaths = computed<LaneRailPath[]>(() => {
  const paths: LaneRailPath[] = [];

  const eps = 0.45;

  const appendLine = (parts: string[], pen: BezierPoint | null, start: BezierPoint, end: BezierPoint) => {
    if (!pen || Math.hypot(pen.x - start.x, pen.y - start.y) > eps) {
      parts.push(`M ${start.x} ${start.y}`);
    } else if (Math.hypot(pen.x - start.x, pen.y - start.y) > 0.01) {
      parts.push(`L ${start.x} ${start.y}`);
    }
    parts.push(`L ${end.x} ${end.y}`);
    return end;
  };

  const appendCubic = (parts: string[], pen: BezierPoint | null, curve: CubicBezier) => {
    const start = curve.p0;
    if (!pen || Math.hypot(pen.x - start.x, pen.y - start.y) > eps) {
      parts.push(`M ${start.x} ${start.y}`);
    } else if (Math.hypot(pen.x - start.x, pen.y - start.y) > 0.01) {
      parts.push(`L ${start.x} ${start.y}`);
    }
    parts.push(`C ${curve.p1.x} ${curve.p1.y}, ${curve.p2.x} ${curve.p2.y}, ${curve.p3.x} ${curve.p3.y}`);
    return curve.p3;
  };

  const connectorBetween = (from: BezierPoint, to: BezierPoint, fromTangent: BezierPoint, toTangent: BezierPoint) => {
    const travel = Math.hypot(to.x - from.x, to.y - from.y);
    const compact = travel < PHASE_TRANSITION_MIN_RENDER_PX;
    return transitionConnectorCurve({
      start: from,
      end: to,
      startTangent: fromTangent,
      endTangent: toTangent,
      suggestedSpanPx: PHASE_PIPE_TRANSITION_PX,
      compact
    });
  };

  for (let laneIndex = 0; laneIndex < MAX_PHASE_PIPES; laneIndex += 1) {
    const parts: string[] = [];
    let pen: BezierPoint | null = null;
    let penTangent: BezierPoint = { x: 1, y: 0 };

    for (let rowIndex = 0; rowIndex < rowSlices.value.length; rowIndex += 1) {
      const { row, slices } = rowSlices.value[rowIndex]!;
      if (!slices.length) continue;

      const dirSign = row.direction === 'ltr' ? 1 : -1;
      const baseY = row.centerY + PIPE_RENDER_NUDGE_PX;

      for (let sliceIndex = 0; sliceIndex < slices.length; sliceIndex += 1) {
        const slice = slices[sliceIndex]!;
        const startX = row.direction === 'ltr' ? slice.left : slice.right;
        const endX = row.direction === 'ltr' ? slice.right : slice.left;
        if (Math.abs(endX - startX) <= 0.35) continue;

        const order = actualPipeIds(pipeIdsForSlice(slice));
        const laneCount = Math.max(1, order.length);
        const offsets = laneOffsetsForLaneCount(laneCount);
        const y = snapHalfPx(baseY + (offsets[laneIndex] ?? 0));
        const start = { x: snapHalfPx(startX), y };
        const end = { x: snapHalfPx(endX), y };
        const tangent = { x: dirSign, y: 0 };

        if (pen && Math.hypot(pen.x - start.x, pen.y - start.y) > eps) {
          const curve = connectorBetween(pen, start, penTangent, tangent);
          pen = appendCubic(parts, pen, curve);
        }

        pen = appendLine(parts, pen, start, end);
        penTangent = tangent;
      }

      const isLastRow = rowIndex === rowSlices.value.length - 1;
      if (isLastRow) continue;

      const nextRowEntry = rowSlices.value[rowIndex + 1] ?? null;
      const nextRow = nextRowEntry?.row ?? null;
      const nextRowSlices = nextRowEntry?.slices ?? null;
      if (!nextRow || !nextRowSlices?.length) continue;

      const boundaryYearVisual = row.items[row.items.length - 1] ?? null;
      const turnYearVisual = turnYearVisualByRowIndex.value.get(rowIndex) ?? null;
      const turnYearDraft = turnYearDraftByRowIndex.value.get(rowIndex) ?? null;
      if (!boundaryYearVisual || !turnYearVisual || !turnYearDraft) continue;

      const rowEdgeX = row.direction === 'ltr' ? flowEndX.value : flowStartX.value;
      const turnMidY = (row.centerY + nextRow.centerY) / 2;
      const turnTickX = rowEdgeX + (dirSign * TURN_RADIUS_PX);

      type ArcEntry = {
        ids: string[];
        startFrac: number;
        endFrac: number;
        curveForOffset: (laneOffset: number) => CubicBezier;
      };

      const boundarySlices = [...boundaryYearVisual.slices].sort((left, right) => left.startMs - right.startMs);
      const firstHalfEntries: ArcEntry[] = boundarySlices.map((boundarySlice) => {
        const ids = actualPipeIds(pipeIdsForSlice(boundarySlice));
        const fractions = sliceFractionsWithinVisual(boundarySlice, boundaryYearVisual);
        return {
          ids,
          startFrac: fractions.start,
          endFrac: fractions.end,
          curveForOffset: (laneOffset: number) => {
            const startY = row.centerY + PIPE_RENDER_NUDGE_PX + laneOffset;
            const tickX = turnTickX - (dirSign * laneOffset);
            return firstHalfTurnCurve(rowEdgeX, startY, tickX, turnMidY);
          }
        };
      });

      let prevTurnIds = boundarySlices.length
        ? pipeIdsForSlice(boundarySlices[boundarySlices.length - 1]!)
        : (() => {
            const incoming = nextRowSlices?.[0] ? pipeIdsForSlice(nextRowSlices[0]) : [DEFAULT_PIPE_ID];
            return incoming.length > 1 ? [...incoming].reverse() : incoming;
          })();

      const secondHalfEntries: ArcEntry[] = [];
      for (const turnSlice of [...turnYearVisual.slices].sort((left, right) => left.startMs - right.startMs)) {
        const ids = turnSlice.activePhases.length > 0
          ? stablePhaseIdOrder(prevTurnIds, turnSlice.activePhases)
          : [DEFAULT_PIPE_ID];
        prevTurnIds = ids;
        const actual = actualPipeIds(ids);
        const fractions = sliceFractionsWithinVisual(turnSlice, turnYearVisual);
        secondHalfEntries.push({
          ids: actual,
          startFrac: fractions.start,
          endFrac: fractions.end,
          curveForOffset: (laneOffset: number) => {
            const tickX = turnTickX - (dirSign * laneOffset);
            const rowStartY = nextRow.centerY + PIPE_RENDER_NUDGE_PX - laneOffset;
            return secondHalfTurnCurve(tickX, turnMidY, rowEdgeX, rowStartY);
          }
        });
      }

      const arcEntries: ArcEntry[] = [...firstHalfEntries, ...secondHalfEntries];
      for (const entry of arcEntries) {
        const laneCount = Math.max(1, entry.ids.length);
        const offsets = laneOffsetsForLaneCount(laneCount);
        const laneOffset = offsets[laneIndex] ?? 0;
        const curve = entry.curveForOffset(laneOffset);
        const startT = cubicLengthFractions(curve, entry.startFrac);
        const endT = cubicLengthFractions(curve, entry.endFrac);
        const subcurve = cubicSubsegment(curve, startT, endT);
        if (!subcurve) continue;

        const tangentStart = cubicTangentUnit(subcurve, 0);
        if (pen && Math.hypot(pen.x - subcurve.p0.x, pen.y - subcurve.p0.y) > eps) {
          const connector = connectorBetween(pen, subcurve.p0, penTangent, tangentStart);
          pen = appendCubic(parts, pen, connector);
        }

        pen = appendCubic(parts, pen, subcurve);
        penTangent = cubicTangentUnit(subcurve, 1);
      }
    }

    paths.push({ laneIndex, d: parts.join(' ') });
  }

  return paths;
});

const visibleNeutralRailPaths = computed<string[]>(() => {
  const parts: string[] = [];
  const eps = 0.45;
  let pen: BezierPoint | null = null;
  let penTangent: BezierPoint = { x: 1, y: 0 };

  const resetPen = () => {
    pen = null;
    penTangent = { x: 1, y: 0 };
  };

  const appendLine = (start: BezierPoint, end: BezierPoint) => {
    if (!pen || Math.hypot(pen.x - start.x, pen.y - start.y) > eps) {
      parts.push(`M ${start.x} ${start.y}`);
    } else if (Math.hypot(pen.x - start.x, pen.y - start.y) > 0.01) {
      parts.push(`L ${start.x} ${start.y}`);
    }
    parts.push(`L ${end.x} ${end.y}`);
    pen = end;
  };

  const appendCubic = (curve: CubicBezier) => {
    const start = curve.p0;
    if (!pen || Math.hypot(pen.x - start.x, pen.y - start.y) > eps) {
      parts.push(`M ${start.x} ${start.y}`);
    } else if (Math.hypot(pen.x - start.x, pen.y - start.y) > 0.01) {
      parts.push(`L ${start.x} ${start.y}`);
    }
    parts.push(`C ${curve.p1.x} ${curve.p1.y}, ${curve.p2.x} ${curve.p2.y}, ${curve.p3.x} ${curve.p3.y}`);
    pen = curve.p3;
  };

  const connectorBetween = (from: BezierPoint, to: BezierPoint, fromTangent: BezierPoint, toTangent: BezierPoint) => {
    const travel = Math.hypot(to.x - from.x, to.y - from.y);
    const compact = travel < PHASE_TRANSITION_MIN_RENDER_PX;
    return transitionConnectorCurve({
      start: from,
      end: to,
      startTangent: fromTangent,
      endTangent: toTangent,
      suggestedSpanPx: PHASE_PIPE_TRANSITION_PX,
      compact
    });
  };

  for (let rowIndex = 0; rowIndex < rowSlices.value.length; rowIndex += 1) {
    const { row, slices } = rowSlices.value[rowIndex]!;
    if (!slices.length) continue;

    const dirSign = row.direction === 'ltr' ? 1 : -1;
    const baseY = row.centerY + PIPE_RENDER_NUDGE_PX;

    for (let sliceIndex = 0; sliceIndex < slices.length; sliceIndex += 1) {
      const slice = slices[sliceIndex]!;
      const ids = pipeIdsForSlice(slice);
      const isDefaultOnly = ids.length === 1 && ids[0] === DEFAULT_PIPE_ID;
      if (!isDefaultOnly) {
        resetPen();
        continue;
      }
      const startX = row.direction === 'ltr' ? slice.left : slice.right;
      const endX = row.direction === 'ltr' ? slice.right : slice.left;
      if (Math.abs(endX - startX) <= 0.35) continue;
      const start = { x: snapHalfPx(startX), y: snapHalfPx(baseY) };
      const end = { x: snapHalfPx(endX), y: snapHalfPx(baseY) };
      const tangent = { x: dirSign, y: 0 };
      if (pen && Math.hypot(pen.x - start.x, pen.y - start.y) > eps) {
        appendCubic(connectorBetween(pen, start, penTangent, tangent));
      }
      appendLine(start, end);
      penTangent = tangent;
    }

    const isLastRow = rowIndex === rowSlices.value.length - 1;
    if (isLastRow) {
      resetPen();
      continue;
    }

    const nextRowEntry = rowSlices.value[rowIndex + 1] ?? null;
    const nextRow = nextRowEntry?.row ?? null;
    if (!nextRow) {
      resetPen();
      continue;
    }

    const boundaryYearVisual = row.items[row.items.length - 1] ?? null;
    const turnYearVisual = turnYearVisualByRowIndex.value.get(rowIndex) ?? null;
    if (!boundaryYearVisual || !turnYearVisual) {
      resetPen();
      continue;
    }

    const rowEdgeX = row.direction === 'ltr' ? flowEndX.value : flowStartX.value;
    const turnMidY = (row.centerY + nextRow.centerY) / 2;
    const turnTickX = rowEdgeX + (dirSign * TURN_RADIUS_PX);

    type ArcEntry = {
      ids: string[];
      startFrac: number;
      endFrac: number;
      curveForOffset: (laneOffset: number) => CubicBezier;
    };

    const boundarySlices = [...boundaryYearVisual.slices].sort((left, right) => left.startMs - right.startMs);
    const firstHalfEntries: ArcEntry[] = boundarySlices.map((boundarySlice) => {
      const ids = pipeIdsForSlice(boundarySlice);
      const fractions = sliceFractionsWithinVisual(boundarySlice, boundaryYearVisual);
      return {
        ids,
        startFrac: fractions.start,
        endFrac: fractions.end,
        curveForOffset: () => firstHalfTurnCurve(rowEdgeX, baseY, turnTickX, turnMidY)
      };
    });

    let prevTurnIds = boundarySlices.length
      ? pipeIdsForSlice(boundarySlices[boundarySlices.length - 1]!)
      : (() => {
          const incoming = nextRowEntry?.slices?.[0] ? pipeIdsForSlice(nextRowEntry.slices[0]) : [DEFAULT_PIPE_ID];
          return incoming.length > 1 ? [...incoming].reverse() : incoming;
        })();

    const secondHalfEntries: ArcEntry[] = [];
    for (const turnSlice of [...turnYearVisual.slices].sort((left, right) => left.startMs - right.startMs)) {
      const ids = turnSlice.activePhases.length > 0
        ? stablePhaseIdOrder(prevTurnIds, turnSlice.activePhases)
        : [DEFAULT_PIPE_ID];
      prevTurnIds = ids;
      const fractions = sliceFractionsWithinVisual(turnSlice, turnYearVisual);
      secondHalfEntries.push({
        ids,
        startFrac: fractions.start,
        endFrac: fractions.end,
        curveForOffset: () => secondHalfTurnCurve(turnTickX, turnMidY, rowEdgeX, nextRow.centerY + PIPE_RENDER_NUDGE_PX)
      });
    }

    const arcEntries: ArcEntry[] = [...firstHalfEntries, ...secondHalfEntries];
    for (const entry of arcEntries) {
      const isDefaultOnly = entry.ids.length === 1 && entry.ids[0] === DEFAULT_PIPE_ID;
      if (!isDefaultOnly) {
        resetPen();
        continue;
      }
      const curve = entry.curveForOffset(0);
      const startT = cubicLengthFractions(curve, entry.startFrac);
      const endT = cubicLengthFractions(curve, entry.endFrac);
      const subcurve = cubicSubsegment(curve, startT, endT);
      if (!subcurve) continue;
      const tangentStart = cubicTangentUnit(subcurve, 0);
      if (pen && Math.hypot(pen.x - subcurve.p0.x, pen.y - subcurve.p0.y) > eps) {
        appendCubic(connectorBetween(pen, subcurve.p0, penTangent, tangentStart));
      }
      appendCubic(subcurve);
      penTangent = cubicTangentUnit(subcurve, 1);
    }

    resetPen();
  }

  return parts.length ? [parts.join(' ')] : [];
});

const phaseOverlayFillPaths = computed<PhaseFillPath[]>(() => {
  // Legacy filled-patch renderer is disabled; stroked centerline renderer is source of truth.
  return [];
  /*
  const phaseList = props.phases ?? [];
  const paintList = phaseList.map((phase) => ({
    id: phase.id,
    fill: phaseFill(phase, activePhaseFocusId.value)
  }));

  const segmentFills: PhaseFillPath[] = [];
  const transitionUnderlays: PhaseFillPath[] = [];
  const transitionStartOverlays: PhaseFillPath[] = [];
  const transitionContinuationOverlays: PhaseFillPath[] = [];
  let transitionSeq = 0;

  const pushSegment = (phaseId: string, fill: string, d: string, suffix: string) => {
    if (!d) return;
    segmentFills.push({
      id: `${phaseId}-${suffix}-${segmentFills.length}`,
      phaseId,
      d,
      fill,
      overlay: false
    });
  };

  const pushTransition = (
    phaseId: string,
    fill: string,
    d: string,
    suffix: string,
    overlay = false,
    priority: 'start' | 'continuation' = 'continuation'
  ) => {
    if (!d) return;
    const target = overlay
      ? (priority === 'continuation' ? transitionContinuationOverlays : transitionStartOverlays)
      : transitionUnderlays;
    target.push({
      id: `${phaseId}-${suffix}-${transitionSeq++}`,
      phaseId,
      d,
      fill,
      overlay
    });
  };

  for (const meta of paintList) {
    const phaseId = meta.id;
    for (let rowIndex = 0; rowIndex < rowSlices.value.length; rowIndex += 1) {
      const { row, slices } = rowSlices.value[rowIndex]!;
      const dirSign = row.direction === 'ltr' ? 1 : -1;
      const rowTerminalX = row.direction === 'ltr' ? flowEndX.value : flowStartX.value;
      const isLastRow = rowIndex === rowSlices.value.length - 1;
      const nextRowEntry = !isLastRow ? rowSlices.value[rowIndex + 1] : null;
      const nextRow = nextRowEntry?.row ?? null;
      const nextRowSlices = nextRowEntry?.slices ?? null;
      const turnYearDraft = !isLastRow ? (turnYearDraftByRowIndex.value.get(rowIndex) ?? null) : null;
      const turnYear = turnYearDraft?.yearData.year ?? null;
      const turnMidY = !isLastRow && nextRow ? (row.centerY + nextRow.centerY) / 2 : null;
      const turnTickX = turnMidY != null
        ? (row.direction === 'ltr' ? flowEndX.value : flowStartX.value) + (dirSign * TURN_RADIUS_PX)
        : null;

      if (turnYear && turnMidY != null && turnTickX != null && nextRow) {
        const boundaryYearVisual = row.items[row.items.length - 1] ?? null;
        const turnYearVisualMap = turnYearVisualByRowIndex.value;
        const turnYearVisual = turnYearVisualMap?.get?.(rowIndex) ?? null;
        if (boundaryYearVisual && turnYearVisual) {
          const rowEdgeX = row.direction === 'ltr' ? flowEndX.value : flowStartX.value;
          type ArcEntry = {
            ids: string[];
            startFrac: number;
            endFrac: number;
            curveForOffset: (laneOffset: number) => CubicBezier;
          };
	          type ArcTransitionMeta = {
	            entryIndex: number;
	            kind: 'continuation' | 'start' | 'end';
	            compact: boolean;
	            overlay: boolean;
	            leftPresent: boolean;
	            rightPresent: boolean;
	            leftCenter: number;
	            rightCenter: number;
	            leftEntry: ArcEntry;
	            rightEntry: ArcEntry;
	            boundaryFrac: number;
	            spanPx: number;
	          };
          const boundarySlices = [...boundaryYearVisual.slices].sort((left, right) => left.startMs - right.startMs);
          const firstHalfEntries: ArcEntry[] = boundarySlices.map((boundarySlice) => {
            const ids = pipeIdsForSlice(boundarySlice);
            const fractions = sliceFractionsWithinVisual(boundarySlice, boundaryYearVisual);
            return {
              ids,
              startFrac: fractions.start,
              endFrac: fractions.end,
              curveForOffset: (laneOffset: number) => {
                const startY = row.centerY + PIPE_RENDER_NUDGE_PX + laneOffset;
                const tickX = turnTickX - (dirSign * laneOffset);
                return firstHalfTurnCurve(rowEdgeX, startY, tickX, turnMidY);
              }
            };
          });
          let prevTurnIds = boundarySlices.length
            ? pipeIdsForSlice(boundarySlices[boundarySlices.length - 1]!)
            : (() => {
                const incoming = nextRowSlices?.[0] ? pipeIdsForSlice(nextRowSlices[0]) : [DEFAULT_PIPE_ID];
                return incoming.length > 1 ? [...incoming].reverse() : incoming;
              })();
          const secondHalfEntries: ArcEntry[] = [];
          for (const turnSlice of [...turnYearVisual.slices].sort((left, right) => left.startMs - right.startMs)) {
            const ids = turnSlice.activePhases.length > 0
              ? stablePhaseIdOrder(prevTurnIds, turnSlice.activePhases)
              : [DEFAULT_PIPE_ID];
            prevTurnIds = ids;
            const fractions = sliceFractionsWithinVisual(turnSlice, turnYearVisual);
            secondHalfEntries.push({
              ids,
              startFrac: fractions.start,
              endFrac: fractions.end,
              curveForOffset: (laneOffset: number) => {
                const tickX = turnTickX - (dirSign * laneOffset);
                const rowStartY = nextRow.centerY + PIPE_RENDER_NUDGE_PX - laneOffset;
                return secondHalfTurnCurve(tickX, turnMidY, rowEdgeX, rowStartY);
              }
            });
          }
          const arcEntries: ArcEntry[] = [...firstHalfEntries, ...secondHalfEntries];
	          const startTrimByIndex = new Array(arcEntries.length).fill(0) as number[];
	          const endTrimByIndex = new Array(arcEntries.length).fill(0) as number[];
	          const hasTransitionStart = new Array(arcEntries.length).fill(false) as boolean[];
	          const hasTransitionEnd = new Array(arcEntries.length).fill(false) as boolean[];
	          const metas: ArcTransitionMeta[] = [];
	          type ArcEdgeMeta = {
	            kind: 'continuation' | 'start' | 'end';
	            compact: boolean;
	            overlay: boolean;
	            spanPx: number;
	            leftPoint: BezierPoint;
	            rightPoint: BezierPoint;
	            leftTangent: BezierPoint;
	            rightTangent: BezierPoint;
	          };
	          const edgeMetas: ArcEdgeMeta[] = [];
		          for (let entryIndex = 0; entryIndex < arcEntries.length - 1; entryIndex += 1) {
		            const leftEntry = arcEntries[entryIndex]!;
		            const rightEntry = arcEntries[entryIndex + 1]!;
		            const leftActual = actualPipeIds(leftEntry.ids);
		            const rightActual = actualPipeIds(rightEntry.ids);
	            const order = transitionPhaseOrder(leftActual, rightActual);
	            if (!order.includes(phaseId)) continue;
	            const leftPresent = leftActual.includes(phaseId);
	            const rightPresent = rightActual.includes(phaseId);
	            if (!leftPresent && !rightPresent) continue;
	            const kind = leftPresent && rightPresent
	              ? 'continuation'
	              : (leftPresent ? 'end' : 'start');
              // Same rule as linear sections: for a single-phase <-> baseline transition,
              // prefer a simple cap rather than connector geometry.
              if (isSinglePhaseToDefaultTransition({ kind, leftActual, rightActual, phaseId })) continue;
	            const leftCenter = centerlineForPhaseInLayout(order, leftActual, phaseId);
	            const rightCenter = centerlineForPhaseInLayout(order, rightActual, phaseId);
	            // If the lane center doesn't change and the phase doesn't start/end, no connector needed.
	            if (leftPresent === rightPresent && Math.abs(leftCenter - rightCenter) <= 0.01) continue;

	            const leftCurve = leftEntry.curveForOffset(leftCenter);
	            const rightCurve = rightEntry.curveForOffset(rightCenter);
	            const boundaryFrac = clampNumber((leftEntry.endFrac + rightEntry.startFrac) / 2, 0, 1);
	            const len = Math.max(1, Math.min(cubicApproxLength(leftCurve), cubicApproxLength(rightCurve)));
	            const leftFracSpan = Math.max(0, leftEntry.endFrac - leftEntry.startFrac);
	            const rightFracSpan = Math.max(0, rightEntry.endFrac - rightEntry.startFrac);
	            const localLenPx = len * Math.min(1, leftFracSpan + rightFracSpan);
	            if (localLenPx < PHASE_TRANSITION_COMPACT_MIN_PX) continue;
	            const compactTransition = localLenPx < PHASE_TRANSITION_MIN_RENDER_PX;
	            const trimSpanPx = transitionTrimSpanPx({
                localLenPx,
                dyPx: rightCenter - leftCenter,
                compact: compactTransition
              });
	            const trimFrac = clampNumber(trimSpanPx / len, 0.003, 0.055);
	            const leftTrimFrac = leftPresent ? trimFrac : 0;
	            const rightTrimFrac = rightPresent ? trimFrac : 0;
	            if (leftTrimFrac > 0) endTrimByIndex[entryIndex] = Math.max(endTrimByIndex[entryIndex]!, leftTrimFrac);
	            if (rightTrimFrac > 0) startTrimByIndex[entryIndex + 1] = Math.max(startTrimByIndex[entryIndex + 1]!, rightTrimFrac);
	            if (leftTrimFrac > 0) hasTransitionEnd[entryIndex] = true;
	            if (rightTrimFrac > 0) hasTransitionStart[entryIndex + 1] = true;
	            metas.push({
	              entryIndex,
	              kind,
	              compact: compactTransition,
	              overlay: kind !== 'end',
	              leftPresent,
	              rightPresent,
	              leftCenter,
	              rightCenter,
	              boundaryFrac,
	              leftEntry,
		              rightEntry,
		              spanPx: trimSpanPx,
		            });
		          }

	          // Arc boundary connectors:
	          // 1) from the last linear slice of the row into the boundary-tick arc year
	          // 2) from the turn-year arc into the first slice of the next row
	          const lastNonZeroSlice = (() => {
	            for (let i = slices.length - 1; i >= 0; i -= 1) {
	              const slice = slices[i]!;
	              if (Math.abs(slice.right - slice.left) > 0.35) return slice;
	            }
	            return null;
	          })();
	          const nextRowFirstSlice = nextRowSlices?.[0] ?? null;

	          const tryPushArcEdge = (args: {
	            side: 'enter' | 'exit';
	            leftActual: string[];
	            rightActual: string[];
	            leftPoint: BezierPoint;
	            rightPoint: BezierPoint;
	            leftTangent: BezierPoint;
	            rightTangent: BezierPoint;
	            arcTrimIndex: number;
	            arcTrimSide: 'start' | 'end';
	            arcCurve: CubicBezier;
	            arcPresent: boolean;
	            spanPx: number;
	            compact: boolean;
	          }) => {
	            const order = transitionPhaseOrder(args.leftActual, args.rightActual);
	            if (!order.includes(phaseId)) return;
	            const leftPresent = args.leftActual.includes(phaseId);
	            const rightPresent = args.rightActual.includes(phaseId);
	            if (!leftPresent && !rightPresent) return;
	            const kind = leftPresent && rightPresent ? 'continuation' : (leftPresent ? 'end' : 'start');
              if (isSinglePhaseToDefaultTransition({ kind, leftActual: args.leftActual, rightActual: args.rightActual, phaseId })) return;

	            const leftCenter = centerlineForPhaseInLayout(order, args.leftActual, phaseId);
	            const rightCenter = centerlineForPhaseInLayout(order, args.rightActual, phaseId);
	            if (leftPresent === rightPresent && Math.abs(leftCenter - rightCenter) <= 0.01) return;

	            // Trim the arc segment end/start so it doesn't cap underneath the connector.
	            if (args.arcPresent) {
	              const len = Math.max(1, cubicApproxLength(args.arcCurve));
	              const trimFrac = clampNumber(args.spanPx / len, 0.003, 0.055);
	              if (args.arcTrimSide === 'start') {
	                startTrimByIndex[args.arcTrimIndex] = Math.max(startTrimByIndex[args.arcTrimIndex] ?? 0, trimFrac);
	                hasTransitionStart[args.arcTrimIndex] = true;
	              } else {
	                endTrimByIndex[args.arcTrimIndex] = Math.max(endTrimByIndex[args.arcTrimIndex] ?? 0, trimFrac);
	                hasTransitionEnd[args.arcTrimIndex] = true;
	              }
	            }

	            edgeMetas.push({
	              kind,
	              compact: args.compact,
	              overlay: kind !== 'end',
	              spanPx: args.spanPx,
	              leftPoint: args.leftPoint,
	              rightPoint: args.rightPoint,
	              leftTangent: args.leftTangent,
	              rightTangent: args.rightTangent
	            });
	          };

	          // Enter edge (row -> arc)
	          if (lastNonZeroSlice && arcEntries.length > 0) {
	            const leftActual = actualPipeIds(pipeIdsForSlice(lastNonZeroSlice));
	            const rightActual = actualPipeIds(arcEntries[0]!.ids);
	            const order = transitionPhaseOrder(leftActual, rightActual);
	            if (order.includes(phaseId) && (leftActual.includes(phaseId) || rightActual.includes(phaseId))) {
	              const leftCenter = centerlineForPhaseInLayout(order, leftActual, phaseId);
	              const rightCenter = centerlineForPhaseInLayout(order, rightActual, phaseId);
	              const leftPresent = leftActual.includes(phaseId);
	              const rightPresent = rightActual.includes(phaseId);
	              const needs = leftPresent !== rightPresent || Math.abs(leftCenter - rightCenter) > 0.01;
	              if (needs) {
	                const arcCurve = arcEntries[0]!.curveForOffset(rightCenter);
	                const arcLen = Math.max(1, cubicApproxLength(arcCurve));
	                const rowLen = Math.max(1, Math.abs(lastNonZeroSlice.right - lastNonZeroSlice.left));
	                const localLenPx = Math.min(rowLen, arcLen);
	                if (localLenPx >= PHASE_TRANSITION_COMPACT_MIN_PX) {
	                  const compact = localLenPx < PHASE_TRANSITION_MIN_RENDER_PX;
		                  const spanPx = transitionTrimSpanPx({
	                      localLenPx,
	                      dyPx: rightCenter - leftCenter,
	                      compact
	                    });
		                  const seam = PHASE_TRANSITION_SEAM_OVERLAP_PX;
		                  // Same rule as linear transitions: never extend into the missing side for starts/ends.
		                  const leftSpanPx = leftPresent ? (spanPx + seam) : 0;
		                  const rightSpanPx = rightPresent ? (spanPx + seam) : 0;

	                  const leftX = snapHalfPx(rowEdgeX - (dirSign * leftSpanPx));
	                  const leftPoint = { x: leftX, y: row.centerY + PIPE_RENDER_NUDGE_PX + leftCenter };
	                  const leftTangent = { x: dirSign, y: 0 };

	                  const rightFrac = clampNumber(rightSpanPx / arcLen, 0, 0.12);
	                  const rightT = cubicLengthFractions(arcCurve, rightFrac);
	                  const rightPoint = cubicPoint(arcCurve, rightT);
	                  const rightTangent = cubicTangentUnit(arcCurve, rightT);

	                  tryPushArcEdge({
	                    side: 'enter',
	                    leftActual,
	                    rightActual,
	                    leftPoint,
	                    rightPoint,
	                    leftTangent,
	                    rightTangent,
	                    arcTrimIndex: 0,
	                    arcTrimSide: 'start',
	                    arcCurve,
	                    arcPresent: rightPresent,
	                    spanPx,
	                    compact
	                  });
	                }
	              }
	            }
	          }

	          // Exit edge (arc -> next row)
	          if (nextRowFirstSlice && arcEntries.length > 0) {
	            const leftActual = actualPipeIds(arcEntries[arcEntries.length - 1]!.ids);
	            const rightActual = actualPipeIds(pipeIdsForSlice(nextRowFirstSlice));
	            const order = transitionPhaseOrder(leftActual, rightActual);
	            if (order.includes(phaseId) && (leftActual.includes(phaseId) || rightActual.includes(phaseId))) {
	              const leftCenter = centerlineForPhaseInLayout(order, leftActual, phaseId);
	              const rightCenter = centerlineForPhaseInLayout(order, rightActual, phaseId);
	              const leftPresent = leftActual.includes(phaseId);
	              const rightPresent = rightActual.includes(phaseId);
	              const needs = leftPresent !== rightPresent || Math.abs(leftCenter - rightCenter) > 0.01;
	              if (needs) {
	                const arcCurve = arcEntries[arcEntries.length - 1]!.curveForOffset(leftCenter);
	                const arcLen = Math.max(1, cubicApproxLength(arcCurve));
	                const rowLen = Math.max(1, Math.abs(nextRowFirstSlice.right - nextRowFirstSlice.left));
	                const localLenPx = Math.min(rowLen, arcLen);
	                if (localLenPx >= PHASE_TRANSITION_COMPACT_MIN_PX) {
	                  const compact = localLenPx < PHASE_TRANSITION_MIN_RENDER_PX;
		                  const spanPx = transitionTrimSpanPx({
	                      localLenPx,
	                      dyPx: rightCenter - leftCenter,
	                      compact
	                    });
		                  const seam = PHASE_TRANSITION_SEAM_OVERLAP_PX;
		                  // Same rule as linear transitions: never extend into the missing side for starts/ends.
		                  const leftSpanPx = leftPresent ? (spanPx + seam) : 0;
		                  const rightSpanPx = rightPresent ? (spanPx + seam) : 0;

	                  const leftFrac = clampNumber(1 - (leftSpanPx / arcLen), 0, 1);
	                  const leftT = cubicLengthFractions(arcCurve, leftFrac);
	                  const leftPoint = cubicPoint(arcCurve, leftT);
	                  const leftTangent = cubicTangentUnit(arcCurve, leftT);

	                  const nextDirSign = nextRow.direction === 'ltr' ? 1 : -1;
	                  const rightX = snapHalfPx(rowEdgeX + (nextDirSign * rightSpanPx));
	                  const rightPoint = { x: rightX, y: nextRow.centerY + PIPE_RENDER_NUDGE_PX + rightCenter };
	                  const rightTangent = { x: nextDirSign, y: 0 };

	                  tryPushArcEdge({
	                    side: 'exit',
	                    leftActual,
	                    rightActual,
	                    leftPoint,
	                    rightPoint,
	                    leftTangent,
	                    rightTangent,
	                    arcTrimIndex: arcEntries.length - 1,
	                    arcTrimSide: 'end',
	                    arcCurve,
	                    arcPresent: leftPresent,
	                    spanPx,
	                    compact
	                  });
	                }
	              }
	            }
	          }

	          for (let entryIndex = 0; entryIndex < arcEntries.length; entryIndex += 1) {
	            const entry = arcEntries[entryIndex]!;
	            const laneIndex = entry.ids.indexOf(phaseId);
	            if (laneIndex === -1) continue;
            const prevEntry = entryIndex > 0 ? arcEntries[entryIndex - 1] : null;
            const nextEntry = entryIndex < arcEntries.length - 1 ? arcEntries[entryIndex + 1] : null;
            const segmentFrac = Math.max(0, entry.endFrac - entry.startFrac);
            const totalTrimFrac = (startTrimByIndex[entryIndex] ?? 0) + (endTrimByIndex[entryIndex] ?? 0);
            const maxTrimFrac = Math.max(0, segmentFrac - 0.0008);
            if (totalTrimFrac > maxTrimFrac && totalTrimFrac > 0) {
              const scale = maxTrimFrac / totalTrimFrac;
              startTrimByIndex[entryIndex] *= scale;
              endTrimByIndex[entryIndex] *= scale;
            }
            const offsets = pipeOffsets(entry.ids.length);
            const laneOffset = offsets[laneIndex] ?? 0;
            const curve = entry.curveForOffset(laneOffset);
            const startFrac = clampNumber(entry.startFrac + (startTrimByIndex[entryIndex] ?? 0), entry.startFrac, entry.endFrac);
            const endFrac = clampNumber(entry.endFrac - (endTrimByIndex[entryIndex] ?? 0), entry.startFrac, entry.endFrac);
            if (endFrac > startFrac + 0.0005) {
              const startT = cubicLengthFractions(curve, startFrac);
              const endT = cubicLengthFractions(curve, endFrac);
              const subcurve = cubicSubsegment(curve, startT, endT);
              if (subcurve) {
                const prevIndex = prevEntry?.ids.indexOf(phaseId) ?? -1;
                const nextIndex = nextEntry?.ids.indexOf(phaseId) ?? -1;
                const prevOffsets = prevEntry ? pipeOffsets(prevEntry.ids.length) : [];
                const nextOffsets = nextEntry ? pipeOffsets(nextEntry.ids.length) : [];
                const laneOffset = offsets[laneIndex] ?? 0;
                let roundStart = !hasTransitionStart[entryIndex]
                  && (startTrimByIndex[entryIndex] ?? 0) < 0.0001
                  && (prevIndex === -1 || Math.abs((prevOffsets[prevIndex] ?? laneOffset) - laneOffset) > 0.01);
                let roundEnd = !hasTransitionEnd[entryIndex]
                  && (endTrimByIndex[entryIndex] ?? 0) < 0.0001
                  && (nextIndex === -1 || Math.abs((nextOffsets[nextIndex] ?? laneOffset) - laneOffset) > 0.01);
                if (cubicApproxLength(subcurve) < (PHASE_PIPE_HEIGHT_PX * 0.85)) {
                  roundStart = false;
                  roundEnd = false;
                }
                // Arc endpoints connect into linear rows even if the phase doesn't change lanes.
                // Suppress caps at the arc ends when the phase continues so we don't get a
                // “rounded dot” at the turn boundary.
                if (entryIndex === 0 && lastNonZeroSlice) {
                  const incomingActual = actualPipeIds(pipeIdsForSlice(lastNonZeroSlice));
                  if (incomingActual.includes(phaseId)) roundStart = false;
                }
                if (entryIndex === arcEntries.length - 1 && nextRowFirstSlice) {
                  const outgoingActual = actualPipeIds(pipeIdsForSlice(nextRowFirstSlice));
                  if (outgoingActual.includes(phaseId)) roundEnd = false;
                }
                pushSegment(phaseId, meta.fill, cubicRibbonPatchPath(subcurve, PHASE_PIPE_HEIGHT_PX, roundStart, roundEnd), 'arc-segment');
              }
            }
          }
			          for (const edgeMeta of edgeMetas) {
			            const connector = transitionConnectorCurve({
			              start: edgeMeta.leftPoint,
			              end: edgeMeta.rightPoint,
			              startTangent: edgeMeta.leftTangent,
			              endTangent: edgeMeta.rightTangent,
			              suggestedSpanPx: edgeMeta.spanPx,
			              compact: edgeMeta.compact
			            });
				            const capOk = cubicApproxLength(connector) >= (PHASE_PIPE_HEIGHT_PX * 1.2);
		            const roundStart = capOk && edgeMeta.kind === 'start';
		            const roundEnd = capOk && edgeMeta.kind === 'end';
			            pushTransition(
			              phaseId,
			              meta.fill,
			              cubicRibbonPatchPath(connector, PHASE_PIPE_HEIGHT_PX, roundStart, roundEnd),
			              edgeMeta.kind === 'continuation' ? 'arc-transition-continue' : 'arc-transition-edge',
			              edgeMeta.overlay,
			              edgeMeta.kind === 'continuation' ? 'continuation' : 'start'
			            );
		          }
			          for (const metaEntry of metas) {
			            // Arc transitions must match row transitions visually: connect lane CENTERLINES and
			            // expand to a constant-width ribbon via `cubicRibbonPatchPath`.
			            const continuation = metaEntry.kind === 'continuation';
		            const leftTrimFrac = endTrimByIndex[metaEntry.entryIndex] ?? 0;
		            const rightTrimFrac = startTrimByIndex[metaEntry.entryIndex + 1] ?? 0;
		            // Do not extend into the missing side for starts/ends: that visibly shifts phase
		            // boundaries and makes dense 1->3->1 sequences look jumbled.
		            const leftFrac = metaEntry.leftPresent
		              ? clampNumber(metaEntry.leftEntry.endFrac - leftTrimFrac, metaEntry.leftEntry.startFrac, metaEntry.leftEntry.endFrac)
		              : metaEntry.leftEntry.endFrac;
		            const rightFrac = metaEntry.rightPresent
		              ? clampNumber(metaEntry.rightEntry.startFrac + rightTrimFrac, metaEntry.rightEntry.startFrac, metaEntry.rightEntry.endFrac)
		              : metaEntry.rightEntry.startFrac;

	            const leftCurve = metaEntry.leftEntry.curveForOffset(metaEntry.leftCenter);
	            const rightCurve = metaEntry.rightEntry.curveForOffset(metaEntry.rightCenter);
	            const overlapLen = Math.max(1, Math.min(cubicApproxLength(leftCurve), cubicApproxLength(rightCurve)));
	            const overlapFrac = clampNumber(PHASE_TRANSITION_SEAM_OVERLAP_PX / overlapLen, 0, 0.06);
	            const leftOverlapFrac = metaEntry.leftPresent ? overlapFrac : 0;
	            const rightOverlapFrac = metaEntry.rightPresent ? overlapFrac : 0;

            const leftFracAdj = clampNumber(
              leftFrac - leftOverlapFrac,
              metaEntry.leftEntry.startFrac,
              metaEntry.leftEntry.endFrac
            );
            const rightFracAdj = clampNumber(
              rightFrac + rightOverlapFrac,
              metaEntry.rightEntry.startFrac,
              metaEntry.rightEntry.endFrac
            );
            const leftT = cubicLengthFractions(leftCurve, leftFracAdj);
            const rightT = cubicLengthFractions(rightCurve, rightFracAdj);
            const leftPoint = cubicPoint(leftCurve, leftT);
            const rightPoint = cubicPoint(rightCurve, rightT);
            const leftTangent = cubicTangentUnit(leftCurve, leftT);
            const rightTangent = cubicTangentUnit(rightCurve, rightT);
		            const connector = transitionConnectorCurve({
		              start: leftPoint,
		              end: rightPoint,
		              startTangent: leftTangent,
		              endTangent: rightTangent,
		              suggestedSpanPx: metaEntry.spanPx,
		              compact: metaEntry.compact
		            });
			            const capOk = cubicApproxLength(connector) >= (PHASE_PIPE_HEIGHT_PX * 1.2);
		            const roundStart = capOk && metaEntry.kind === 'start';
		            const roundEnd = capOk && metaEntry.kind === 'end';
		            pushTransition(
		              phaseId,
		              meta.fill,
		              cubicRibbonPatchPath(connector, PHASE_PIPE_HEIGHT_PX, roundStart, roundEnd),
		              continuation ? 'arc-transition-continue' : 'arc-transition-edge',
		              metaEntry.overlay,
		              continuation ? 'continuation' : 'start'
		            );
	          }
        }
      }

      const rowStartTrimPx = new Array(slices.length).fill(0) as number[];
      const rowEndTrimPx = new Array(slices.length).fill(0) as number[];
      const hasTransitionStart = new Array(slices.length).fill(false) as boolean[];
      const hasTransitionEnd = new Array(slices.length).fill(false) as boolean[];
	      type RowMeta = {
	        sliceIndex: number;
	        kind: 'continuation' | 'start' | 'end';
	        compact: boolean;
	        overlay: boolean;
	        leftPresent: boolean;
	        rightPresent: boolean;
	        leftCenter: number;
	        rightCenter: number;
	        boundaryX: number;
	        spanPx: number;
	      };
	      const rowMetas: RowMeta[] = [];
		      for (let sliceIndex = 0; sliceIndex < slices.length - 1; sliceIndex += 1) {
		        const leftSlice = slices[sliceIndex]!;
		        const rightSlice = slices[sliceIndex + 1]!;
		        const boundaryX = row.direction === 'ltr' ? leftSlice.right : leftSlice.left;
		        const isTurnHandoff = nextRow != null && Math.abs(boundaryX - rowTerminalX) <= 0.01;
		        const leftActual = actualPipeIds(pipeIdsForSlice(leftSlice));
		        const rightActual = actualPipeIds(pipeIdsForSlice(rightSlice));
		        const order = transitionPhaseOrder(leftActual, rightActual);
		        if (!order.includes(phaseId)) continue;
		        const leftPresent = leftActual.includes(phaseId);
		        const rightPresent = rightActual.includes(phaseId);
		        if (!leftPresent && !rightPresent) continue;
		        const kind = leftPresent && rightPresent
		          ? 'continuation'
		          : (leftPresent ? 'end' : 'start');
            // When transitioning between a single active phase and baseline time (no other phases),
            // avoid drawing connector geometry. A simple rounded cap is clearer and avoids
            // tiny AA “trails” into the baseline ribbon.
            if (isSinglePhaseToDefaultTransition({ kind, leftActual, rightActual, phaseId })) continue;
		        const leftCenter = centerlineForPhaseInLayout(order, leftActual, phaseId);
		        const rightCenter = centerlineForPhaseInLayout(order, rightActual, phaseId);
		        if (leftPresent === rightPresent && Math.abs(leftCenter - rightCenter) <= 0.01) continue;
		        const spanPx = transitionSpanPx(leftSlice, rightSlice);
		        // The boundary tick slice at the row edge has width=0, but we still need to
		        // allocate trim at this junction so the row segment doesn't cap/round into the arc.
		        const localWidthPx = isTurnHandoff
		          ? Math.max(0, Math.abs(leftSlice.right - leftSlice.left))
		          : Math.max(
                0,
                Math.abs(leftSlice.right - leftSlice.left) + Math.abs(rightSlice.right - rightSlice.left)
              );
		        if (localWidthPx < PHASE_TRANSITION_COMPACT_MIN_PX) continue;
		        const compactTransition = localWidthPx < PHASE_TRANSITION_MIN_RENDER_PX;
		        const effectiveSpanPx = transitionTrimSpanPx({
              localLenPx: localWidthPx,
              dyPx: rightCenter - leftCenter,
              compact: compactTransition
            });
		        const leftTrimPx = leftPresent ? effectiveSpanPx : 0;
		        const rightTrimPx = rightPresent ? effectiveSpanPx : 0;
		        if (leftTrimPx > 0) rowEndTrimPx[sliceIndex] = Math.max(rowEndTrimPx[sliceIndex]!, leftTrimPx);
		        if (rightTrimPx > 0) rowStartTrimPx[sliceIndex + 1] = Math.max(rowStartTrimPx[sliceIndex + 1]!, rightTrimPx);
		        if (leftTrimPx > 0) hasTransitionEnd[sliceIndex] = true;
		        if (rightTrimPx > 0) hasTransitionStart[sliceIndex + 1] = true;
		        // The connector itself is drawn in the arc region. Here we only reserve space
		        // and suppress caps to keep continuity clean.
		        if (isTurnHandoff) continue;
		        rowMetas.push({
		          sliceIndex,
		          kind,
		          compact: compactTransition,
		          overlay: kind !== 'end',
		          leftPresent,
		          rightPresent,
		          leftCenter,
		          rightCenter,
		          boundaryX,
		          spanPx: effectiveSpanPx
		        });
		      }

	      // If this row is entered via an arc from the previous row, suppress start caps and reserve
	      // space so the arc connector can blend cleanly into the first slice.
	      if (rowIndex > 0 && slices.length > 0) {
	        const incomingTurnVisualMap = turnYearVisualByRowIndex.value;
	        const incomingTurnVisual = incomingTurnVisualMap?.get?.(rowIndex - 1) ?? null;
	        const incomingExitSlice = incomingTurnVisual
	          ? [...incomingTurnVisual.slices].sort((a, b) => a.startMs - b.startMs).at(-1) ?? null
	          : null;
	        const firstSlice = slices[0] ?? null;
	        if (incomingExitSlice && firstSlice) {
	          const leftActual = actualPipeIds(pipeIdsForSlice(incomingExitSlice));
	          const rightActual = actualPipeIds(pipeIdsForSlice(firstSlice));
	          const order = transitionPhaseOrder(leftActual, rightActual);
	          if (order.includes(phaseId)) {
	            const leftPresent = leftActual.includes(phaseId);
	            const rightPresent = rightActual.includes(phaseId);
	            if (leftPresent || rightPresent) {
	              const leftCenter = centerlineForPhaseInLayout(order, leftActual, phaseId);
	              const rightCenter = centerlineForPhaseInLayout(order, rightActual, phaseId);
	              const needsConnector = leftPresent !== rightPresent || Math.abs(leftCenter - rightCenter) > 0.01;
	              if (needsConnector && rightPresent) {
	                const localWidthPx = Math.abs(firstSlice.right - firstSlice.left);
	                if (localWidthPx >= PHASE_TRANSITION_COMPACT_MIN_PX) {
	                  const compact = localWidthPx < PHASE_TRANSITION_MIN_RENDER_PX;
	                  const span = transitionTrimSpanPx({
                      localLenPx: localWidthPx,
                      dyPx: rightCenter - leftCenter,
                      compact
                    });
	                  rowStartTrimPx[0] = Math.max(rowStartTrimPx[0] ?? 0, span);
	                  hasTransitionStart[0] = true;
	                }
	              }
	            }
	          }
	        }
	      }
      const yBySliceIndex = slices.map((slice) => phaseCenterYForSlice(row, slice, phaseId));
      let runStartX: number | null = null;
      let runEndX = 0;
      let runY = 0;
      let runRoundStart = false;

      const flushRun = (endIndex: number) => {
        if (runStartX == null) return;
        const nextPresent = endIndex < slices.length - 1 ? (yBySliceIndex[endIndex + 1] != null) : false;
        let roundEnd = !nextPresent
          && !hasTransitionEnd[endIndex]
          && (rowEndTrimPx[endIndex] ?? 0) < 0.01;
        let roundStart = runRoundStart;
        if (Math.abs(runEndX - runStartX) < (PHASE_PIPE_HEIGHT_PX * 0.85)) {
          roundStart = false;
          roundEnd = false;
        }
        pushSegment(
          phaseId,
          meta.fill,
          lineRibbonPatchPath(snapHalfPx(runStartX), snapHalfPx(runEndX), runY, PHASE_PIPE_HEIGHT_PX, roundStart, roundEnd),
          'row-segment'
        );
        runStartX = null;
      };

      for (let sliceIndex = 0; sliceIndex < slices.length; sliceIndex += 1) {
        const slice = slices[sliceIndex]!;
        const y = yBySliceIndex[sliceIndex] ?? null;
        if (y == null) {
          flushRun(sliceIndex - 1);
          continue;
        }

        const startX = row.direction === 'ltr' ? slice.left : slice.right;
        const endX = row.direction === 'ltr' ? slice.right : slice.left;
        const lenPx = Math.abs(endX - startX);
        const totalTrimPx = (rowStartTrimPx[sliceIndex] ?? 0) + (rowEndTrimPx[sliceIndex] ?? 0);
        const maxTrimPx = Math.max(0, lenPx - 0.35);
        if (totalTrimPx > maxTrimPx && totalTrimPx > 0) {
          const scale = maxTrimPx / totalTrimPx;
          rowStartTrimPx[sliceIndex] *= scale;
          rowEndTrimPx[sliceIndex] *= scale;
        }

        const rawStartX = row.direction === 'ltr' ? slice.left : slice.right;
        const rawEndX = row.direction === 'ltr' ? slice.right : slice.left;
        const trimmedStartX = rawStartX + (dirSign * (rowStartTrimPx[sliceIndex] ?? 0));
        const trimmedEndX = rawEndX - (dirSign * (rowEndTrimPx[sliceIndex] ?? 0));

        // Half-pixel snapping reduces seams, but for very short spans it can collapse the segment
        // to ~0px (creating visible gaps). Fall back to the non-snapped span in that case.
        let actualStartX = snapHalfPx(trimmedStartX);
        let actualEndX = snapHalfPx(trimmedEndX);
        const rawSpanPx = Math.abs(trimmedEndX - trimmedStartX);
        const snappedSpanPx = Math.abs(actualEndX - actualStartX);
        if (snappedSpanPx < 0.75 && rawSpanPx >= 0.75) {
          actualStartX = trimmedStartX;
          actualEndX = trimmedEndX;
        }

        const prevPresent = sliceIndex > 0 ? (yBySliceIndex[sliceIndex - 1] != null) : false;
        const nextPresent = sliceIndex < slices.length - 1 ? (yBySliceIndex[sliceIndex + 1] != null) : false;
        const nextY = sliceIndex < slices.length - 1 ? (yBySliceIndex[sliceIndex + 1] ?? null) : null;
        const canMerge = nextPresent
          && nextY != null
          && Math.abs(nextY - y) <= 0.01
          && !hasTransitionEnd[sliceIndex]
          && !hasTransitionStart[sliceIndex + 1];

        if (runStartX == null) {
          // Only true phase terminals get rounded caps. Internal joins are handled by
          // continuous runs + explicit connectors (no caps).
          runRoundStart = !prevPresent
            && !hasTransitionStart[sliceIndex]
            && (rowStartTrimPx[sliceIndex] ?? 0) < 0.01;
          runStartX = actualStartX;
          runEndX = actualEndX;
          runY = y;
        } else if (Math.abs(runY - y) > 0.01) {
          // Defensive: unexpected lane jumps without connectors.
          flushRun(sliceIndex - 1);
          runRoundStart = !prevPresent
            && !hasTransitionStart[sliceIndex]
            && (rowStartTrimPx[sliceIndex] ?? 0) < 0.01;
          runStartX = actualStartX;
          runEndX = actualEndX;
          runY = y;
        } else {
          runEndX = actualEndX;
        }

        if (!canMerge) {
          flushRun(sliceIndex);
        }
      }

      // Flush any trailing run.
      flushRun(slices.length - 1);
		      for (const rowMeta of rowMetas) {
		        const leftTrimPx = rowEndTrimPx[rowMeta.sliceIndex] ?? 0;
		        const rightTrimPx = rowStartTrimPx[rowMeta.sliceIndex + 1] ?? 0;
		        const continuation = rowMeta.kind === 'continuation';
		        // Do not extend connector geometry into the "missing" side for phase starts/ends.
		        // Any spill past the true boundary makes phases look longer than they are and
		        // creates jumbled overlaps in dense 1->3->1 clusters.
		        const seam = PHASE_TRANSITION_SEAM_OVERLAP_PX;
		        const leftSpanPx = rowMeta.leftPresent ? (leftTrimPx + seam) : 0;
		        const rightSpanPx = rowMeta.rightPresent ? (rightTrimPx + seam) : 0;
		        const leftX = snapHalfPx(rowMeta.boundaryX - (dirSign * leftSpanPx));
		        const rightX = snapHalfPx(rowMeta.boundaryX + (dirSign * rightSpanPx));
		        const tangent = { x: dirSign, y: 0 };
		        const connector = transitionConnectorCurve({
		          start: { x: leftX, y: row.centerY + PIPE_RENDER_NUDGE_PX + rowMeta.leftCenter },
		          end: { x: rightX, y: row.centerY + PIPE_RENDER_NUDGE_PX + rowMeta.rightCenter },
	          startTangent: tangent,
	          endTangent: tangent,
	          suggestedSpanPx: rowMeta.spanPx,
	          compact: rowMeta.compact
	        });
	        // Allow rounded start/end even in compact transitions when there's enough length
	        // to avoid "dot" artifacts.
	        const capOk = cubicApproxLength(connector) >= (PHASE_PIPE_HEIGHT_PX * 1.2);
	        const roundStart = capOk && rowMeta.kind === 'start';
	        const roundEnd = capOk && rowMeta.kind === 'end';
	        pushTransition(
	          phaseId,
	          meta.fill,
	          cubicRibbonPatchPath(connector, PHASE_PIPE_HEIGHT_PX, roundStart, roundEnd),
	          continuation ? 'row-transition-continue' : 'row-transition-edge',
	          rowMeta.overlay,
	          continuation ? 'continuation' : 'start'
	        );
	      }
    }
  }

  // Render order matters:
  // - underlay transitions (phase starts/ends) must be *below* the main segments so they never
  //   overpaint a continuing band of another phase (most visible in the arc).
  // - overlay transitions (continuations) are drawn last so the continuing band stays visually continuous.
	  return [
	    ...transitionUnderlays,
	    ...segmentFills,
	    ...transitionStartOverlays,
	    ...transitionContinuationOverlays
	  ];
*/
});

const capsuleRibbonVisuals = computed<CapsuleRibbonVisual[]>(() => {
  const visuals = [...yearVisuals.value]
    .filter((visual) => visual.state === 'expanded' && visual.capsuleTop != null && visual.capsuleHeight != null);

  return visuals.map((visual) => {
    const clipId = `capsule-clip-${visual.yearData.id}-${visual.rowIndex}-${visual.direction}`;
    const clipX = visual.xStart;
    const clipY = visual.capsuleTop!;
    const clipWidth = visual.width;
    const clipHeight = visual.capsuleHeight!;
    const clipRadius = CAPSULE_RADIUS_PX;

    const orderedSlices = visual.direction === 'ltr'
      ? [...visual.slices].sort((a, b) => a.left - b.left)
      : [...visual.slices].sort((a, b) => b.right - a.right);

    const rects: CapsuleRibbonRect[] = [];
    orderedSlices.forEach((slice, sliceIndex) => {
      const ids = pipeIdsForSlice(slice);
      const count = Math.max(1, ids.length);
      const bandH = clipHeight / count;
      ids.forEach((id, bandIndex) => {
        rects.push({
          id: `${visual.yearData.id}-cap-rect-${sliceIndex}-${id}`,
          x: slice.left,
          y: clipY + (bandIndex * bandH),
          width: Math.max(0, slice.right - slice.left),
          height: bandH,
          fill: capsuleFillForPipeId(id)
        });
      });
    });

    const transitions: CapsuleRibbonTransition[] = [];

    return {
      id: `${visual.yearData.id}-capsule`,
      clipId,
      clipX,
      clipY,
      clipWidth,
      clipHeight,
      clipRadius,
      rects,
      transitions
    };
  });
});

const currentMonthKey = computed(() => {
  if (!import.meta.client) return '1970-01';
  const now = new Date();
  const tz = props.timeZone ?? undefined;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit'
    }).formatToParts(now);
    const year = parts.find((part) => part.type === 'year')?.value;
    const month = parts.find((part) => part.type === 'month')?.value;
    if (year && month) return `${year}-${month}`;
  } catch {
    return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
});

const yearForCurrentMonth = computed(() => {
  const [yearRaw] = currentMonthKey.value.split('-');
  return Number(yearRaw);
});

const setYearEl = (visual: YearVisual, el: Element | ComponentPublicInstance | null) => {
  if (!import.meta.client) return;
  if (!el || !(el instanceof Element)) return;
  if (yearForCurrentMonth.value === visual.yearData.year) {
    currentYearEl.value = el as HTMLElement;
  }
};

const phaseTooltip = ref<PhaseTooltip | null>(null);
const phasePathElements = new Map<string, SVGPathElement>();
const mediaHover = ref<MediaHoverState | null>(null);
const mediaHoverPinned = ref(false);
const mediaHoverCache = ref<Record<string, { loading: boolean; error: string | null; items: MilestoneEventMediaItem[] }>>({});
const carouselPausedUntil = ref(0);
let mediaHoverTimer: ReturnType<typeof setTimeout> | null = null;
let carouselTimer: ReturnType<typeof setInterval> | null = null;
let carouselResumeTimer: ReturnType<typeof setTimeout> | null = null;

function stopCarousel() {
  if (carouselTimer) clearInterval(carouselTimer);
  carouselTimer = null;
}

function startCarousel() {
  stopCarousel();
  carouselTimer = setInterval(() => {
    const hover = mediaHover.value;
    if (!hover) return;
    if (Date.now() < carouselPausedUntil.value) return;
    const items = mediaHoverCache.value[hover.eventId]?.items ?? [];
    if (items.length <= 1) return;
    mediaHover.value = {
      ...hover,
      activeIndex: (hover.activeIndex + 1) % items.length
    };
  }, 1900);
}

function pauseCarouselTemporarily() {
  carouselPausedUntil.value = Date.now() + 1400;
  if (carouselResumeTimer) clearTimeout(carouselResumeTimer);
  carouselResumeTimer = setTimeout(() => {
    carouselPausedUntil.value = 0;
  }, 1450);
}

function clearMediaHoverSoon() {
  if (!import.meta.client) return;
  if (mediaHoverTimer) clearTimeout(mediaHoverTimer);
  mediaHoverTimer = setTimeout(() => {
    if (!mediaHoverPinned.value) {
      mediaHover.value = null;
    }
  }, 110);
}

async function ensureEventMedia(eventId: string) {
  const existing = mediaHoverCache.value[eventId];
  if (existing && (existing.loading || existing.items.length > 0 || existing.error)) return;

  mediaHoverCache.value = {
    ...mediaHoverCache.value,
    [eventId]: { loading: true, error: null, items: [] }
  };

  try {
    const res = await $fetch<{ items: MilestoneEventMediaItem[] }>(`/api/milestones/events/${eventId}/media`);
    mediaHoverCache.value = {
      ...mediaHoverCache.value,
      [eventId]: { loading: false, error: null, items: res.items ?? [] }
    };
  } catch (err: any) {
    mediaHoverCache.value = {
      ...mediaHoverCache.value,
      [eventId]: {
        loading: false,
        error: err?.statusMessage ?? err?.message ?? 'Failed to load photos',
        items: []
      }
    };
  }
}

function showMediaHover(evt: MouseEvent, eventId: string) {
  if (!import.meta.client) return;
  if (mediaHoverTimer) clearTimeout(mediaHoverTimer);
  const target = evt.currentTarget as HTMLElement | null;
  const container = innerEl.value;
  if (!target || !container) return;
  const targetRect = target.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  mediaHover.value = {
    eventId,
    x: clampNumber(
      targetRect.left - containerRect.left + (targetRect.width / 2),
      HOVERCARD_WIDTH_PX / 2,
      frameWidthPx.value - (HOVERCARD_WIDTH_PX / 2)
    ),
    y: targetRect.bottom - containerRect.top + 12,
    activeIndex: 0
  };
  carouselPausedUntil.value = 0;
  void ensureEventMedia(eventId);
}

function mediaPreviewUrl(item: MilestoneEventMediaItem) {
  return withCacheVersion(item.originalUrl, item.createdAt);
}

function setPhasePathElement(phaseId: string, el: Element | ComponentPublicInstance | null) {
  if (el instanceof SVGPathElement) {
    phasePathElements.set(phaseId, el);
    return;
  }
  phasePathElements.delete(phaseId);
}

function tooltipSideForLane(count: number, index: number) {
  if (count <= 1) return 'bottom' as const;
  if (count === 2) return index === 0 ? ('top' as const) : ('bottom' as const);
  return index === 0 ? ('top' as const) : ('bottom' as const);
}

const phaseTooltipSideById = computed(() => {
  const stats = new Map<string, Map<string, number>>();
  rowSlices.value.forEach(({ slices }) => {
    slices.forEach((slice) => {
      const ids = pipeIdsForSlice(slice);
      const weight = Math.max(1, Math.abs(slice.right - slice.left));
      ids.forEach((id, index) => {
        if (id === DEFAULT_PIPE_ID) return;
        const key = `${ids.length}:${index}`;
        const phaseStats = stats.get(id) ?? new Map<string, number>();
        phaseStats.set(key, (phaseStats.get(key) ?? 0) + weight);
        stats.set(id, phaseStats);
      });
    });
  });

  const out = new Map<string, 'top' | 'bottom'>();
  stats.forEach((phaseStats, phaseId) => {
    let bestKey = '1:0';
    let bestWeight = -1;
    phaseStats.forEach((weight, key) => {
      if (weight > bestWeight) {
        bestWeight = weight;
        bestKey = key;
      }
    });
    const [countRaw, indexRaw] = bestKey.split(':');
    const count = Number.parseInt(countRaw ?? '1', 10) || 1;
    const index = Number.parseInt(indexRaw ?? '0', 10) || 0;
    out.set(phaseId, tooltipSideForLane(count, index));
  });
  return out;
});

function resolvePhaseTooltipPosition(phaseId: string, pathEl: SVGPathElement | null) {
  if (!pathEl) return null;
  try {
    const total = pathEl.getTotalLength();
    if (!Number.isFinite(total) || total <= 0) return null;
    const midpoint = pathEl.getPointAtLength(total / 2);
    const side = phaseTooltipSideById.value.get(phaseId) ?? 'bottom';
    const yOffset = side === 'top' ? -18 : 18;
    return {
      x: clampNumber(midpoint.x, 88, Math.max(88, frameWidthPx.value - 88)),
      y: clampNumber(midpoint.y + yOffset, 16, Math.max(16, canvasHeightPx.value - 16))
    };
  } catch {
    return null;
  }
}

function showPhaseTooltip(phaseId: string, phaseTitle: string, pathEl?: SVGPathElement | null) {
  const resolvedPath = pathEl ?? phasePathElements.get(phaseId) ?? null;
  const pos = resolvePhaseTooltipPosition(phaseId, resolvedPath);
  if (!pos) return;
  phaseTooltip.value = {
    phaseId,
    title: phaseTitle,
    x: pos.x,
    y: pos.y
  };
  if (props.hoveredPhaseId !== phaseId) emit('hover-phase', phaseId);
}

function clearPhaseTooltip() {
  phaseTooltip.value = null;
  if (props.hoveredPhaseId) emit('hover-phase', null);
}

const activeMediaItems = computed(() => {
  const eventId = mediaHover.value?.eventId;
  if (!eventId) return [];
  return mediaHoverCache.value[eventId]?.items ?? [];
});
const activeMediaItem = computed(() => {
  if (!mediaHover.value) return null;
  const items = activeMediaItems.value;
  if (!items.length) return null;
  const index = clampNumber(mediaHover.value.activeIndex, 0, items.length - 1);
  return items[index] ?? null;
});

watch(
  () => mediaHover.value?.eventId,
  () => {
    if (mediaHover.value) {
      startCarousel();
      return;
    }
    stopCarousel();
  }
);

watch(
  () => activeMediaItems.value.length,
  (length) => {
    if (!mediaHover.value) return;
    if (length === 0) return;
    if (mediaHover.value.activeIndex >= length) {
      mediaHover.value = {
        ...mediaHover.value,
        activeIndex: 0
      };
    }
  }
);

watch(
  () => yearForCurrentMonth.value,
  async () => {
    if (!import.meta.client || didAutoScrollToCurrentRow.value) return;
    const el = currentYearEl.value;
    if (!el) return;

    await nextTick();
    requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      const headerRaw = getComputedStyle(document.documentElement).getPropertyValue('--app-header-h').trim();
      const headerPx = Number.parseFloat(headerRaw) || 0;
      const target = window.scrollY + rect.top - (window.innerHeight / 2) + (rect.height / 2) - (headerPx / 2);
      window.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
      didAutoScrollToCurrentRow.value = true;
    });
  },
  { immediate: true }
);

function tooltipText(visual: YearVisual) {
  return `Year ${visual.yearData.year} • Age ${visual.age}`;
}

function sliceAtX(visual: YearVisual, x: number) {
  // Slices cover the full year span (including internal phase boundaries). Use a small epsilon
  // to avoid gaps due to rounding.
  const eps = 0.75;
  return visual.slices.find((slice) => (x + eps) >= slice.left && (x - eps) <= slice.right) ?? null;
}

function handleCapsuleRibbonMove(evt: MouseEvent, visual: YearVisual) {
  const container = innerEl.value;
  if (!container || visual.capsuleTop == null || visual.capsuleHeight == null) return;
  const rect = container.getBoundingClientRect();
  const x = evt.clientX - rect.left;
  const y = evt.clientY - rect.top;

  const slice = sliceAtX(visual, x);
  const ids = slice ? pipeIdsForSlice(slice) : [DEFAULT_PIPE_ID];
  const count = Math.max(1, ids.length);
  const bandH = visual.capsuleHeight / count;
  const offsetY = y - visual.capsuleTop;
  const idx = clampNumber(Math.floor(offsetY / bandH), 0, count - 1);
  const pipeId = ids[idx] ?? DEFAULT_PIPE_ID;
  if (pipeId === DEFAULT_PIPE_ID) {
    clearPhaseTooltip();
    return;
  }

  const title = phaseById.value.get(pipeId)?.title ?? 'Phase';
  if (phaseTooltip.value?.phaseId === pipeId) return;
  showPhaseTooltip(pipeId, title);
}

function isHoveredMonth(key: string) {
  return props.hoveredMonthKey === key;
}

function handleMonthCreate(year: number, month: number) {
  emit('select-month', {
    monthKey: monthKey(year, month),
    year,
    month,
    defaultEventDate: monthStartDateKey(year, month)
  });
}

onMounted(() => {
  if (!import.meta.client) return;
  const el = viewportEl.value;
  if (!el || typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(() => {
    canvasWidthPx.value = Math.ceil(el.getBoundingClientRect().width);
  });
  observer.observe(el);
  canvasWidthPx.value = Math.ceil(el.getBoundingClientRect().width);
  onBeforeUnmount(() => observer.disconnect());
});

onBeforeUnmount(() => {
  if (mediaHoverTimer) clearTimeout(mediaHoverTimer);
  if (carouselResumeTimer) clearTimeout(carouselResumeTimer);
  stopCarousel();
});
</script>

<template>
  <div ref="viewportEl" class="relative w-full overflow-hidden">
    <div ref="innerEl" class="relative mx-auto" :style="{ width: `${frameWidthPx}px`, height: `${canvasHeightPx}px` }">
      <svg class="absolute inset-0" :width="frameWidthPx" :height="canvasHeightPx">
        <defs>
          <clipPath v-for="capsule in capsuleRibbonVisuals" :id="capsule.clipId" :key="capsule.clipId">
            <rect
              :x="capsule.clipX"
              :y="capsule.clipY"
              :width="capsule.clipWidth"
              :height="capsule.clipHeight"
              :rx="capsule.clipRadius"
              :ry="capsule.clipRadius"
            />
          </clipPath>
          <!-- Mask colored overlays to the union silhouette of the lane rails (prevents bleed/spikes). -->
          <mask id="milestones-track-mask" maskUnits="userSpaceOnUse">
            <rect x="0" y="0" :width="frameWidthPx" :height="canvasHeightPx" fill="black" />
            <path
              v-for="lane in laneRailPaths"
              :key="`mask-rail-${lane.laneIndex}`"
              :d="lane.d"
              stroke="white"
              :stroke-width="PHASE_PIPE_HEIGHT_PX + PHASE_COLOR_MASK_OVERDRAW_PX"
              fill="none"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </mask>
        </defs>
        <!-- Pass A: continuous neutral lane rails -->
        <path
          v-for="(railPath, railIndex) in visibleNeutralRailPaths"
          :key="`rail-${railIndex}`"
          :d="railPath"
          fill="none"
          :stroke="DEFAULT_PIPE_STROKE"
          :stroke-width="PHASE_PIPE_HEIGHT_PX"
          stroke-linecap="round"
          stroke-linejoin="round"
          pointer-events="none"
        />

        <!-- Pass B/C: colored phase overlays rendered as sampled constant-width ribbons -->
        <g pointer-events="none" mask="url(#milestones-track-mask)">
          <path
            v-for="path in sampledVisiblePhasePaths"
            :key="path.id"
            :data-path-id="path.id"
            :d="path.d"
            :fill="path.fill"
          />
        </g>

        <!-- Interaction hit targets -->
        <g v-for="path in phaseHitStrokePaths" :key="path.phaseId">
          <path
            v-if="path.interactive"
            :ref="(el) => setPhasePathElement(path.phaseId, el)"
            :d="path.d"
            fill="none"
            stroke="transparent"
            :stroke-width="path.strokeWidth + 14"
            :stroke-linecap="PHASE_OVERLAY_LINECAP"
            stroke-linejoin="round"
            class="cursor-pointer"
            @mouseenter="showPhaseTooltip(path.phaseId, path.phaseTitle, $event.currentTarget as SVGPathElement)"
            @mouseleave="clearPhaseTooltip"
          />
        </g>

        <!-- Legacy filled ribbon renderer (kept in code for now, but not rendered) -->

	        <g
	          v-for="capsule in capsuleRibbonVisuals"
	          :key="capsule.id"
          :clip-path="`url(#${capsule.clipId})`"
          class="pointer-events-none"
        >
          <rect
            v-for="rect in capsule.rects"
            :key="rect.id"
            :x="rect.x"
            :y="rect.y"
            :width="rect.width"
            :height="rect.height"
            :fill="rect.fill"
          />
          <path
            v-for="t in capsule.transitions"
            :key="t.id"
            :d="t.d"
            :fill="t.fill"
          />
        </g>
      </svg>

      <div
        v-for="visual in yearVisuals"
        :key="visual.yearData.id"
        :ref="(el) => setYearEl(visual, el)"
        class="absolute"
        :class="visual.state === 'empty' ? 'pointer-events-none' : ''"
        :style="{ left: `${visual.xStart}px`, top: `${visual.top}px`, width: `${visual.width}px`, height: `${ROW_HEIGHT_PX}px` }"
      >
        <UTooltip v-if="visual.state === 'empty'" :text="tooltipText(visual)" :content="{ side: 'top', sideOffset: 8 }">
          <button
            type="button"
            class="group pointer-events-auto absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
            :style="{
              left: `${(visual.emptyTickX ?? (visual.xStart + (visual.width / 2))) - visual.xStart}px`,
              width: `${Math.max(18, YEAR_TICK_WIDTH_PX + 18)}px`,
              height: `${tickHeightPxForVisual(visual) + 14}px`
            }"
            :aria-label="tooltipText(visual)"
            @click="emit('create-event', monthStartDateKey(visual.yearData.year, visual.yearData.startMonth))"
          >
            <span
              class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-80 transition-opacity group-hover:opacity-100"
              :style="{
                width: `${YEAR_TICK_WIDTH_PX}px`,
                height: `${tickHeightPxForVisual(visual)}px`,
                background: YEAR_MARKER_DEFAULT
              }"
            />
          </button>
        </UTooltip>

        <div v-else class="absolute inset-0">
          <UTooltip :text="tooltipText(visual)" :content="{ side: 'top', sideOffset: 8 }">
            <button
              type="button"
              class="group pointer-events-auto absolute top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-full"
              :style="{
                left: `${(visual.emptyTickX ?? (visual.xStart + (visual.width / 2))) - visual.xStart}px`,
                width: `${Math.max(18, YEAR_TICK_WIDTH_PX + 18)}px`,
                height: `${tickHeightPxForVisual(visual) + 14}px`
              }"
              :aria-label="tooltipText(visual)"
              @click="emit('create-event', monthStartDateKey(visual.yearData.year, visual.yearData.startMonth))"
            >
              <span
                class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-80 transition-opacity group-hover:opacity-100"
                :style="{
                  width: `${YEAR_TICK_WIDTH_PX}px`,
                  height: `${tickHeightPxForVisual(visual)}px`,
                  background: YEAR_MARKER_DEFAULT
                }"
              />
            </button>
          </UTooltip>

          <div
            class="absolute inset-x-0 z-10"
            :style="{ top: `${visual.capsuleTop! - visual.top}px`, height: `${visual.capsuleHeight}px` }"
            :data-testid="`milestones-capsule-hover-${visual.yearData.year}`"
            @mousemove="handleCapsuleRibbonMove($event, visual)"
            @mouseleave="clearPhaseTooltip"
          />

          <div
            class="pointer-events-none absolute left-1/2 -translate-x-1/2 text-[10px] font-semibold tracking-[0.18em] text-muted"
            :style="{ top: `${visual.capsuleTop! - visual.top - 20}px` }"
          >
            {{ visual.yearData.year }}
          </div>

          <button
            v-if="visual.visibleMonths.length === 0"
            type="button"
            class="absolute inset-0 rounded-[22px]"
            :aria-label="`Add event in ${visual.yearData.year}`"
            @click="emit('create-event', monthStartDateKey(visual.yearData.year, visual.yearData.startMonth))"
          />

          <template v-for="month in visual.visibleMonths" :key="month.id">
            <button
              type="button"
              class="absolute z-20 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tracking-[0.04em] text-muted hover:text-default"
              :style="{
                left: `${month.left - visual.xStart + 8}px`,
                top: `${visual.capsuleTop! - visual.top + 8}px`
              }"
              :aria-label="`${tooltipText(visual)} • ${formatMonthLong(visual.yearData.year, month.month)}`"
              @mouseenter="clearPhaseTooltip(); emit('hover-month', month.key)"
              @mouseleave="emit('hover-month', null)"
              @click="handleMonthCreate(visual.yearData.year, month.month)"
            >
              {{ month.label }}
            </button>

            <button
              v-for="pill in month.pills"
              :key="pill.id"
              type="button"
              class="absolute rounded-[14px] border px-2.5 py-1 text-[12px] font-medium shadow-sm backdrop-blur-sm"
              :class="isHoveredMonth(month.key) ? 'ring-1 ring-primary/30' : ''"
              :style="{
                left: `${pill.left - visual.xStart}px`,
                top: `${visual.capsuleTop! - visual.top + 26}px`,
                width: `${pill.width}px`,
                borderColor: EVENT_PILL_BORDER,
                background: EVENT_PILL_BG,
                color: EVENT_PILL_TEXT
              }"
              @mouseenter="clearPhaseTooltip(); showMediaHover($event, pill.event.id); emit('hover-month', month.key)"
              @mouseleave="clearMediaHoverSoon(); emit('hover-month', null)"
              @click.stop="emit('edit-event', pill.event.id)"
            >
              <span class="block truncate">{{ pill.label }}</span>
            </button>
          </template>
        </div>
      </div>

      <div
        v-for="visual in turnYearVisuals"
        :key="`turn-${visual.yearData.id}`"
        class="absolute z-10"
        :class="visual.state === 'empty' ? 'pointer-events-none' : ''"
        :style="{ left: `${visual.xStart}px`, top: `${visual.top}px`, width: `${visual.width}px`, height: `${ROW_HEIGHT_PX}px` }"
      >
        <UTooltip v-if="visual.state === 'empty'" :text="tooltipText(visual)" :content="{ side: 'top', sideOffset: 8 }">
          <button
            type="button"
            class="group pointer-events-auto absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
            :style="{
              left: `${(visual.emptyTickX ?? (visual.xStart + (visual.width / 2))) - visual.xStart}px`,
              // The arc midpoint has a vertical tangent, so the year mark should be horizontal
              // (perpendicular to the curve) while keeping the same visual length as other ticks.
              width: `${tickHeightPxForVisual(visual) + 14}px`,
              height: `${Math.max(18, YEAR_TICK_WIDTH_PX + 18)}px`
            }"
            :aria-label="tooltipText(visual)"
            @click="emit('create-event', monthStartDateKey(visual.yearData.year, visual.yearData.startMonth))"
          >
            <span
              class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-80 transition-opacity group-hover:opacity-100"
              :style="{
                width: `${tickHeightPxForVisual(visual)}px`,
                height: `${YEAR_TICK_WIDTH_PX}px`,
                background: YEAR_MARKER_DEFAULT
              }"
            />
          </button>
        </UTooltip>

        <div v-else class="absolute inset-0">
          <div
            class="absolute inset-x-0 z-10"
            :style="{ top: `${visual.capsuleTop! - visual.top}px`, height: `${visual.capsuleHeight}px` }"
            :data-testid="`milestones-capsule-hover-${visual.yearData.year}`"
            @mousemove="handleCapsuleRibbonMove($event, visual)"
            @mouseleave="clearPhaseTooltip"
          />

          <div
            class="pointer-events-none absolute left-1/2 -translate-x-1/2 text-[10px] font-semibold tracking-[0.18em] text-muted"
            :style="{ top: `${visual.capsuleTop! - visual.top - 20}px` }"
          >
            {{ visual.yearData.year }}
          </div>

          <button
            v-if="visual.visibleMonths.length === 0"
            type="button"
            class="absolute inset-0 rounded-[22px]"
            :aria-label="`Add event in ${visual.yearData.year}`"
            @click="emit('create-event', monthStartDateKey(visual.yearData.year, visual.yearData.startMonth))"
          />

          <template v-for="month in visual.visibleMonths" :key="month.id">
            <button
              type="button"
              class="absolute z-20 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tracking-[0.04em] text-muted hover:text-default"
              :style="{
                left: `${month.left - visual.xStart + 8}px`,
                top: `${visual.capsuleTop! - visual.top + 8}px`
              }"
              :aria-label="`${tooltipText(visual)} • ${formatMonthLong(visual.yearData.year, month.month)}`"
              @mouseenter="clearPhaseTooltip(); emit('hover-month', month.key)"
              @mouseleave="emit('hover-month', null)"
              @click="handleMonthCreate(visual.yearData.year, month.month)"
            >
              {{ month.label }}
            </button>

            <button
              v-for="pill in month.pills"
              :key="pill.id"
              type="button"
              class="absolute rounded-[14px] border px-2.5 py-1 text-[12px] font-medium shadow-sm backdrop-blur-sm"
              :class="isHoveredMonth(month.key) ? 'ring-1 ring-primary/30' : ''"
              :style="{
                left: `${pill.left - visual.xStart}px`,
                top: `${visual.capsuleTop! - visual.top + 26}px`,
                width: `${pill.width}px`,
                borderColor: EVENT_PILL_BORDER,
                background: EVENT_PILL_BG,
                color: EVENT_PILL_TEXT
              }"
              @mouseenter="clearPhaseTooltip(); showMediaHover($event, pill.event.id); emit('hover-month', month.key)"
              @mouseleave="clearMediaHoverSoon(); emit('hover-month', null)"
              @click.stop="emit('edit-event', pill.event.id)"
            >
              <span class="block truncate">{{ pill.label }}</span>
            </button>
          </template>
        </div>
      </div>

      <div
        v-if="phaseTooltip"
        data-testid="milestones-phase-tooltip"
        class="pointer-events-none absolute z-40 -translate-x-1/2 rounded-full border border-default/70 bg-default/96 px-2.5 py-1 text-[11px] font-medium text-default shadow-lg backdrop-blur-sm"
        :style="{ left: `${phaseTooltip.x}px`, top: `${phaseTooltip.y}px` }"
      >
        {{ phaseTooltip.title }}
      </div>

      <div
        v-if="mediaHover"
        class="absolute z-50"
        :style="{ left: `${mediaHover.x}px`, top: `${mediaHover.y}px`, width: `${HOVERCARD_WIDTH_PX}px` }"
        @mouseenter="mediaHoverPinned = true"
        @mouseleave="mediaHoverPinned = false; clearMediaHoverSoon()"
        @mousemove="pauseCarouselTemporarily()"
      >
        <div class="-translate-x-1/2 overflow-hidden rounded-[22px] border border-default/70 bg-default/96 shadow-xl backdrop-blur-md">
          <div v-if="mediaHoverCache[mediaHover.eventId]?.loading" class="p-4 text-sm text-muted">Loading photos...</div>
          <div v-else-if="mediaHoverCache[mediaHover.eventId]?.error" class="p-4 text-sm text-error">
            {{ mediaHoverCache[mediaHover.eventId]?.error }}
          </div>
          <div v-else-if="activeMediaItems.length === 0" class="p-4 text-sm text-muted">
            No photos attached.
          </div>
          <template v-else>
            <a
              v-if="activeMediaItem"
              :href="withCacheVersion(activeMediaItem.originalUrl, activeMediaItem.createdAt)"
              target="_blank"
              rel="noreferrer"
              class="block"
            >
              <img
                :src="mediaPreviewUrl(activeMediaItem)"
                alt=""
                class="h-44 w-full object-cover"
                decoding="async"
              >
            </a>

            <div class="flex items-center justify-between px-3 py-2">
              <div class="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
                {{ mediaHover.activeIndex + 1 }} / {{ activeMediaItems.length }}
              </div>
              <div class="flex items-center gap-1.5">
                <button
                  v-for="(item, index) in activeMediaItems"
                  :key="item.id"
                  type="button"
                  class="h-2 w-2 rounded-full transition-colors"
                  :class="index === mediaHover.activeIndex ? 'bg-primary' : 'bg-primary/25'"
                  @mouseenter="pauseCarouselTemporarily()"
                  @click="mediaHover = { ...mediaHover, activeIndex: index }"
                />
              </div>
            </div>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
