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
  d: string;
  stroke: string;
  strokeWidth: number;
  interactive: boolean;
  tooltipX: number;
  tooltipY: number;
};
type PhaseFillPath = {
  id: string;
  phaseId: string;
  d: string;
  fill: string;
  overlay: boolean;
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
const YEAR_TICK_WIDTH_PX = 3;
const YEAR_TICK_EXTRA_PX = 10;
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
const PHASE_PIPE_HEIGHT_PX = 7;
const PHASE_PIPE_GAP_PX = 0;
const PHASE_PIPE_TRANSITION_PX = 12;
const PHASE_TRANSITION_MIN_RENDER_PX = 18;
const PHASE_TRANSITION_COMPACT_MIN_PX = 7;
const PHASE_TRANSITION_SEAM_CAP_PX = 3.4;
const HOVERCARD_WIDTH_PX = 224;
const EVENT_PILL_BORDER = 'rgba(71, 85, 105, 0.28)';
const EVENT_PILL_BG = 'rgba(255, 255, 255, 0.94)';
const EVENT_PILL_TEXT = '#102032';
const YEAR_MARKER_DEFAULT = 'rgba(63, 68, 79, 0.84)';
const TRACK_EDGE_SAFE_INSET_PX = GUTTER_PX + Math.ceil(PHASE_PIPE_HEIGHT_PX / 2);
const DEFAULT_PIPE_ID = '__default_pipe__';
const DEFAULT_PIPE_STROKE = 'color-mix(in srgb, var(--ui-bg) 95%, var(--ui-text) 5%)';
const DEFAULT_CAPSULE_TRACK = 'color-mix(in srgb, var(--ui-bg) 92%, var(--ui-text) 8%)';
const CAPSULE_BAND_TRANSITION_PX = 6;
const TURN_SAFE_RADIUS_PX = TURN_RADIUS_PX + PHASE_PIPE_HEIGHT_PX;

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

function pipeOffsets(count: number) {
  if (count <= 1) return [0];
  const step = PHASE_PIPE_HEIGHT_PX + PHASE_PIPE_GAP_PX;
  if (count === 2) return [-step / 2, step / 2];
  return [-step, 0, step];
}

function clampPhaseIds(ids: string[]) {
  return ids.slice(0, MAX_PHASE_PIPES);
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

function stablePhaseIdOrder(prev: string[], active: MilestonePhase[]) {
  const activeIds = clampPhaseIds(active.map((phase) => phase.id));
  if (activeIds.length <= 1) return activeIds;

  const kept = prev.filter((id) => activeIds.includes(id));
  const nextSet = new Set(kept);
  const added = active
    .filter((phase) => activeIds.includes(phase.id) && !nextSet.has(phase.id))
    .sort(phaseSort)
    .map((phase) => phase.id);

  return clampPhaseIds([...kept, ...added]);
}

function addDaysUTC(date: Date, days: number) {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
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

function buildFlowSlicesForYear(args: {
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
  const xAtFrac = (frac: number) => {
    const clamped = clampNumber(frac, 0, 1);
    return direction === 'ltr'
      ? (xStart + (width * clamped))
      : (xEnd - (width * clamped));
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

  const slices: FlowSlice[] = [];
  for (let i = 0; i < orderedBoundaries.length - 1; i += 1) {
    const startMs = orderedBoundaries[i]!;
    const endMs = orderedBoundaries[i + 1]!;
    if (endMs <= startMs) continue;
    const mid = new Date(Math.floor((startMs + endMs) / 2));
    const activePhases = activePhasesAt(mid);
    const startFrac = (startMs - segment.start.getTime()) / segmentDuration;
    const endFrac = (endMs - segment.start.getTime()) / segmentDuration;
    const x0 = xAtFrac(startFrac);
    const x1 = xAtFrac(endFrac);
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
  const leadingTickX = Math.round(xAtFrac(0));

  return { slices, tickPipeCount, activePhases, leadingTickX, segment };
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
      return {
        yearData,
        state,
        events,
        boundaries,
        eventGroups,
        activePhases,
        capsulePhase,
        unitSpan: 1,
        nominalWidth: baseYearWidthPx.value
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
    // This prevents end-of-row "default track but no ticks" gaps.
    let boundaryTickDraft: YearDraft | null = null;
    let turnYearDraft: YearDraft | null = null;

    // Require: boundary + turn + at least one year for the next row.
    if (index + 2 < drafts.length) {
      const boundaryCandidate = drafts[index]!;
      const turnCandidate = drafts[index + 1]!;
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
    let cursor = direction === 'ltr' ? flowStartX.value : flowEndX.value;

    for (const [itemIndex, draft] of bucket.items.entries()) {
      const width = draft.nominalWidth;
      const xStart = direction === 'ltr' ? cursor : cursor - width;
      const xEnd = direction === 'ltr' ? cursor + width : cursor;
      cursor = direction === 'ltr' ? xEnd : xStart;
      const age = draft.yearData.year - birthYear.value;

      const built = buildFlowSlicesForYear({
        yearData: draft.yearData,
        rowIndex,
        direction,
        centerY,
        xStart,
        xEnd,
        width
      });
      const { slices, tickPipeCount, activePhases, leadingTickX, segment } = built;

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
      const boundaryX = direction === 'ltr' ? flowEndX.value : flowStartX.value;
      const boundaryDraft = bucket.boundaryTickDraft;
      const age = boundaryDraft.yearData.year - birthYear.value;
      const built = buildFlowSlicesForYear({
        yearData: boundaryDraft.yearData,
        rowIndex,
        direction,
        centerY,
        xStart: boundaryX,
        xEnd: boundaryX,
        width: 0
      });
      const { slices, tickPipeCount, activePhases, leadingTickX, segment } = built;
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
    const unclampedXStart = Math.round(centerX - (width / 2));
    const xStart = Math.round(clampNumber(unclampedXStart, 0, frameWidthPx.value - width));
    const xEnd = xStart + width;
    const top = Math.round(centerY - (ROW_HEIGHT_PX / 2));

    const age = draft.yearData.year - birthYear.value;
    const built = buildFlowSlicesForYear({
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
        emptyTickX: Math.round(centerX),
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
    if (row.rowIndex > 0 && prev.length > 1) {
      // Twist: across serpentine turns, the stripe stack reverses so top becomes bottom.
      prev = [...prev].reverse();
    }
    slices.forEach((slice) => {
      const order = slice.activePhases.length > 0
        ? stablePhaseIdOrder(prev, slice.activePhases)
        : [DEFAULT_PIPE_ID];
      out.set(slice.id, order);
      prev = order;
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
  return row.centerY + (offsets[index] ?? 0);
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
  const local = Math.min(Math.abs(current.right - current.left), Math.abs(next.right - next.left));
  return Math.max(0.9, Math.min(base * 0.52, local * 0.11));
}

function clampBoundarySpanPx(spanPx: number, availablePx: number, reservePx = 0.35) {
  if (availablePx <= 0) return 0;
  return Math.max(0, Math.min(spanPx, Math.max(0, availablePx - reservePx)));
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
  const sampleCount = Math.max(6, Math.ceil(cubicApproxLength(curve) / 4));
  const upper: BezierPoint[] = [];
  const lower: BezierPoint[] = [];
  const startTangent = cubicTangentUnit(curve, 0);
  const endTangent = cubicTangentUnit(curve, 1);
  const sampleCap = (center: BezierPoint, normal: BezierPoint, tangent: BezierPoint, startToEnd: boolean) => {
    const points: BezierPoint[] = [];
    const steps = 5;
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
    const point = cubicPoint(curve, t);
    const tangent = cubicTangentUnit(curve, t);
    const normalX = -tangent.y;
    const normalY = tangent.x;
    upper.push({ x: point.x + (normalX * half), y: point.y + (normalY * half) });
    lower.push({ x: point.x - (normalX * half), y: point.y - (normalY * half) });
  }
  if (upper.length < 2 || lower.length < 2) return '';
  const head = upper[0]!;
  const upperPath = upper.slice(1).map((point) => `L ${point.x} ${point.y}`).join(' ');
  const endCap = roundEnd
    ? sampleCap(curve.p3, { x: -endTangent.y, y: endTangent.x }, endTangent, true)
        .map((point) => `L ${point.x} ${point.y}`)
        .join(' ')
    : '';
  const lowerPath = [...lower].reverse().map((point) => `L ${point.x} ${point.y}`).join(' ');
  const startCap = roundStart
    ? sampleCap(curve.p0, { x: startTangent.y, y: -startTangent.x }, startTangent, false)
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

function bandIntervalAtCenter(center: number, thickness = PHASE_PIPE_HEIGHT_PX): BandInterval {
  const half = thickness / 2;
  return {
    top: center - half,
    bottom: center + half,
    thickness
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

function bandIntervalsForActiveIds(activeIds: string[], thickness = PHASE_PIPE_HEIGHT_PX) {
  const offsets = pipeOffsets(activeIds.length);
  const intervals = new Map<string, BandInterval>();
  activeIds.forEach((phaseId, index) => {
    intervals.set(phaseId, bandIntervalAtCenter(offsets[index] ?? 0, thickness));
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

function ribbonPatchBetweenCurves(top: CubicBezier, bottom: CubicBezier) {
  return [
    `M ${top.p0.x} ${top.p0.y}`,
    `C ${top.p1.x} ${top.p1.y}, ${top.p2.x} ${top.p2.y}, ${top.p3.x} ${top.p3.y}`,
    `L ${bottom.p3.x} ${bottom.p3.y}`,
    `C ${bottom.p2.x} ${bottom.p2.y}, ${bottom.p1.x} ${bottom.p1.y}, ${bottom.p0.x} ${bottom.p0.y}`,
    'Z'
  ].join(' ');
}

function ribbonPatchBetweenCurveChains(topCurves: CubicBezier[], bottomCurves: CubicBezier[]) {
  if (topCurves.length === 0 || bottomCurves.length === 0) return '';
  const topParts = topCurves.map((curve, index) => {
    const prefix = index === 0 ? `M ${curve.p0.x} ${curve.p0.y}` : '';
    return `${prefix} C ${curve.p1.x} ${curve.p1.y}, ${curve.p2.x} ${curve.p2.y}, ${curve.p3.x} ${curve.p3.y}`.trim();
  });
  const bottomParts = [...bottomCurves].reverse().map((curve, reverseIndex) => {
    const prefix = reverseIndex === 0 ? `L ${curve.p3.x} ${curve.p3.y}` : '';
    return `${prefix} C ${curve.p2.x} ${curve.p2.y}, ${curve.p1.x} ${curve.p1.y}, ${curve.p0.x} ${curve.p0.y}`.trim();
  });
  return [...topParts, ...bottomParts, 'Z'].join(' ');
}

function seamBandAssignments(order: string[], leftActual: string[], rightActual: string[], capThickness = PHASE_TRANSITION_SEAM_CAP_PX) {
  const leftCenters = new Map<string, number>();
  const rightCenters = new Map<string, number>();
  pipeOffsets(leftActual.length).forEach((offset, index) => {
    const phaseId = leftActual[index];
    if (phaseId) leftCenters.set(phaseId, offset);
  });
  pipeOffsets(rightActual.length).forEach((offset, index) => {
    const phaseId = rightActual[index];
    if (phaseId) rightCenters.set(phaseId, offset);
  });

  const seamOffsets = pipeOffsets(Math.max(1, Math.max(leftActual.length, rightActual.length)));
  const available = seamOffsets.map((_, index) => index);
  const assignments = new Map<string, number>();
  const infoById = new Map(order.map((phaseId) => {
    const leftCenter = leftCenters.get(phaseId);
    const rightCenter = rightCenters.get(phaseId);
    const shared = leftCenter != null && rightCenter != null;
    const anchor = shared
      ? ((leftCenter + rightCenter) / 2)
      : (leftCenter ?? rightCenter ?? 0);
    return [phaseId, {
      phaseId,
      left: leftCenter != null,
      right: rightCenter != null,
      shared,
      anchor
    }];
  }));

  const takeNearestAvailable = (anchor: number) => {
    const chosen = [...available].sort((leftIndex, rightIndex) => {
      const leftDistance = Math.abs((seamOffsets[leftIndex] ?? 0) - anchor);
      const rightDistance = Math.abs((seamOffsets[rightIndex] ?? 0) - anchor);
      if (Math.abs(leftDistance - rightDistance) > 0.001) return leftDistance - rightDistance;
      return leftIndex - rightIndex;
    })[0];
    if (chosen == null) return 0;
    const availableIndex = available.indexOf(chosen);
    if (availableIndex !== -1) available.splice(availableIndex, 1);
    return chosen;
  };

  order
    .map((phaseId) => infoById.get(phaseId)!)
    .filter((info) => info.shared)
    .sort((left, right) => left.anchor - right.anchor)
    .forEach((info) => {
      assignments.set(info.phaseId, takeNearestAvailable(info.anchor));
    });

  const leftOnly = order
    .map((phaseId) => infoById.get(phaseId)!)
    .filter((info) => info.left && !info.right)
    .sort((left, right) => left.anchor - right.anchor);
  const rightOnly = order
    .map((phaseId) => infoById.get(phaseId)!)
    .filter((info) => info.right && !info.left)
    .sort((left, right) => left.anchor - right.anchor);

  const pairCount = Math.min(leftOnly.length, rightOnly.length);
  for (let index = 0; index < pairCount; index += 1) {
    const leftInfo = leftOnly[index]!;
    const rightInfo = rightOnly[index]!;
    const slotIndex = takeNearestAvailable((leftInfo.anchor + rightInfo.anchor) / 2);
    assignments.set(leftInfo.phaseId, slotIndex);
    assignments.set(rightInfo.phaseId, slotIndex);
  }

  leftOnly.slice(pairCount).forEach((info) => {
    assignments.set(info.phaseId, takeNearestAvailable(info.anchor));
  });
  rightOnly.slice(pairCount).forEach((info) => {
    assignments.set(info.phaseId, takeNearestAvailable(info.anchor));
  });

  const seamBands = new Map<string, BandInterval>();
  order.forEach((phaseId) => {
    const slotIndex = assignments.get(phaseId);
    seamBands.set(phaseId, bandIntervalAtCenter(seamOffsets[slotIndex ?? 0] ?? 0, capThickness));
  });

  return {
    leftBands: bandIntervalsForActiveIds(leftActual),
    rightBands: bandIntervalsForActiveIds(rightActual),
    seamBands
  };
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

function sliceFractionsWithinVisual(slice: FlowSlice, visual: YearVisual) {
  const duration = Math.max(1, visual.segmentEndMs - visual.segmentStartMs);
  return {
    start: clampNumber((slice.startMs - visual.segmentStartMs) / duration, 0, 1),
    end: clampNumber((slice.endMs - visual.segmentStartMs) / duration, 0, 1)
  };
}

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
    const parts: string[] = [];
	    let arcPen: BezierPoint | null = null;
	    const appendCurveFraction = (curve: CubicBezier, startFraction: number, endFraction: number) => {
	      const startT = cubicLengthFractions(curve, startFraction);
	      const endT = cubicLengthFractions(curve, endFraction);
	      const subcurve = cubicSubsegment(curve, startT, endT);
	      if (!subcurve) return null;
	      const p0 = subcurve.p0;
	      if (!arcPen || Math.hypot(arcPen.x - p0.x, arcPen.y - p0.y) > 0.35) {
	        parts.push(`M ${p0.x} ${p0.y}`);
	      }
	      parts.push(`C ${subcurve.p1.x} ${subcurve.p1.y}, ${subcurve.p2.x} ${subcurve.p2.y}, ${subcurve.p3.x} ${subcurve.p3.y}`);
	      arcPen = subcurve.p3;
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
      const turnYearDraft = !isLastRow ? (turnYearDraftByRowIndex.value.get(rowIndex) ?? null) : null;
      const turnYear = turnYearDraft?.yearData.year ?? null;
      const turnMidY = !isLastRow && nextRow ? (row.centerY + nextRow.centerY) / 2 : null;
      const turnTickX = turnMidY != null
        ? (row.direction === 'ltr' ? flowEndX.value : flowStartX.value) + (dirSign * TURN_RADIUS_PX)
        : null;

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
              const startY = row.centerY + laneOffset;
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
              // Full turn flips lane stack top<->bottom at the next row edge.
              const rowStartY = nextRow.centerY - laneOffset;
              return secondHalfTurnCurve(tickX, turnMidY, rowEdgeX, rowStartY);
            }
          });
        }

        const arcEntries: ArcEntry[] = [...firstHalfEntries, ...secondHalfEntries];

	        // Mirror the row transition style in arcs:
	        // - trim a small window around each boundary
	        // - bridge the gap with a short symmetric elbow
	        arcPen = null;
	        const startTrimByIndex = new Array(arcEntries.length).fill(0) as number[];
	        const endTrimByIndex = new Array(arcEntries.length).fill(0) as number[];
	        type ArcBoundaryBridge = {
	          start: BezierPoint;
	          c1: BezierPoint;
	          c2: BezierPoint;
	          end: BezierPoint;
	          overlay: boolean;
	        };
	        type ArcBoundaryMeta = {
	          entryIndex: number;
	          leftEntry: ArcEntry;
	          rightEntry: ArcEntry;
	          isContinuation: boolean;
	          isStart: boolean;
	          isEnd: boolean;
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
	          desiredLeftTrimFrac: number;
	          desiredRightTrimFrac: number;
	        };
	        const boundaryMetas: ArcBoundaryMeta[] = [];
	        const boundaryBridges: Array<ArcBoundaryBridge | null> = new Array(Math.max(0, arcEntries.length - 1)).fill(null);

	        for (let entryIndex = 0; entryIndex < arcEntries.length - 1; entryIndex += 1) {
	          const leftEntry = arcEntries[entryIndex]!;
	          const rightEntry = arcEntries[entryIndex + 1]!;
	          const leftPhaseIndex = leftEntry.ids.indexOf(phaseId);
	          const rightPhaseIndex = rightEntry.ids.indexOf(phaseId);
	          if (leftPhaseIndex === -1 && rightPhaseIndex === -1) continue;

	          const leftOffsets = pipeOffsets(leftEntry.ids.length);
	          const rightOffsets = pipeOffsets(rightEntry.ids.length);

	          const isContinuation = leftPhaseIndex !== -1 && rightPhaseIndex !== -1;
	          const isStart = leftPhaseIndex === -1 && rightPhaseIndex !== -1;
	          const isEnd = leftPhaseIndex !== -1 && rightPhaseIndex === -1;
	          if (!isContinuation && !isStart && !isEnd) continue;

	          // For starts/ends, mirror the row logic: the disappearing/appearing lane
	          // peels from/to the nearest valid lane in the adjacent stack.
	          const sourceOffset = isStart
	            ? (leftOffsets[Math.min(Math.max(0, rightPhaseIndex), Math.max(0, leftOffsets.length - 1))] ?? 0)
	            : (leftOffsets[leftPhaseIndex] ?? 0);
	          const targetOffset = isEnd
	            ? (rightOffsets[Math.min(Math.max(0, leftPhaseIndex), Math.max(0, rightOffsets.length - 1))] ?? 0)
	            : (rightOffsets[rightPhaseIndex] ?? 0);

	          // Avoid unnecessary geometry at boundaries (especially the turn-year tick).
	          if (
	            isContinuation
	            && Math.abs(sourceOffset - targetOffset) <= 0.01
	          ) {
	            continue;
	          }

	          const leftCurve = leftEntry.curveForOffset(sourceOffset);
	          const rightCurve = rightEntry.curveForOffset(targetOffset);
	          const boundaryFrac = clampNumber((leftEntry.endFrac + rightEntry.startFrac) / 2, 0, 1);

	          const boundaryLeftT = cubicLengthFractions(leftCurve, boundaryFrac);
	          const boundaryRightT = cubicLengthFractions(rightCurve, boundaryFrac);
	          const boundaryLeftPoint = cubicPoint(leftCurve, boundaryLeftT);
	          const boundaryRightPoint = cubicPoint(rightCurve, boundaryRightT);
	          const boundaryX = isEnd
	            ? boundaryLeftPoint.x
	            : (isStart ? boundaryRightPoint.x : (boundaryLeftPoint.x + boundaryRightPoint.x) / 2);
	          const boundaryY = isEnd
	            ? boundaryLeftPoint.y
	            : (isStart ? boundaryRightPoint.y : (boundaryLeftPoint.y + boundaryRightPoint.y) / 2);

          const boundaryDistance = Math.hypot(boundaryRightPoint.x - boundaryLeftPoint.x, boundaryRightPoint.y - boundaryLeftPoint.y);
          if (boundaryDistance <= 0.05 && (leftPhaseIndex === -1 || rightPhaseIndex === -1)) {
            continue;
          }

	          const leftLen = cubicApproxLength(leftCurve);
	          const rightLen = cubicApproxLength(rightCurve);
	          const len = Math.max(1, Math.min(leftLen, rightLen));
	          const localFrac = Math.min(
	            Math.max(0, leftEntry.endFrac - leftEntry.startFrac),
	            Math.max(0, rightEntry.endFrac - rightEntry.startFrac)
	          );
	          const localLenPx = len * localFrac;
	          // Match the row elbow visual language: mostly constant transition length,
	          // shortened when the local slice is very small so the elbow doesn't dominate.
	          const baseSpanPx = isContinuation
	            ? (PHASE_PIPE_TRANSITION_PX * 0.42)
	            : (PHASE_PIPE_TRANSITION_PX * 0.3);
	          const spanPx = clampNumber(
	            baseSpanPx,
	            0.9,
	            Math.min(PHASE_PIPE_TRANSITION_PX * 0.48, localLenPx * 0.2)
	          );
	          const trimFrac = clampNumber(spanPx / len, 0.004, 0.06);

	          const leftTangent = cubicTangentUnit(leftCurve, boundaryLeftT);
	          const rightTangent = cubicTangentUnit(rightCurve, boundaryRightT);
	          if (!isStart) {
	            endTrimByIndex[entryIndex] = Math.max(endTrimByIndex[entryIndex]!, trimFrac);
	          }
	          if (!isEnd) {
	            startTrimByIndex[entryIndex + 1] = Math.max(startTrimByIndex[entryIndex + 1]!, trimFrac);
	          }

	          boundaryMetas.push({
	            entryIndex,
	            leftEntry,
	            rightEntry,
	            isContinuation,
	            isStart,
	            isEnd,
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
	            desiredLeftTrimFrac: isStart ? 0 : trimFrac,
	            desiredRightTrimFrac: isEnd ? 0 : trimFrac
	          });
	        }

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

	        for (const meta of boundaryMetas) {
	          const {
	            entryIndex,
	            leftEntry,
	            rightEntry,
	            isContinuation,
	            isStart,
	            isEnd,
	            boundaryFrac,
	            leftCurve,
	            rightCurve,
	            leftBoundaryT,
	            rightBoundaryT,
	            leftBoundaryPoint,
	            rightBoundaryPoint,
	            leftTangent,
	            rightTangent,
	            spanPx
	          } = meta;
	          const leftEdge = isStart
	            ? clampNumber(boundaryFrac, leftEntry.startFrac, leftEntry.endFrac)
	            : clampNumber(leftEntry.endFrac - (endTrimByIndex[entryIndex] ?? 0), leftEntry.startFrac, leftEntry.endFrac);
	          const rightEdge = isEnd
	            ? clampNumber(boundaryFrac, rightEntry.startFrac, rightEntry.endFrac)
	            : clampNumber(rightEntry.startFrac + (startTrimByIndex[entryIndex + 1] ?? 0), rightEntry.startFrac, rightEntry.endFrac);
	          const leftEdgeT = cubicLengthFractions(leftCurve, leftEdge);
	          const rightEdgeT = cubicLengthFractions(rightCurve, rightEdge);
	          const leftPoint = cubicPoint(leftCurve, leftEdgeT);
	          const rightPoint = cubicPoint(rightCurve, rightEdgeT);
	          if (Math.hypot(rightPoint.x - leftPoint.x, rightPoint.y - leftPoint.y) <= 0.05) {
	            continue;
	          }
	          const boundaryX = isEnd
	            ? leftBoundaryPoint.x
	            : (isStart ? rightBoundaryPoint.x : (leftBoundaryPoint.x + rightBoundaryPoint.x) / 2);
	          const boundaryY = isEnd
	            ? leftBoundaryPoint.y
	            : (isStart ? rightBoundaryPoint.y : (leftBoundaryPoint.y + rightBoundaryPoint.y) / 2);
	          const tangent = isEnd
	            ? leftTangent
	            : (isStart
	                ? rightTangent
	                : (() => {
	                    const tangentXRaw = leftTangent.x + rightTangent.x;
	                    const tangentYRaw = leftTangent.y + rightTangent.y;
	                    const tangentLen = Math.hypot(tangentXRaw, tangentYRaw);
	                    return tangentLen > 0.001
	                      ? { x: tangentXRaw / tangentLen, y: tangentYRaw / tangentLen }
	                      : leftTangent;
	                  })());
	          const c1 = isContinuation
	            ? { x: boundaryX - (tangent.x * (spanPx * 0.45)), y: boundaryY - (tangent.y * (spanPx * 0.45)) }
	            : { x: leftPoint.x + (tangent.x * (spanPx * 0.28)), y: leftPoint.y + (tangent.y * (spanPx * 0.28)) };
	          const c2 = isContinuation
	            ? { x: boundaryX + (tangent.x * (spanPx * 0.45)), y: boundaryY + (tangent.y * (spanPx * 0.45)) }
	            : { x: rightPoint.x - (tangent.x * (spanPx * 0.28)), y: rightPoint.y - (tangent.y * (spanPx * 0.28)) };
	          boundaryBridges[entryIndex] = {
	            start: leftPoint,
	            c1,
	            c2,
	            end: rightPoint,
	            overlay: isContinuation
	          };
	        }

        for (let entryIndex = 0; entryIndex < arcEntries.length; entryIndex += 1) {
          const entry = arcEntries[entryIndex]!;
          const laneIndex = entry.ids.indexOf(phaseId);
          if (laneIndex !== -1) {
            const offsets = pipeOffsets(entry.ids.length);
            const laneOffset = offsets[laneIndex] ?? 0;
            const curve = entry.curveForOffset(laneOffset);

            const startFrac = clampNumber(entry.startFrac + (startTrimByIndex[entryIndex] ?? 0), entry.startFrac, entry.endFrac);
            const endFrac = clampNumber(entry.endFrac - (endTrimByIndex[entryIndex] ?? 0), entry.startFrac, entry.endFrac);
            if (endFrac > startFrac + 0.0005) {
              appendCurveFraction(curve, startFrac, endFrac);
            }
          }

	          const bridge = boundaryBridges[entryIndex] ?? null;
	          if (bridge) {
	            if (!arcPen || Math.hypot(arcPen.x - bridge.start.x, arcPen.y - bridge.start.y) > 0.35) {
	              parts.push(`M ${bridge.start.x} ${bridge.start.y}`);
	            }
	            parts.push(`C ${bridge.c1.x} ${bridge.c1.y}, ${bridge.c2.x} ${bridge.c2.y}, ${bridge.end.x} ${bridge.end.y}`);
	            arcPen = bridge.end;
	          }
	        }
	      };

	      type RowBoundaryBridge = {
	        start: BezierPoint;
	        c1: BezierPoint;
	        c2: BezierPoint;
	        end: BezierPoint;
	        overlay: boolean;
	        continuesAfter: boolean;
	      };
	      const rowStartTrimPx = new Array(slices.length).fill(0) as number[];
	      const rowEndTrimPx = new Array(slices.length).fill(0) as number[];
	      const rowBoundaryBridges: Array<RowBoundaryBridge | null> = new Array(Math.max(0, slices.length - 1)).fill(null);
	      const yBySliceIndex = slices.map((slice) => phaseCenterYForSlice(row, slice, phaseId));

	      type RowBoundaryMeta = {
	        sliceIndex: number;
	        kind: 'continuation' | 'start' | 'end';
	        boundaryX: number;
	        leftY: number | null;
	        rightY: number | null;
	        sourceY: number;
	        targetY: number;
	        spanPx: number;
	      };
	      const rowBoundaryMetas: RowBoundaryMeta[] = [];

	      for (let sliceIndex = 0; sliceIndex < slices.length - 1; sliceIndex += 1) {
	        const leftSlice = slices[sliceIndex]!;
	        const rightSlice = slices[sliceIndex + 1]!;
	        const leftY = yBySliceIndex[sliceIndex] ?? null;
	        const rightY = yBySliceIndex[sliceIndex + 1] ?? null;
	        const boundaryX = row.direction === 'ltr' ? leftSlice.right : leftSlice.left;
	        const isTurnHandoff = nextRow != null && Math.abs(boundaryX - rowTerminalX) <= 0.01;
	        if (isTurnHandoff || (leftY == null && rightY == null)) continue;

	        if (leftY != null && rightY != null) {
	          if (Math.abs(leftY - rightY) <= 0.25) continue;
	          const spanPx = transitionSpanPx(leftSlice, rightSlice);
	          rowEndTrimPx[sliceIndex] = Math.max(rowEndTrimPx[sliceIndex]!, spanPx);
	          rowStartTrimPx[sliceIndex + 1] = Math.max(rowStartTrimPx[sliceIndex + 1]!, spanPx);
	          rowBoundaryMetas.push({
	            sliceIndex,
	            kind: 'continuation',
	            boundaryX,
	            leftY,
	            rightY,
	            sourceY: leftY,
	            targetY: rightY,
	            spanPx
	          });
	          continue;
	        }

	        if (leftY == null && rightY != null) {
	          const leftIds = pipeIdsForSlice(leftSlice);
	          const rightIds = pipeIdsForSlice(rightSlice);
	          const rightIndex = rightIds.indexOf(phaseId);
	          if (rightIndex === -1) continue;
	          const leftOffsets = pipeOffsets(leftIds.length);
	          const sourceIndex = clampNumber(rightIndex, 0, Math.max(0, leftOffsets.length - 1));
	          const sourceY = row.centerY + (leftOffsets[sourceIndex] ?? 0);
	          if (Math.abs(sourceY - rightY) <= 0.25) continue;
	          const spanPx = transitionSpanPx(leftSlice, rightSlice);
	          rowStartTrimPx[sliceIndex + 1] = Math.max(rowStartTrimPx[sliceIndex + 1]!, spanPx);
	          rowBoundaryMetas.push({
	            sliceIndex,
	            kind: 'start',
	            boundaryX,
	            leftY,
	            rightY,
	            sourceY,
	            targetY: rightY,
	            spanPx
	          });
	          continue;
	        }

	        if (leftY != null && rightY == null) {
	          const leftIds = pipeIdsForSlice(leftSlice);
	          const rightIds = pipeIdsForSlice(rightSlice);
	          const leftIndex = leftIds.indexOf(phaseId);
	          if (leftIndex === -1) continue;
	          const rightOffsets = pipeOffsets(rightIds.length);
	          const targetIndex = clampNumber(leftIndex, 0, Math.max(0, rightOffsets.length - 1));
	          const targetY = row.centerY + (rightOffsets[targetIndex] ?? 0);
	          if (Math.abs(targetY - leftY) <= 0.25) continue;
	          const spanPx = transitionSpanPx(leftSlice, rightSlice);
	          rowEndTrimPx[sliceIndex] = Math.max(rowEndTrimPx[sliceIndex]!, spanPx);
	          rowBoundaryMetas.push({
	            sliceIndex,
	            kind: 'end',
	            boundaryX,
	            leftY,
	            rightY,
	            sourceY: leftY,
	            targetY,
	            spanPx
	          });
	        }
	      }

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

	      for (const meta of rowBoundaryMetas) {
	        const leftTrimPx = rowEndTrimPx[meta.sliceIndex] ?? 0;
	        const rightTrimPx = rowStartTrimPx[meta.sliceIndex + 1] ?? 0;
	        const leftPoint = meta.kind === 'start'
	          ? { x: meta.boundaryX, y: meta.sourceY }
	          : { x: meta.boundaryX - (dirSign * leftTrimPx), y: meta.sourceY };
	        const rightPoint = meta.kind === 'end'
	          ? { x: meta.boundaryX, y: meta.targetY }
	          : { x: meta.boundaryX + (dirSign * rightTrimPx), y: meta.targetY };
	        if (Math.hypot(rightPoint.x - leftPoint.x, rightPoint.y - leftPoint.y) <= 0.05) continue;
	        const bridgeDistance = Math.hypot(rightPoint.x - leftPoint.x, rightPoint.y - leftPoint.y);

	        if (meta.kind === 'continuation') {
	          rowBoundaryBridges[meta.sliceIndex] = {
	            start: leftPoint,
	            c1: {
	              x: leftPoint.x + (dirSign * Math.max(0.2, leftTrimPx * 0.55)),
	              y: meta.sourceY
	            },
	            c2: {
	              x: rightPoint.x - (dirSign * Math.max(0.2, rightTrimPx * 0.55)),
	              y: meta.targetY
	            },
	            end: rightPoint,
	            overlay: bridgeDistance > 1.25,
	            continuesAfter: true
	          };
	          continue;
	        }

	        if (meta.kind === 'start') {
	          rowBoundaryBridges[meta.sliceIndex] = {
	            start: leftPoint,
	            c1: {
	              x: leftPoint.x + (dirSign * Math.max(0.15, rightTrimPx * 0.18)),
	              y: meta.sourceY
	            },
	            c2: {
	              x: rightPoint.x - (dirSign * Math.max(0.15, rightTrimPx * 0.28)),
	              y: meta.targetY
	            },
	            end: rightPoint,
	            overlay: false,
	            continuesAfter: true
	          };
	          continue;
	        }

	        rowBoundaryBridges[meta.sliceIndex] = {
	          start: leftPoint,
	          c1: {
	            x: leftPoint.x + (dirSign * Math.max(0.15, leftTrimPx * 0.28)),
	            y: meta.sourceY
	          },
	          c2: {
	            x: rightPoint.x - (dirSign * Math.max(0.15, leftTrimPx * 0.18)),
	            y: meta.targetY
	          },
	          end: rightPoint,
	          overlay: false,
	          continuesAfter: false
	        };
	      }

	      let rowPen: BezierPoint | null = null;
	      for (let sliceIndex = 0; sliceIndex < slices.length; sliceIndex += 1) {
	        const slice = slices[sliceIndex]!;
	        const y = yBySliceIndex[sliceIndex] ?? null;
	        if (y != null) {
	          const rawStartX = row.direction === 'ltr' ? slice.left : slice.right;
	          const rawEndX = row.direction === 'ltr' ? slice.right : slice.left;
	          const actualStartX = rawStartX + (dirSign * (rowStartTrimPx[sliceIndex] ?? 0));
	          const actualEndX = rawEndX - (dirSign * (rowEndTrimPx[sliceIndex] ?? 0));
	          const spanPx = Math.abs(actualEndX - actualStartX);
	          if (spanPx > 0.01) {
	            const startPoint = { x: actualStartX, y };
	            if (!rowPen || Math.hypot(rowPen.x - startPoint.x, rowPen.y - startPoint.y) > 0.35) {
	              parts.push(`M ${startPoint.x} ${startPoint.y}`);
	            } else if (Math.hypot(rowPen.x - startPoint.x, rowPen.y - startPoint.y) > 0.01) {
	              parts.push(`L ${startPoint.x} ${startPoint.y}`);
	            }
	            parts.push(`L ${actualEndX} ${y}`);
	            rowPen = { x: actualEndX, y };
	          } else if (rowPen && Math.hypot(rowPen.x - actualStartX, rowPen.y - y) <= 0.35) {
	            rowPen = { x: actualStartX, y };
	          }
	        } else {
	          rowPen = null;
	        }

	        const bridge = rowBoundaryBridges[sliceIndex] ?? null;
	        if (!bridge) continue;
	        if (!rowPen || Math.hypot(rowPen.x - bridge.start.x, rowPen.y - bridge.start.y) > 0.35) {
	          parts.push(`M ${bridge.start.x} ${bridge.start.y}`);
	        } else if (Math.hypot(rowPen.x - bridge.start.x, rowPen.y - bridge.start.y) > 0.01) {
	          parts.push(`L ${bridge.start.x} ${bridge.start.y}`);
	        }
	        parts.push(`C ${bridge.c1.x} ${bridge.c1.y}, ${bridge.c2.x} ${bridge.c2.y}, ${bridge.end.x} ${bridge.end.y}`);
	        rowPen = bridge.continuesAfter ? bridge.end : null;
	      }

      appendTurnArcSlices();
    }

    const d = parts.join(' ');
    if (!d) return { base: null };
    const base: PhaseStrokePath = {
      id: `phase-${phaseId}`,
      phaseId,
      phaseTitle,
      d,
      stroke,
      strokeWidth: PHASE_PIPE_HEIGHT_PX,
      interactive,
      tooltipX: 0,
      tooltipY: 0
    } satisfies PhaseStrokePath;
    return { base };
  };

  paintList.forEach((meta) => {
    const built = buildPathForPhase(meta.id, meta.title, meta.stroke, meta.interactive);
    if (built.base) basePaths.push(built.base);
  });

  return basePaths;
});

const phaseTransitionFillPaths = computed<PhaseFillPath[]>(() => {
  const phaseList = props.phases ?? [];
  const paintList = [
    { id: DEFAULT_PIPE_ID, fill: DEFAULT_PIPE_STROKE },
    ...phaseList.map((phase) => ({
      id: phase.id,
      fill: phaseFill(phase, activePhaseFocusId.value)
    }))
  ];

  const segmentFills: PhaseFillPath[] = [];
  const transitionUnderlays: PhaseFillPath[] = [];
  const transitionOverlays: PhaseFillPath[] = [];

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

  const pushTransition = (phaseId: string, fill: string, d: string, suffix: string, overlay = false) => {
    if (!d) return;
    const target = overlay ? transitionOverlays : transitionUnderlays;
    target.push({
      id: `${phaseId}-${suffix}-${transitionUnderlays.length + transitionOverlays.length}`,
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
        const turnYearVisual = turnYearVisualByRowIndex.value.get(rowIndex) ?? null;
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
            leftEntry: ArcEntry;
            rightEntry: ArcEntry;
            boundaryFrac: number;
            spanPx: number;
            leftBands: Map<string, BandInterval>;
            rightBands: Map<string, BandInterval>;
            seamBands: Map<string, BandInterval>;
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
                const startY = row.centerY + laneOffset;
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
                const rowStartY = nextRow.centerY - laneOffset;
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
          for (let entryIndex = 0; entryIndex < arcEntries.length - 1; entryIndex += 1) {
            const leftEntry = arcEntries[entryIndex]!;
            const rightEntry = arcEntries[entryIndex + 1]!;
            const leftActual = actualPipeIds(leftEntry.ids);
            const rightActual = actualPipeIds(rightEntry.ids);
            const order = transitionPhaseOrder(leftActual, rightActual);
            if (!order.includes(phaseId)) continue;
            const { leftBands, rightBands, seamBands } = seamBandAssignments(order, leftActual, rightActual, PHASE_TRANSITION_SEAM_CAP_PX);
            if (!intervalsDiffer(leftBands.get(phaseId), rightBands.get(phaseId))) continue;
            const leftBand = leftBands.get(phaseId);
            const rightBand = rightBands.get(phaseId);
            const leftPresent = (leftBand?.thickness ?? 0) > 0;
            const rightPresent = (rightBand?.thickness ?? 0) > 0;
            const kind = leftPresent && rightPresent
              ? 'continuation'
              : (leftPresent ? 'end' : 'start');
            const leftCurve = leftEntry.curveForOffset(0);
            const rightCurve = rightEntry.curveForOffset(0);
            const boundaryFrac = clampNumber((leftEntry.endFrac + rightEntry.startFrac) / 2, 0, 1);
            const len = Math.max(1, Math.min(cubicApproxLength(leftCurve), cubicApproxLength(rightCurve)));
            const localFrac = Math.min(
              Math.max(0, leftEntry.endFrac - leftEntry.startFrac),
              Math.max(0, rightEntry.endFrac - rightEntry.startFrac)
            );
            const localLenPx = len * localFrac;
            if (localLenPx < PHASE_TRANSITION_COMPACT_MIN_PX) continue;
            const compactTransition = localLenPx < PHASE_TRANSITION_MIN_RENDER_PX;
            const trimSpanPx = compactTransition
              ? (kind === 'continuation'
                  ? clampNumber(localLenPx * 0.2, 0.9, 3.2)
                  : clampNumber(localLenPx * 0.16, 0.7, 2.2))
              : (kind === 'continuation'
                  ? clampNumber(PHASE_PIPE_TRANSITION_PX * 0.34, 1.2, Math.min(PHASE_PIPE_TRANSITION_PX * 0.46, localLenPx * 0.2))
                  : clampNumber(PHASE_PIPE_TRANSITION_PX * 0.28, 1, Math.min(PHASE_PIPE_TRANSITION_PX * 0.4, localLenPx * 0.16)));
            const trimFrac = clampNumber(trimSpanPx / len, 0.003, 0.055);
            const leftTrimFrac = leftPresent ? trimFrac : 0;
            const rightTrimFrac = rightPresent ? trimFrac : 0;
            if (leftTrimFrac > 0) endTrimByIndex[entryIndex] = Math.max(endTrimByIndex[entryIndex]!, leftTrimFrac);
            if (rightTrimFrac > 0) startTrimByIndex[entryIndex + 1] = Math.max(startTrimByIndex[entryIndex + 1]!, rightTrimFrac);
            if (leftPresent) hasTransitionEnd[entryIndex] = true;
            if (rightPresent) hasTransitionStart[entryIndex + 1] = true;
            metas.push({
              entryIndex,
              kind,
              compact: compactTransition,
              boundaryFrac,
              leftEntry,
              rightEntry,
              spanPx: trimSpanPx,
              leftBands,
              rightBands,
              seamBands
            });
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
                if (cubicApproxLength(subcurve) < (PHASE_PIPE_HEIGHT_PX * 1.35)) {
                  roundStart = false;
                  roundEnd = false;
                }
                pushSegment(phaseId, meta.fill, cubicRibbonPatchPath(subcurve, PHASE_PIPE_HEIGHT_PX, roundStart, roundEnd), 'arc-segment');
              }
            }
          }
          for (const metaEntry of metas) {
            const leftBand = metaEntry.leftBands.get(phaseId);
            const rightBand = metaEntry.rightBands.get(phaseId);
            const seamBand = metaEntry.seamBands.get(phaseId);
            if (!leftBand || !rightBand || !seamBand || (leftBand.thickness <= 0 && rightBand.thickness <= 0)) continue;

            const continuation = metaEntry.kind === 'continuation';
            const leftFrac = leftBand.thickness > 0
              ? clampNumber(metaEntry.leftEntry.endFrac - (endTrimByIndex[metaEntry.entryIndex] ?? 0), metaEntry.leftEntry.startFrac, metaEntry.leftEntry.endFrac)
              : metaEntry.boundaryFrac;
            const rightFrac = rightBand.thickness > 0
              ? clampNumber(metaEntry.rightEntry.startFrac + (startTrimByIndex[metaEntry.entryIndex + 1] ?? 0), metaEntry.rightEntry.startFrac, metaEntry.rightEntry.endFrac)
              : metaEntry.boundaryFrac;

            const leftBaseCurve = metaEntry.leftEntry.curveForOffset(0);
            const rightBaseCurve = metaEntry.rightEntry.curveForOffset(0);
            const leftBaseT = cubicLengthFractions(leftBaseCurve, metaEntry.boundaryFrac);
            const rightBaseT = cubicLengthFractions(rightBaseCurve, metaEntry.boundaryFrac);
            const leftBasePoint = cubicPoint(leftBaseCurve, leftBaseT);
            const rightBasePoint = cubicPoint(rightBaseCurve, rightBaseT);
            const leftBaseTangent = cubicTangentUnit(leftBaseCurve, leftBaseT);
            const rightBaseTangent = cubicTangentUnit(rightBaseCurve, rightBaseT);
            const seamTangentRaw = {
              x: leftBaseTangent.x + rightBaseTangent.x,
              y: leftBaseTangent.y + rightBaseTangent.y
            };
            const seamTangentLen = Math.hypot(seamTangentRaw.x, seamTangentRaw.y);
            const seamTangent = seamTangentLen > 0.001
              ? { x: seamTangentRaw.x / seamTangentLen, y: seamTangentRaw.y / seamTangentLen }
              : rightBaseTangent;
            const seamNormal = { x: -seamTangent.y, y: seamTangent.x };
            const seamCenter = {
              x: (leftBasePoint.x + rightBasePoint.x) / 2,
              y: (leftBasePoint.y + rightBasePoint.y) / 2
            };

            const controlSpan = metaEntry.compact
              ? Math.max(0.34, Math.min(metaEntry.spanPx * (continuation ? 1.1 : 0.92), metaEntry.spanPx * 1.05))
              : Math.max(0.4, Math.min(metaEntry.spanPx * (continuation ? 1.12 : 0.96), metaEntry.spanPx * 1.18));

            const buildLeftHalf = (leftOffset: number, seamOffset: number) => {
              const leftCurve = metaEntry.leftEntry.curveForOffset(leftOffset);
              const leftT = cubicLengthFractions(leftCurve, leftFrac);
              const leftPoint = cubicPoint(leftCurve, leftT);
              const leftTangent = cubicTangentUnit(leftCurve, leftT);
              const seamPoint = {
                x: seamCenter.x + (seamNormal.x * seamOffset),
                y: seamCenter.y + (seamNormal.y * seamOffset)
              };
              return cubicFromTangents(leftPoint, leftTangent, seamPoint, seamTangent, controlSpan);
            };
            const buildRightHalf = (seamOffset: number, rightOffset: number) => {
              const rightCurve = metaEntry.rightEntry.curveForOffset(rightOffset);
              const rightT = cubicLengthFractions(rightCurve, rightFrac);
              const rightPoint = cubicPoint(rightCurve, rightT);
              const rightTangent = cubicTangentUnit(rightCurve, rightT);
              const seamPoint = {
                x: seamCenter.x + (seamNormal.x * seamOffset),
                y: seamCenter.y + (seamNormal.y * seamOffset)
              };
              return cubicFromTangents(seamPoint, seamTangent, rightPoint, rightTangent, controlSpan);
            };

            if (leftBand.thickness > 0 && rightBand.thickness > 0) {
              const topPath = ribbonPatchBetweenCurveChains(
                [buildLeftHalf(leftBand.top, seamBand.top), buildRightHalf(seamBand.top, rightBand.top)],
                [buildLeftHalf(leftBand.bottom, seamBand.bottom), buildRightHalf(seamBand.bottom, rightBand.bottom)]
              );
              pushTransition(phaseId, meta.fill, topPath, 'arc-transition-continue', true);
            } else if (leftBand.thickness > 0) {
              pushTransition(
                phaseId,
                meta.fill,
                ribbonPatchBetweenCurves(
                  buildLeftHalf(leftBand.top, seamBand.top),
                  buildLeftHalf(leftBand.bottom, seamBand.bottom)
                ),
                'arc-transition-end'
              );
            } else if (rightBand.thickness > 0) {
              pushTransition(
                phaseId,
                meta.fill,
                ribbonPatchBetweenCurves(
                  buildRightHalf(seamBand.top, rightBand.top),
                  buildRightHalf(seamBand.bottom, rightBand.bottom)
                ),
                'arc-transition-start'
              );
            }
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
        boundaryX: number;
        spanPx: number;
        leftBands: Map<string, BandInterval>;
        rightBands: Map<string, BandInterval>;
        seamBands: Map<string, BandInterval>;
      };
      const rowMetas: RowMeta[] = [];
      for (let sliceIndex = 0; sliceIndex < slices.length - 1; sliceIndex += 1) {
        const leftSlice = slices[sliceIndex]!;
        const rightSlice = slices[sliceIndex + 1]!;
        const boundaryX = row.direction === 'ltr' ? leftSlice.right : leftSlice.left;
        const isTurnHandoff = nextRow != null && Math.abs(boundaryX - rowTerminalX) <= 0.01;
        if (isTurnHandoff) continue;
        const leftActual = actualPipeIds(pipeIdsForSlice(leftSlice));
        const rightActual = actualPipeIds(pipeIdsForSlice(rightSlice));
        const order = transitionPhaseOrder(leftActual, rightActual);
        if (!order.includes(phaseId)) continue;
        const { leftBands, rightBands, seamBands } = seamBandAssignments(order, leftActual, rightActual, PHASE_TRANSITION_SEAM_CAP_PX);
        if (!intervalsDiffer(leftBands.get(phaseId), rightBands.get(phaseId))) continue;
        const leftBand = leftBands.get(phaseId);
        const rightBand = rightBands.get(phaseId);
        const leftPresent = (leftBand?.thickness ?? 0) > 0;
        const rightPresent = (rightBand?.thickness ?? 0) > 0;
        const kind = leftPresent && rightPresent
          ? 'continuation'
          : (leftPresent ? 'end' : 'start');
        const spanPx = transitionSpanPx(leftSlice, rightSlice);
        const localWidthPx = Math.min(Math.abs(leftSlice.right - leftSlice.left), Math.abs(rightSlice.right - rightSlice.left));
        if (localWidthPx < PHASE_TRANSITION_COMPACT_MIN_PX) continue;
        const compactTransition = localWidthPx < PHASE_TRANSITION_MIN_RENDER_PX;
        const effectiveSpanPx = compactTransition
          ? (kind === 'continuation'
              ? clampNumber(localWidthPx * 0.2, 0.9, 3.2)
              : clampNumber(localWidthPx * 0.16, 0.7, 2.2))
          : (kind === 'continuation'
              ? clampNumber(spanPx * 0.34, 1.2, 5)
              : clampNumber(spanPx * 0.28, 1, 4));
        const leftTrimPx = leftPresent ? effectiveSpanPx : 0;
        const rightTrimPx = rightPresent ? effectiveSpanPx : 0;
        if (leftTrimPx > 0) rowEndTrimPx[sliceIndex] = Math.max(rowEndTrimPx[sliceIndex]!, leftTrimPx);
        if (rightTrimPx > 0) rowStartTrimPx[sliceIndex + 1] = Math.max(rowStartTrimPx[sliceIndex + 1]!, rightTrimPx);
        if (leftPresent) hasTransitionEnd[sliceIndex] = true;
        if (rightPresent) hasTransitionStart[sliceIndex + 1] = true;
        rowMetas.push({ sliceIndex, kind, compact: compactTransition, boundaryX, spanPx: effectiveSpanPx, leftBands, rightBands, seamBands });
      }
      const yBySliceIndex = slices.map((slice) => phaseCenterYForSlice(row, slice, phaseId));
      for (let sliceIndex = 0; sliceIndex < slices.length; sliceIndex += 1) {
        const slice = slices[sliceIndex]!;
        const y = yBySliceIndex[sliceIndex] ?? null;
        if (y == null) continue;
        const prevY = sliceIndex > 0 ? (yBySliceIndex[sliceIndex - 1] ?? null) : null;
        const nextY = sliceIndex < slices.length - 1 ? (yBySliceIndex[sliceIndex + 1] ?? null) : null;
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
        const actualStartX = rawStartX + (dirSign * (rowStartTrimPx[sliceIndex] ?? 0));
        const actualEndX = rawEndX - (dirSign * (rowEndTrimPx[sliceIndex] ?? 0));
        const roundStart = !hasTransitionStart[sliceIndex]
          && (rowStartTrimPx[sliceIndex] ?? 0) < 0.01
          && (prevY == null || Math.abs(prevY - y) > 0.25);
        const roundEnd = !hasTransitionEnd[sliceIndex]
          && (rowEndTrimPx[sliceIndex] ?? 0) < 0.01
          && (nextY == null || Math.abs(nextY - y) > 0.25);
        pushSegment(phaseId, meta.fill, lineRibbonPatchPath(actualStartX, actualEndX, y, PHASE_PIPE_HEIGHT_PX, roundStart, roundEnd), 'row-segment');
      }
      for (const rowMeta of rowMetas) {
        const leftTrimPx = rowEndTrimPx[rowMeta.sliceIndex] ?? 0;
        const rightTrimPx = rowStartTrimPx[rowMeta.sliceIndex + 1] ?? 0;
        const leftBand = rowMeta.leftBands.get(phaseId);
        const rightBand = rowMeta.rightBands.get(phaseId);
        const seamBand = rowMeta.seamBands.get(phaseId);
        if (!leftBand || !rightBand || !seamBand || (leftBand.thickness <= 0 && rightBand.thickness <= 0)) continue;

        const continuation = rowMeta.kind === 'continuation';
        const leftX = rowMeta.boundaryX - (dirSign * leftTrimPx);
        const rightX = rowMeta.boundaryX + (dirSign * rightTrimPx);
        const tangent = { x: dirSign, y: 0 };
        const controlSpan = rowMeta.compact
          ? Math.max(0.34, Math.min(rowMeta.spanPx * (continuation ? 1.08 : 0.92), rowMeta.spanPx * 1.05))
          : Math.max(0.4, Math.min(rowMeta.spanPx * (continuation ? 1.1 : 0.96), rowMeta.spanPx * 1.16));
        const seamX = rowMeta.boundaryX;
        const buildLeftHalf = (leftOffset: number, seamOffset: number) => {
          return cubicFromTangents(
            { x: leftX, y: row.centerY + leftOffset },
            tangent,
            { x: seamX, y: row.centerY + seamOffset },
            tangent,
            controlSpan
          );
        };
        const buildRightHalf = (seamOffset: number, rightOffset: number) => {
          return cubicFromTangents(
            { x: seamX, y: row.centerY + seamOffset },
            tangent,
            { x: rightX, y: row.centerY + rightOffset },
            tangent,
            controlSpan
          );
        };
        if (leftBand.thickness > 0 && rightBand.thickness > 0) {
          pushTransition(
            phaseId,
            meta.fill,
            ribbonPatchBetweenCurveChains(
              [buildLeftHalf(leftBand.top, seamBand.top), buildRightHalf(seamBand.top, rightBand.top)],
              [buildLeftHalf(leftBand.bottom, seamBand.bottom), buildRightHalf(seamBand.bottom, rightBand.bottom)]
            ),
            'row-transition-continue',
            true
          );
        } else if (leftBand.thickness > 0) {
          pushTransition(
            phaseId,
            meta.fill,
            ribbonPatchBetweenCurves(
              buildLeftHalf(leftBand.top, seamBand.top),
              buildLeftHalf(leftBand.bottom, seamBand.bottom)
            ),
            'row-transition-end'
          );
        } else if (rightBand.thickness > 0) {
          pushTransition(
            phaseId,
            meta.fill,
            ribbonPatchBetweenCurves(
              buildRightHalf(seamBand.top, rightBand.top),
              buildRightHalf(seamBand.bottom, rightBand.bottom)
            ),
            'row-transition-start'
          );
        }
      }
    }
  }

  return [...segmentFills, ...transitionUnderlays, ...transitionOverlays];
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
        </defs>
        <g v-for="path in phaseStrokePaths" :key="path.id">
          <path
            v-if="path.interactive"
            :ref="(el) => setPhasePathElement(path.phaseId, el)"
            :d="path.d"
            fill="none"
            stroke="transparent"
            :stroke-width="path.strokeWidth + 14"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="cursor-pointer"
            @mouseenter="showPhaseTooltip(path.phaseId, path.phaseTitle, $event.currentTarget as SVGPathElement)"
            @mouseleave="clearPhaseTooltip"
          />
        </g>

        <g v-for="path in phaseTransitionFillPaths" :key="path.id" pointer-events="none">
          <path
            :d="path.d"
            :fill="path.fill"
            :stroke="path.fill"
            stroke-width="0.8"
            stroke-linejoin="round"
            stroke-linecap="round"
            vector-effect="non-scaling-stroke"
            class="transition-opacity"
          />
        </g>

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
