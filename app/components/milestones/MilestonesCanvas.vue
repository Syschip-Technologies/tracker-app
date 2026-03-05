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

function elbowSweepFlag(dirSign: number, dy: number) {
  // dirSign: +1 (moving right), -1 (moving left)
  // dy > 0 means curve downwards.
  if (dirSign === 1) return dy > 0 ? 1 : 0;
  return dy > 0 ? 0 : 1;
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

function cubicPath(curve: CubicBezier) {
  return `M ${curve.p0.x} ${curve.p0.y} C ${curve.p1.x} ${curve.p1.y}, ${curve.p2.x} ${curve.p2.y}, ${curve.p3.x} ${curve.p3.y}`;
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
  const continuationOverlayPaths: PhaseStrokePath[] = [];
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
    const continuationOverlayParts: string[] = [];
    let activeRun = false;
    let carryStartX: number | null = null;
    let incomingTurnY: number | null = null;
    const appendCurveFraction = (curve: CubicBezier, startFraction: number, endFraction: number) => {
      const startT = cubicLengthFractions(curve, startFraction);
      const endT = cubicLengthFractions(curve, endFraction);
      const subcurve = cubicSubsegment(curve, startT, endT);
      if (!subcurve) return null;
      parts.push(cubicPath(subcurve));
      return subcurve.p3.y;
    };

    for (let rowIndex = 0; rowIndex < rowSlices.value.length; rowIndex += 1) {
      const { row, slices } = rowSlices.value[rowIndex]!;
      const dirSign = row.direction === 'ltr' ? 1 : -1;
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
      const turnIds = !isLastRow ? (turnPipeIdsByRowIndex.value.get(rowIndex) ?? [DEFAULT_PIPE_ID]) : [];
      const turnIndex = turnIds.indexOf(phaseId);
      const hasTurnArc = !isLastRow && turnIndex !== -1 && nextRow != null;

      // Sub-year phases can start/end entirely within the boundary year that lives in the first half of the arc.
      // If the phase is not active at the row end, the existing end-of-row arc logic never runs for it, which
      // leaves a visible "gap" where the default track is displaced but the phase stroke is missing.
      if (
        phaseId !== DEFAULT_PIPE_ID
        && turnYear
        && turnMidY != null
        && turnTickX != null
        && nextRow != null
        && slices.length > 0
      ) {
        const boundaryYearVisual = row.items[row.items.length - 1] ?? null;
        const turnYearVisual = turnYearVisualByRowIndex.value.get(rowIndex) ?? null;
        const lastSlice = slices[slices.length - 1]!;
        const phaseActiveAtRowEnd = phaseCenterYForSlice(row, lastSlice, phaseId) != null;

        if (!phaseActiveAtRowEnd && boundaryYearVisual && turnYearVisual) {
          const rowEdgeX = row.direction === 'ltr' ? flowEndX.value : flowStartX.value;
          const boundarySlices = [...boundaryYearVisual.slices].sort((left, right) => left.startMs - right.startMs);
          boundarySlices.forEach((boundarySlice) => {
            const beforeIds = pipeIdsForSlice(boundarySlice);
            const beforeIndex = beforeIds.indexOf(phaseId);
            if (beforeIndex === -1) return;
            const tickIds = beforeIds.length > 1 ? [...beforeIds].reverse() : beforeIds;
            const tickIndex = tickIds.indexOf(phaseId);
            if (tickIndex === -1) return;
            const beforeOffsets = pipeOffsets(beforeIds.length);
            const tickOffsets = pipeOffsets(tickIds.length);
            const startY = row.centerY + (beforeOffsets[beforeIndex] ?? 0);
            const tickY = turnMidY + (tickOffsets[tickIndex] ?? 0);
            const fractions = sliceFractionsWithinVisual(boundarySlice, boundaryYearVisual);
            const curve = firstHalfTurnCurve(rowEdgeX, startY, turnTickX, tickY);
            appendCurveFraction(curve, fractions.start, fractions.end);
          });
        }
      }

      // If a phase only exists inside the turn-year (arc) and does not appear on this row's straight slices,
      // we still need to paint it on the arc. Without this, the default track is displaced but the phase
      // stroke never renders, creating a visible "gap" on the curve.
      if (
        phaseId !== DEFAULT_PIPE_ID
        && turnYear
        && turnMidY != null
        && turnTickX != null
        && nextRow != null
      ) {
        const rowHasPhase = slices.some((slice) => phaseCenterYForSlice(row, slice, phaseId) != null);
        const turnYearVisual = turnYearVisualByRowIndex.value.get(rowIndex) ?? null;
        if (!rowHasPhase && turnYearVisual) {
          const rowEdgeX = row.direction === 'ltr' ? flowEndX.value : flowStartX.value;
          const incomingSlice = nextRowSlices?.[0] ?? null;
          let prevIds = incomingSlice ? pipeIdsForSlice(incomingSlice) : [DEFAULT_PIPE_ID];
          let renderedAny = false;

          for (const turnSlice of [...turnYearVisual.slices].sort((left, right) => left.startMs - right.startMs)) {
            const ids = turnSlice.activePhases.length > 0
              ? stablePhaseIdOrder(prevIds, turnSlice.activePhases)
              : [DEFAULT_PIPE_ID];
            prevIds = ids;
            const idx = ids.indexOf(phaseId);
            if (idx === -1) continue;

            const offsets = pipeOffsets(ids.length);
            const tickY = turnMidY + (offsets[idx] ?? 0);
            const rowStartY = nextRow.centerY + (offsets[idx] ?? 0);
            const fractions = sliceFractionsWithinVisual(turnSlice, turnYearVisual);
            const curve = secondHalfTurnCurve(turnTickX, tickY, rowEdgeX, rowStartY);
            const endY = appendCurveFraction(curve, fractions.start, fractions.end);
            renderedAny = renderedAny || endY != null;
          }

          if (renderedAny) {
            activeRun = false;
            incomingTurnY = null;
            carryStartX = null;
            continue;
          }
        }
      }

      carryStartX = null;

      for (let sliceIndex = 0; sliceIndex < slices.length; sliceIndex += 1) {
        const slice = slices[sliceIndex]!;
        const y = phaseCenterYForSlice(row, slice, phaseId);
        if (y == null) {
          activeRun = false;
          incomingTurnY = null;
          carryStartX = null;
          continue;
        }

        const xStart = row.direction === 'ltr' ? slice.left : slice.right;
        const xEnd = row.direction === 'ltr' ? slice.right : slice.left;
        let startX = carryStartX ?? xStart;
        carryStartX = null;

        if (!activeRun) {
          if (incomingTurnY != null) {
            parts.push(`M ${xStart} ${incomingTurnY}`);
            activeRun = true;
          } else {
            parts.push(`M ${startX} ${y}`);
            activeRun = true;
          }
        }

        if (incomingTurnY != null) {
          if (Math.abs(incomingTurnY - y) > 0.25) {
            const wIn = Math.max(6, Math.min(PHASE_PIPE_TRANSITION_PX, Math.abs(slice.right - slice.left) * 0.4));
            const targetX = xStart + (dirSign * (wIn / 2));
            const c1x = xStart + (dirSign * (wIn * 0.2));
            const c2x = xStart + (dirSign * (wIn * 0.6));
            parts.push(`C ${c1x} ${incomingTurnY}, ${c2x} ${y}, ${targetX} ${y}`);
            startX = targetX;
          } else {
            startX = xStart;
          }
          incomingTurnY = null;
        }

        const prevSlice = sliceIndex > 0 ? slices[sliceIndex - 1]! : null;
        const yPrev = prevSlice ? phaseCenterYForSlice(row, prevSlice, phaseId) : null;
        if (prevSlice && yPrev == null) {
          // Phase starts at this slice boundary. Draw a short elbow into the active lane
          // so starts/ends share the same transition language.
          const prevIds = pipeIdsForSlice(prevSlice);
          const currIds = pipeIdsForSlice(slice);
          const currIndex = currIds.indexOf(phaseId);
          if (currIndex !== -1) {
            const prevOffsets = pipeOffsets(prevIds.length);
            const sourceIndex = clampNumber(currIndex, 0, Math.max(0, prevOffsets.length - 1));
            const sourceY = row.centerY + (prevOffsets[sourceIndex] ?? 0);
            if (Math.abs(sourceY - y) > 0.25) {
              const boundaryX = xStart;
              const dyStart = y - sourceY;
              const rStart = Math.max(0.5, Math.min(Math.abs(dyStart), transitionWidthPx(prevSlice, slice)));
              const preAdj = boundaryX - (dirSign * rStart);
              const entryAdj = boundaryX + (dirSign * rStart);
              const sweepStart = elbowSweepFlag(dirSign, dyStart);
              parts.push(`L ${preAdj} ${sourceY}`);
              parts.push(`A ${rStart} ${rStart} 0 0 ${sweepStart} ${boundaryX} ${y}`);
              parts.push(`L ${entryAdj} ${y}`);
              startX = entryAdj;
            }
          }
        }

        parts.push(`L ${startX} ${y}`);

        const nextSlice = slices[sliceIndex + 1];
        const yNext = nextSlice ? phaseCenterYForSlice(row, nextSlice, phaseId) : null;
        const isLastSlice = sliceIndex === slices.length - 1;

        if (yNext != null && Math.abs(yNext - y) > 0.25) {
          const boundaryX = xEnd;
          const dy = yNext - y;
          const r = Math.max(0.5, Math.min(Math.abs(dy), transitionWidthPx(slice, nextSlice!)));
          const endAdj = boundaryX - (dirSign * r);
          const nextAdj = boundaryX + (dirSign * r);
          const sweep = elbowSweepFlag(dirSign, dy);
          parts.push(`L ${endAdj} ${y}`);
          parts.push(`A ${r} ${r} 0 0 ${sweep} ${boundaryX} ${yNext}`);
          parts.push(`L ${nextAdj} ${yNext}`);
          // Draw continuation elbows in a higher pass so connected phases stay visually on top.
          continuationOverlayParts.push(`M ${endAdj} ${y} A ${r} ${r} 0 0 ${sweep} ${boundaryX} ${yNext} L ${nextAdj} ${yNext}`);
          carryStartX = nextAdj;
          continue;
        }

        if (nextSlice && yNext == null) {
          // Phase ends at this slice boundary. Mirror the transition elbow on exit.
          const beforeIds = pipeIdsForSlice(slice);
          const afterIds = pipeIdsForSlice(nextSlice);
          const beforeIndex = beforeIds.indexOf(phaseId);
          if (beforeIndex !== -1) {
            const afterOffsets = pipeOffsets(afterIds.length);
            const targetIndex = clampNumber(beforeIndex, 0, Math.max(0, afterOffsets.length - 1));
            const targetY = row.centerY + (afterOffsets[targetIndex] ?? 0);
            if (Math.abs(targetY - y) > 0.25) {
              const boundaryX = xEnd;
              const dyEnd = targetY - y;
              const rEnd = Math.max(0.5, Math.min(Math.abs(dyEnd), transitionWidthPx(slice, nextSlice)));
              const endAdj = boundaryX - (dirSign * rEnd);
              const postAdj = boundaryX + (dirSign * rEnd);
              const sweepEnd = elbowSweepFlag(dirSign, dyEnd);
              parts.push(`L ${endAdj} ${y}`);
              parts.push(`A ${rEnd} ${rEnd} 0 0 ${sweepEnd} ${boundaryX} ${targetY}`);
              parts.push(`L ${postAdj} ${targetY}`);
              activeRun = false;
              incomingTurnY = null;
              carryStartX = null;
              continue;
            }
          }
        }

        if (isLastSlice && nextRow != null) {
          // The arc always connects into the next row's start edge. `rowSlices` is already ordered by flow direction,
          // so that incoming segment is always the first slice.
          const nextIncomingSlice = nextRowSlices?.[0] ?? null;
          parts.push(`L ${xEnd} ${y}`);
          const yTurnNext = nextIncomingSlice ? phaseCenterYForSlice(nextRow!, nextIncomingSlice, phaseId) : null;

          // Option 3: the curve midpoint is a dedicated year tick. Treat it as a boundary:
          // - phases in the "before" set occupy the first half (row edge -> tick)
          // - phases in the "after" set occupy the second half (tick -> next row edge)
          // This prevents phases from appearing partially on a half-turn due to canvas-size changes.
          if (turnYear && turnMidY != null && turnTickX != null) {
            const boundaryYearVisual = row.items[row.items.length - 1] ?? null;
            const turnYearVisual = turnYearVisualByRowIndex.value.get(rowIndex) ?? null;
            const rowEdgeX = row.direction === 'ltr' ? flowEndX.value : flowStartX.value;

            if (boundaryYearVisual && turnYearVisual) {
              let renderedBefore = false;
              const boundarySlices = [...boundaryYearVisual.slices].sort((left, right) => left.startMs - right.startMs);
              for (const boundarySlice of boundarySlices) {
                const beforeIds = pipeIdsForSlice(boundarySlice);
                const beforeIndex = beforeIds.indexOf(phaseId);
                if (beforeIndex === -1) continue;
                const tickIds = beforeIds.length > 1 ? [...beforeIds].reverse() : beforeIds;
                const tickIndex = tickIds.indexOf(phaseId);
                if (tickIndex === -1) continue;
                const beforeOffsets = pipeOffsets(beforeIds.length);
                const tickOffsets = pipeOffsets(tickIds.length);
                const startY = row.centerY + (beforeOffsets[beforeIndex] ?? 0);
                const tickY = turnMidY + (tickOffsets[tickIndex] ?? 0);
                const fractions = sliceFractionsWithinVisual(boundarySlice, boundaryYearVisual);
                const curve = firstHalfTurnCurve(rowEdgeX, startY, turnTickX, tickY);
                const endY = appendCurveFraction(curve, fractions.start, fractions.end);
                renderedBefore = renderedBefore || endY != null;
              }

              let renderedAfter = false;
              let afterEndY: number | null = null;
              let prevTurnIds = boundarySlices.length
                ? (() => {
                    const ids = pipeIdsForSlice(boundarySlices[boundarySlices.length - 1]!);
                    return ids.length > 1 ? [...ids].reverse() : ids;
                  })()
                : (nextIncomingSlice ? pipeIdsForSlice(nextIncomingSlice) : [DEFAULT_PIPE_ID]);

              for (const turnSlice of [...turnYearVisual.slices].sort((left, right) => left.startMs - right.startMs)) {
                const turnIds = turnSlice.activePhases.length > 0
                  ? stablePhaseIdOrder(prevTurnIds, turnSlice.activePhases)
                  : [DEFAULT_PIPE_ID];
                prevTurnIds = turnIds;
                const turnIndexLocal = turnIds.indexOf(phaseId);
                if (turnIndexLocal === -1) continue;

                const offsets = pipeOffsets(turnIds.length);
                const tickY = turnMidY + (offsets[turnIndexLocal] ?? 0);
                const rowStartY = yTurnNext ?? (nextRow.centerY + (offsets[turnIndexLocal] ?? 0));
                const fractions = sliceFractionsWithinVisual(turnSlice, turnYearVisual);
                const curve = secondHalfTurnCurve(turnTickX, tickY, rowEdgeX, rowStartY);
                const endY = appendCurveFraction(curve, fractions.start, fractions.end);
                if (endY != null) {
                  renderedAfter = true;
                  afterEndY = endY;
                }
              }

              incomingTurnY = renderedAfter ? (yTurnNext ?? afterEndY) : null;
              activeRun = renderedAfter;
              if (renderedBefore || renderedAfter) continue;
            }

            const beforeIds = pipeIdsForSlice(slice);
            const afterIds = nextIncomingSlice ? pipeIdsForSlice(nextIncomingSlice) : [DEFAULT_PIPE_ID];
            const beforeIndex = beforeIds.indexOf(phaseId);
            const afterIndex = afterIds.indexOf(phaseId);
            const hasBefore = beforeIndex !== -1;
            const hasAfter = afterIndex !== -1 && yTurnNext != null;
            const beforeOffsets = pipeOffsets(beforeIds.length);
            const afterOffsets = pipeOffsets(afterIds.length);
            const yTickBefore = hasBefore ? (turnMidY + (beforeOffsets[beforeIndex] ?? 0)) : null;
            const yTickAfter = hasAfter ? (turnMidY + (afterOffsets[afterIndex] ?? 0)) : null;

            // If a phase continues across the arc tick, converge onto the "after" lane at the tick
            // so the tick itself doesn't get a separate vertical connector segment.
            const yTickJoin = hasAfter ? yTickAfter : yTickBefore;

            if (hasBefore && yTickJoin != null) {
              const dx = turnTickX - xEnd;
              const dy = yTickJoin - y;
              const c1x = xEnd + (dx * TURN_BEZIER_K);
              const c2y = yTickJoin - (dy * TURN_BEZIER_K);
              parts.push(`C ${c1x} ${y}, ${turnTickX} ${c2y}, ${turnTickX} ${yTickJoin}`);
            }

            if (hasAfter && yTickAfter != null) {
              const yStartAtTick = hasBefore ? (yTickJoin ?? yTickAfter) : yTickAfter;
              const dx2 = xEnd - turnTickX;
              const dy2 = yTurnNext! - yStartAtTick;
              const c1y = yStartAtTick + (dy2 * TURN_BEZIER_K);
              const c2x = xEnd - (dx2 * TURN_BEZIER_K);
              parts.push(`C ${turnTickX} ${c1y}, ${c2x} ${yTurnNext}, ${xEnd} ${yTurnNext}`);
              incomingTurnY = yTurnNext;
              activeRun = true;
            } else {
              incomingTurnY = null;
              activeRun = false;
            }
            continue;
          }

          // Fallback: original full-turn arc.
          if (yTurnNext == null) {
            incomingTurnY = null;
            activeRun = false;
            continue;
          }
          const sweep = row.direction === 'ltr' ? 1 : 0;
          const turnRadius = Math.abs(yTurnNext - y) / 2;
          parts.push(`A ${turnRadius} ${turnRadius} 0 0 ${sweep} ${xEnd} ${yTurnNext}`);
          incomingTurnY = yTurnNext;
          activeRun = true;
          continue;
        }

        parts.push(`L ${xEnd} ${y}`);
      }

      if (hasTurnArc && slices.length > 0) {
        const endSlice = slices[slices.length - 1]!;
        const yAtEnd = phaseCenterYForSlice(row, endSlice, phaseId);
        if (yAtEnd == null) {
          const offsets = pipeOffsets(turnIds.length);
          const yTurnRow = row.centerY + (offsets[turnIndex] ?? 0);
          const yTurnNext = nextRow!.centerY + (offsets[turnIndex] ?? 0);
          const xEnd = row.direction === 'ltr' ? endSlice.right : endSlice.left;
          const nextFirstItem = nextRow!.items[0] ?? null;
          const nextIncomingSlice = nextFirstItem
            ? nextFirstItem.slices[0]
            : null;
          const yTurnNextActual = nextIncomingSlice ? phaseCenterYForSlice(nextRow!, nextIncomingSlice, phaseId) : null;

          if (!turnYear || turnMidY == null || turnTickX == null || yTurnNextActual == null) {
            parts.push(`M ${xEnd} ${yTurnRow}`);
            const sweep = row.direction === 'ltr' ? 1 : 0;
            parts.push(`A ${TURN_RADIUS_PX} ${TURN_RADIUS_PX} 0 0 ${sweep} ${xEnd} ${yTurnNext}`);
            incomingTurnY = yTurnNext;
            activeRun = true;
          } else {
            const boundaryYearVisual = row.items[row.items.length - 1] ?? null;
            const turnYearVisual = turnYearVisualByRowIndex.value.get(rowIndex) ?? null;
            const rowEdgeX = row.direction === 'ltr' ? flowEndX.value : flowStartX.value;
            if (boundaryYearVisual && turnYearVisual) {
              let renderedBefore = false;
              const boundarySlices = [...boundaryYearVisual.slices].sort((left, right) => left.startMs - right.startMs);
              for (const boundarySlice of boundarySlices) {
                const beforeIds = pipeIdsForSlice(boundarySlice);
                const beforeIndex = beforeIds.indexOf(phaseId);
                if (beforeIndex === -1) continue;
                const tickIds = beforeIds.length > 1 ? [...beforeIds].reverse() : beforeIds;
                const tickIndex = tickIds.indexOf(phaseId);
                if (tickIndex === -1) continue;
                const beforeOffsets = pipeOffsets(beforeIds.length);
                const tickOffsets = pipeOffsets(tickIds.length);
                const startY = row.centerY + (beforeOffsets[beforeIndex] ?? 0);
                const tickY = turnMidY + (tickOffsets[tickIndex] ?? 0);
                const fractions = sliceFractionsWithinVisual(boundarySlice, boundaryYearVisual);
                const curve = firstHalfTurnCurve(rowEdgeX, startY, turnTickX, tickY);
                const endY = appendCurveFraction(curve, fractions.start, fractions.end);
                renderedBefore = renderedBefore || endY != null;
              }

              let renderedAfter = false;
              let prevTurnIds = boundarySlices.length
                ? (() => {
                    const ids = pipeIdsForSlice(boundarySlices[boundarySlices.length - 1]!);
                    return ids.length > 1 ? [...ids].reverse() : ids;
                  })()
                : (nextIncomingSlice ? pipeIdsForSlice(nextIncomingSlice) : [DEFAULT_PIPE_ID]);

              for (const turnSlice of [...turnYearVisual.slices].sort((left, right) => left.startMs - right.startMs)) {
                const turnIdsLocal = turnSlice.activePhases.length > 0
                  ? stablePhaseIdOrder(prevTurnIds, turnSlice.activePhases)
                  : [DEFAULT_PIPE_ID];
                prevTurnIds = turnIdsLocal;
                const turnIndexLocal = turnIdsLocal.indexOf(phaseId);
                if (turnIndexLocal === -1) continue;

                const turnOffsets = pipeOffsets(turnIdsLocal.length);
                const tickY = turnMidY + (turnOffsets[turnIndexLocal] ?? 0);
                const rowStartY = yTurnNextActual ?? (nextRow.centerY + (turnOffsets[turnIndexLocal] ?? 0));
                const fractions = sliceFractionsWithinVisual(turnSlice, turnYearVisual);
                const curve = secondHalfTurnCurve(turnTickX, tickY, rowEdgeX, rowStartY);
                const endY = appendCurveFraction(curve, fractions.start, fractions.end);
                renderedAfter = renderedAfter || endY != null;
              }

              incomingTurnY = renderedAfter ? yTurnNextActual : null;
              activeRun = renderedAfter;
              if (renderedBefore || renderedAfter) continue;
            }

            // Phase is not active in the row, but is active after the turn-year tick.
            // Start at the tick and render only the second half of the turn.
            const afterIds = nextIncomingSlice ? pipeIdsForSlice(nextIncomingSlice) : [DEFAULT_PIPE_ID];
            const afterIndex = afterIds.indexOf(phaseId);
            if (afterIndex !== -1) {
              const afterOffsets = pipeOffsets(afterIds.length);
              const yTickAfter = turnMidY + (afterOffsets[afterIndex] ?? 0);
              parts.push(`M ${turnTickX} ${yTickAfter}`);

              const dx2 = xEnd - turnTickX;
              const dy2 = yTurnNextActual - yTickAfter;
              const c1y = yTickAfter + (dy2 * TURN_BEZIER_K);
              const c2x = xEnd - (dx2 * TURN_BEZIER_K);
              parts.push(`C ${turnTickX} ${c1y}, ${c2x} ${yTurnNextActual}, ${xEnd} ${yTurnNextActual}`);
              incomingTurnY = yTurnNextActual;
              activeRun = true;
            } else {
              incomingTurnY = null;
              activeRun = false;
            }
          }
        }
      }

      if (!hasTurnArc) incomingTurnY = null;
    }

    const d = parts.join(' ');
    if (!d) return { base: null, continuationOverlay: null };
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
    const overlayD = continuationOverlayParts.join(' ');
    const continuationOverlay = overlayD
      ? ({
          id: `phase-${phaseId}-continuation-overlay`,
          phaseId,
          phaseTitle,
          d: overlayD,
          stroke,
          strokeWidth: PHASE_PIPE_HEIGHT_PX,
          interactive: false,
          tooltipX: 0,
          tooltipY: 0
        } satisfies PhaseStrokePath)
      : null;
    return { base, continuationOverlay };
  };

  paintList.forEach((meta) => {
    const built = buildPathForPhase(meta.id, meta.title, meta.stroke, meta.interactive);
    if (built.base) basePaths.push(built.base);
    if (built.continuationOverlay && meta.id !== DEFAULT_PIPE_ID) {
      continuationOverlayPaths.push(built.continuationOverlay);
    }
  });

  return [...basePaths, ...continuationOverlayPaths];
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
            :d="path.d"
            fill="none"
            :stroke="path.stroke"
            :stroke-width="path.strokeWidth"
            stroke-linecap="butt"
            stroke-linejoin="round"
            pointer-events="none"
            class="transition-opacity"
          />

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
