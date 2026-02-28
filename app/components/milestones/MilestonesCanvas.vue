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

type TimelineYearState = 'A' | 'C';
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
type MonthEventPill = {
  id: string;
  event: MilestoneEvent;
  x: number;
  localX: number;
  y: number;
  localY: number;
  side: 'above' | 'below';
};
type PhaseSignpost = {
  id: string;
  phase: MilestonePhase;
  month: number;
  kind: 'start' | 'end';
  side: 'above' | 'below';
  label: string;
  x: number;
  localX: number;
  y: number;
  localY: number;
  anchorY: number;
  stripeColor: string;
};
type TimelineMonth = {
  month: number;
  key: string;
  x: number;
  localX: number;
  left: number;
  localLeft: number;
  width: number;
  displayIndex: number;
  tickTop: number;
  tickBottom: number;
  lineTop: number;
  lineHeight: number;
  dotY: number;
  dotTop: number;
  pinY: number;
  activePhases: MilestonePhase[];
  pills: MonthEventPill[];
};
type YearDraft = {
  yearData: TimelineYear;
  state: TimelineYearState;
  events: MilestoneEvent[];
  boundaries: PhaseBoundary[];
  monthPhases: Map<number, MilestonePhase[]>;
  width: number;
  height: number;
};
type YearVisual = {
  yearData: TimelineYear;
  state: TimelineYearState;
  rowIndex: number;
  direction: 'ltr' | 'rtl';
  events: MilestoneEvent[];
  boundaries: PhaseBoundary[];
  monthPhases: Map<number, MilestonePhase[]>;
  xStart: number;
  xEnd: number;
  centerX: number;
  markerLocalX: number;
  width: number;
  height: number;
  top: number;
  contentLeft: number;
  contentWidth: number;
  yearChipText: string;
  months: TimelineMonth[];
  signposts: PhaseSignpost[];
};
type PackedRow = {
  id: string;
  rowIndex: number;
  direction: 'ltr' | 'rtl';
  top: number;
  height: number;
  centerY: number;
  items: YearVisual[];
};
type StripeRect = {
  id: string;
  phaseId: string;
  year: number;
  month: number;
  fill: string;
  left: number;
  width: number;
  top: number;
  height: number;
};
type StripeTransition = {
  id: string;
  phaseId: string;
  fill: string;
  d: string;
};
type StripeAnchor = {
  x: number;
  y: number;
};

const COLS = 12;
const GUTTER_PX = 50;
const RIBBON_PX = 20;
const RIBBON_GAP_PX = 2;
const EMPTY_SEGMENT_PX = 96;
const ITEM_GAP_PX = 10;
const ROW_EMPTY_PX = 44;
const ROW_EXPANDED_PX = 118;
const ROW_GAP_PX = 14;
const EXPANDED_NODE_MIN_PX = 340;
const EXPANDED_NODE_MAX_PX = 470;
const MARKER_EDGE_INSET_PX = 18;
const MONTH_LEAD_PX = 22;
const MONTH_TRAIL_PX = 16;
const TURN_RADIUS_PX = 18;
const LABEL_SPREAD_PX = 60;
const STATE_C_RAIL_HEIGHT_PX = 42;
const STATE_C_RAIL_INSET_PX = 5;
const MAX_LIFESPAN_YEARS = 120;

const viewportEl = ref<HTMLElement | null>(null);
const innerEl = ref<HTMLElement | null>(null);
const currentYearEl = ref<HTMLElement | null>(null);
const canvasWidthPx = ref(0);
const didAutoScrollToCurrentRow = ref(false);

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

const birthDt = computed(() => parseDateKeyToUTC(props.birthDate));
const birthYear = computed(() => birthDt.value.getUTCFullYear());
const birthMonth = computed(() => birthDt.value.getUTCMonth() + 1);

const lifespanYearsClamped = computed(() => {
  return Math.max(1, Math.min(MAX_LIFESPAN_YEARS, Math.round(props.lifespanYears || 80)));
});

const endDateKey = computed(() => {
  const next = new Date(birthDt.value.getTime());
  next.setUTCFullYear(next.getUTCFullYear() + lifespanYearsClamped.value);
  return utcDateToDateKey(next);
});
const endDt = computed(() => parseDateKeyToUTC(endDateKey.value));
const endYear = computed(() => endDt.value.getUTCFullYear());
const endMonth = computed(() => endDt.value.getUTCMonth() + 1);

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

const trackWidthPx = computed(() => {
  const available = canvasWidthPx.value > 0 ? canvasWidthPx.value - (GUTTER_PX * 2) : 920;
  return Math.max(720, available);
});
const frameWidthPx = computed(() => trackWidthPx.value + (GUTTER_PX * 2));
const ribbonLeftX = computed(() => GUTTER_PX);
const ribbonRightX = computed(() => frameWidthPx.value - GUTTER_PX);

const monthStartDateKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}-01`;
const monthEndDateKey = (year: number, month: number) => {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
};
const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;
const clampNumber = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const withCacheVersion = (url: string, version: string) => {
  if (!version) return url;
  const tag = encodeURIComponent(version);
  return url.includes('?') ? `${url}&v=${tag}` : `${url}?v=${tag}`;
};

const monthShortFormatter = new Intl.DateTimeFormat(undefined, { month: 'short' });
const monthLongFormatter = new Intl.DateTimeFormat(undefined, { month: 'long' });
const formatMonthShort = (year: number, month: number) => monthShortFormatter.format(new Date(Date.UTC(year, month - 1, 1)));
const formatMonthLong = (year: number, month: number) => monthLongFormatter.format(new Date(Date.UTC(year, month - 1, 1)));

const phaseSort = (left: MilestonePhase, right: MilestonePhase) => {
  if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
  if (left.startDate !== right.startDate) return left.startDate.localeCompare(right.startDate);
  return left.title.localeCompare(right.title);
};

const eventSort = (left: MilestoneEvent, right: MilestoneEvent) => {
  if (left.eventDate !== right.eventDate) return left.eventDate.localeCompare(right.eventDate);
  return left.title.localeCompare(right.title);
};

const rowEventMap = computed(() => {
  const map = new Map<number, MilestoneEvent[]>();
  for (const event of props.events ?? []) {
    const dt = parseDateKeyToUTC(event.eventDate);
    const year = dt.getUTCFullYear();
    const list = map.get(year) ?? [];
    list.push(event);
    map.set(year, list);
  }
  for (const list of map.values()) {
    list.sort(eventSort);
  }
  return map;
});

const rowBoundaryMap = computed(() => {
  const map = new Map<number, PhaseBoundary[]>();
  for (const phase of props.phases ?? []) {
    const startDt = parseDateKeyToUTC(phase.startDate);
    const endDt = phase.endDate ? parseDateKeyToUTC(phase.endDate) : null;

    const startYearLocal = startDt.getUTCFullYear();
    const startMonthLocal = startDt.getUTCMonth() + 1;
    const startList = map.get(startYearLocal) ?? [];
    startList.push({ phase, kind: 'start', month: startMonthLocal });
    map.set(startYearLocal, startList);

    if (endDt) {
      const endYearLocal = endDt.getUTCFullYear();
      const endMonthLocal = endDt.getUTCMonth() + 1;
      const endList = map.get(endYearLocal) ?? [];
      endList.push({ phase, kind: 'end', month: endMonthLocal });
      map.set(endYearLocal, endList);
    }
  }

  for (const list of map.values()) {
    list.sort((left, right) => {
      if (left.month !== right.month) return left.month - right.month;
      const phaseOrder = phaseSort(left.phase, right.phase);
      if (phaseOrder !== 0) return phaseOrder;
      return left.kind.localeCompare(right.kind);
    });
  }

  return map;
});

const rowPhaseMap = computed(() => {
  const yearMap = new Map<number, Map<number, MilestonePhase[]>>();
  for (const yearData of years.value) {
    const monthMap = new Map<number, MilestonePhase[]>();
    for (let month = 1; month <= COLS; month += 1) {
      const startKey = monthStartDateKey(yearData.year, month);
      const endKey = monthEndDateKey(yearData.year, month);
      const active = [...(props.phases ?? [])]
        .filter((phase) => phase.startDate <= endKey && (phase.endDate ?? endDateKey.value) >= startKey)
        .sort(phaseSort)
        .slice(0, 3);
      if (active.length) monthMap.set(month, active);
    }
    yearMap.set(yearData.year, monthMap);
  }
  return yearMap;
});

const expandedWidthFor = (events: MilestoneEvent[], boundaries: PhaseBoundary[], monthPhases: Map<number, MilestonePhase[]>) => {
  const activeMonths = monthPhases.size;
  const densityScore = (events.length * 22) + (boundaries.length * 16) + (activeMonths * 5);
  const target = 356 + densityScore;
  const maxWidth = Math.min(EXPANDED_NODE_MAX_PX, trackWidthPx.value - 32);
  return clampNumber(target, EXPANDED_NODE_MIN_PX, Math.max(EXPANDED_NODE_MIN_PX, maxWidth));
};

const yearDrafts = computed<YearDraft[]>(() => {
  return years.value.map((yearData) => {
    const events = [...(rowEventMap.value.get(yearData.year) ?? [])];
    const boundaries = [...(rowBoundaryMap.value.get(yearData.year) ?? [])];
    const monthPhases = new Map(rowPhaseMap.value.get(yearData.year) ?? []);
    const state: TimelineYearState = events.length === 0 && monthPhases.size === 0 ? 'A' : 'C';
    return {
      yearData,
      state,
      events,
      boundaries,
      monthPhases,
      width: state === 'A' ? EMPTY_SEGMENT_PX : expandedWidthFor(events, boundaries, monthPhases),
      height: state === 'A' ? ROW_EMPTY_PX : ROW_EXPANDED_PX - 8
    };
  });
});

const packedRows = computed<PackedRow[]>(() => {
  const rowBuckets: Array<{ items: YearDraft[]; usedWidth: number; height: number }> = [];
  let current: { items: YearDraft[]; usedWidth: number; height: number } = {
    items: [],
    usedWidth: 0,
    height: ROW_EMPTY_PX
  };

  for (const draft of yearDrafts.value) {
    const required = current.items.length === 0 ? draft.width : draft.width + ITEM_GAP_PX;
    if (current.items.length > 0 && current.usedWidth + required > trackWidthPx.value) {
      rowBuckets.push(current);
      current = {
        items: [],
        usedWidth: 0,
        height: ROW_EMPTY_PX
      };
    }

    current.items.push(draft);
    current.usedWidth += required;
    current.height = Math.max(current.height, draft.state === 'C' ? ROW_EXPANDED_PX : ROW_EMPTY_PX);
  }

  if (current.items.length) rowBuckets.push(current);

  let top = 0;
  return rowBuckets.map((bucket, rowIndex) => {
    const direction: PackedRow['direction'] = rowIndex % 2 === 0 ? 'ltr' : 'rtl';
    const centerY = top + (bucket.height / 2);
    const items: YearVisual[] = [];
    const extraWidth = Math.max(0, trackWidthPx.value - bucket.usedWidth);
    const rowGap = bucket.items.length > 1 ? ITEM_GAP_PX + (extraWidth / (bucket.items.length - 1)) : 0;
    let cursor = direction === 'ltr' ? ribbonLeftX.value : ribbonRightX.value;

    for (const draft of bucket.items) {
      const xStart = direction === 'ltr' ? cursor : cursor - draft.width;
      const xEnd = direction === 'ltr' ? cursor + draft.width : cursor;
      cursor = direction === 'ltr' ? xEnd + rowGap : xStart - rowGap;

      const itemTop = top + ((bucket.height - draft.height) / 2);
      const centerX = xStart + (draft.width / 2);
      const markerLocalX = direction === 'ltr' ? MARKER_EDGE_INSET_PX : draft.width - MARKER_EDGE_INSET_PX;
      const contentLeft = xStart + (direction === 'ltr' ? markerLocalX + MONTH_LEAD_PX : MONTH_TRAIL_PX);
      const contentWidth = Math.max(0, draft.width - MARKER_EDGE_INSET_PX - MONTH_LEAD_PX - MONTH_TRAIL_PX);
      const ribbonTop = centerY - (RIBBON_PX / 2);
      const tickTop = ribbonTop;
      const tickBottom = ribbonTop + RIBBON_PX;
      const monthWidth = draft.state === 'C' ? contentWidth / COLS : 0;
      const eventMonthBuckets = new Map<number, MilestoneEvent[]>();

      for (const event of draft.events) {
        const month = parseDateKeyToUTC(event.eventDate).getUTCMonth() + 1;
        const list = eventMonthBuckets.get(month) ?? [];
        list.push(event);
        eventMonthBuckets.set(month, list);
      }

      const denseLayout = Array.from(eventMonthBuckets.values()).some((items) => items.length > 1) || draft.events.length >= 5;
      const months: TimelineMonth[] = draft.state === 'C'
        ? Array.from({ length: COLS }, (_unused, index) => {
          const month = index + 1;
          const displayIndex = direction === 'ltr' ? index : (COLS - 1 - index);
          const left = contentLeft + (displayIndex * monthWidth);
          const x = left + (monthWidth / 2);
          const monthEvents = [...(eventMonthBuckets.get(month) ?? [])].sort(eventSort);
          const pills = monthEvents.map((event, itemIndex) => {
            const spread = monthEvents.length <= 1 ? 0 : ((itemIndex - ((monthEvents.length - 1) / 2)) * LABEL_SPREAD_PX);
            const side = denseLayout && itemIndex % 2 === 1 ? 'above' : 'below';
            const pillX = clampNumber(x + spread, contentLeft + 26, xStart + draft.width - 26);
            const pillY = centerY + (side === 'above' ? -34 - (Math.floor(itemIndex / 2) * 24) : 34 + (Math.floor(itemIndex / 2) * 24));
            return {
              id: `${event.id}-${month}-${itemIndex}`,
              event,
              x: pillX,
              localX: pillX - xStart,
              y: pillY,
              localY: pillY - itemTop,
              side
            } satisfies MonthEventPill;
          });

          return {
            month,
            key: monthKey(draft.yearData.year, month),
            x,
            localX: x - xStart,
            left,
            localLeft: left - xStart,
            width: monthWidth,
            displayIndex,
            tickTop,
            tickBottom,
            lineTop: tickTop - itemTop,
            lineHeight: RIBBON_PX,
            dotY: tickTop - 6,
            dotTop: tickTop - itemTop - 6,
            pinY: tickTop - 6,
            activePhases: [...(draft.monthPhases.get(month) ?? [])],
            pills
          } satisfies TimelineMonth;
        })
        : [];

      const monthLookup = new Map<number, TimelineMonth>(months.map((month) => [month.month, month]));
      const signpostStacks = new Map<string, number>();
      const signposts = draft.boundaries.map((boundary) => {
        const month = monthLookup.get(boundary.month);
        const anchorX = month?.x ?? centerX;
        const stackKey = `${boundary.month}:${boundary.kind}`;
        const stackIndex = signpostStacks.get(stackKey) ?? 0;
        signpostStacks.set(stackKey, stackIndex + 1);
        const side = boundary.kind === 'start' ? 'above' : 'below';
        const signpostY = centerY + (side === 'above' ? -56 - (stackIndex * 22) : 56 + (stackIndex * 22));
        return {
          id: `${boundary.phase.id}-${boundary.kind}-${draft.yearData.year}-${boundary.month}`,
          phase: boundary.phase,
          month: boundary.month,
          kind: boundary.kind,
          side,
          label: `${boundary.kind === 'start' ? 'Start' : 'End'} of ${boundary.phase.title}`,
          x: anchorX,
          localX: anchorX - xStart,
          y: signpostY,
          localY: signpostY - itemTop,
          anchorY: (month?.pinY ?? tickTop) + (side === 'above' ? -1 : 1),
          stripeColor: phaseColorValue(boundary.phase.colorKey)
        } satisfies PhaseSignpost;
      });

      items.push({
        yearData: draft.yearData,
        state: draft.state,
        rowIndex,
        direction,
        events: draft.events,
        boundaries: draft.boundaries,
        monthPhases: draft.monthPhases,
        xStart,
        xEnd,
        centerX,
        markerLocalX,
        width: draft.width,
        height: draft.height,
        top: itemTop,
        contentLeft,
        contentWidth,
        yearChipText: `${draft.yearData.year} • Age ${draft.yearData.year - birthYear.value}`,
        months,
        signposts
      });
    }

    const row: PackedRow = {
      id: `packed-row-${rowIndex}`,
      rowIndex,
      direction,
      top,
      height: bucket.height,
      centerY,
      items
    };
    top += bucket.height + ROW_GAP_PX;
    return row;
  });
});

const yearVisuals = computed(() => packedRows.value.flatMap((row) => row.items));
const canvasHeightPx = computed(() => {
  if (!packedRows.value.length) return 0;
  const lastRow = packedRows.value[packedRows.value.length - 1]!;
  return Math.ceil(lastRow.top + lastRow.height);
});

const colorCssVar = (key: string | null | undefined) => {
  const safe = (key || 'neutral').toLowerCase().replace(/[^a-z0-9-]/g, '');
  return `--ui-color-${safe}-500`;
};

function phaseColorValue(colorKey: string | null | undefined) {
  return `var(${colorCssVar(colorKey)}, var(--ui-color-neutral-500))`;
}

const phaseFill = (phase: MilestonePhase) => `color-mix(in srgb, ${phaseColorValue(phase.colorKey)} 86%, white 14%)`;
const phaseMutedFill = (phase: MilestonePhase) => `color-mix(in srgb, ${phaseColorValue(phase.colorKey)} 64%, white 36%)`;

const phaseStripeRects = computed<StripeRect[]>(() => {
  const rects: StripeRect[] = [];

  for (const visual of yearVisuals.value) {
    if (visual.state !== 'C') continue;
    for (const month of visual.months) {
      const activePhases = month.activePhases;
      if (!activePhases.length) continue;
      const totalGap = RIBBON_GAP_PX * Math.max(0, activePhases.length - 1);
      const bandHeight = (RIBBON_PX - totalGap) / activePhases.length;
      activePhases.forEach((phase, index) => {
        rects.push({
          id: `${phase.id}-${visual.yearData.year}-${month.month}-rect-${index}`,
          phaseId: phase.id,
          year: visual.yearData.year,
          month: month.month,
          fill: props.hoveredPhaseId && props.hoveredPhaseId !== phase.id ? phaseMutedFill(phase) : phaseFill(phase),
          left: month.left,
          width: month.width,
          top: month.tickTop + (index * (bandHeight + RIBBON_GAP_PX)),
          height: bandHeight
        });
      });
    }
  }

  return rects;
});

const phaseStripeTransitions = computed<StripeTransition[]>(() => {
  const transitions: StripeTransition[] = [];
  const rectMap = new Map<string, StripeRect>();
  for (const rect of phaseStripeRects.value) {
    rectMap.set(`${rect.phaseId}:${rect.year}:${rect.month}`, rect);
  }

  for (const visual of yearVisuals.value) {
    if (visual.state !== 'C') continue;
    const orderedMonths = [...visual.months].sort((left, right) => left.displayIndex - right.displayIndex);
    for (const phase of props.phases ?? []) {
      for (let index = 0; index < orderedMonths.length - 1; index += 1) {
        const current = orderedMonths[index]!;
        const next = orderedMonths[index + 1]!;
        const currentRect = rectMap.get(`${phase.id}:${visual.yearData.year}:${current.month}`);
        const nextRect = rectMap.get(`${phase.id}:${visual.yearData.year}:${next.month}`);
        if (!currentRect || !nextRect) continue;

        const currentRight = currentRect.left + currentRect.width;
        const nextLeft = nextRect.left;
        const smoothing = Math.min(12, Math.abs(nextLeft - currentRight) * 0.45);
        transitions.push({
          id: `${phase.id}-${visual.yearData.year}-${current.month}-${next.month}-transition`,
          phaseId: phase.id,
          fill: props.hoveredPhaseId && props.hoveredPhaseId !== phase.id ? phaseMutedFill(phase) : phaseFill(phase),
          d: [
            `M ${currentRight - smoothing} ${currentRect.top}`,
            `C ${currentRight - (smoothing * 0.35)} ${currentRect.top}, ${nextLeft + (smoothing * 0.35)} ${nextRect.top}, ${nextLeft + smoothing} ${nextRect.top}`,
            `L ${nextLeft + smoothing} ${nextRect.top + nextRect.height}`,
            `C ${nextLeft + (smoothing * 0.35)} ${nextRect.top + nextRect.height}, ${currentRight - (smoothing * 0.35)} ${currentRect.top + currentRect.height}, ${currentRight - smoothing} ${currentRect.top + currentRect.height}`,
            'Z'
          ].join(' ')
        });
      }
    }
  }

  return transitions;
});

const stripeAnchorMap = computed(() => {
  const anchors = new Map<string, StripeAnchor>();
  for (const rect of phaseStripeRects.value) {
    anchors.set(`${rect.phaseId}:${rect.year}:${rect.month}`, {
      x: rect.left + (rect.width / 2),
      y: rect.top + (rect.height / 2)
    });
  }
  return anchors;
});

const signpostAnchorY = (visual: YearVisual, signpost: PhaseSignpost) => {
  return stripeAnchorMap.value.get(`${signpost.phase.id}:${visual.yearData.year}:${signpost.month}`)?.y ?? signpost.anchorY;
};

const pipePathD = computed(() => {
  if (!packedRows.value.length) return '';

  const parts: string[] = [];
  packedRows.value.forEach((row, index) => {
    if (index === 0) {
      parts.push(`M ${row.direction === 'ltr' ? ribbonLeftX.value : ribbonRightX.value} ${row.centerY}`);
    }

    if (row.direction === 'ltr') {
      parts.push(`L ${ribbonRightX.value} ${row.centerY}`);
    } else {
      parts.push(`L ${ribbonLeftX.value} ${row.centerY}`);
    }

    const nextRow = packedRows.value[index + 1];
    if (!nextRow) {
      parts.push(`L ${row.direction === 'ltr' ? ribbonRightX.value : ribbonLeftX.value} ${row.centerY}`);
      return;
    }

    const radius = Math.max(TURN_RADIUS_PX, Math.round(Math.abs(nextRow.centerY - row.centerY) / 2));
    if (row.direction === 'ltr') {
      parts.push(`A ${radius} ${radius} 0 0 1 ${ribbonRightX.value} ${nextRow.centerY}`);
    } else {
      parts.push(`A ${radius} ${radius} 0 0 0 ${ribbonLeftX.value} ${nextRow.centerY}`);
    }
  });

  return parts.join(' ');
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
    // fall through to UTC fallback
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

const mediaHover = ref<{ eventId: string; x: number; y: number } | null>(null);
const mediaHoverPinned = ref(false);
const mediaHoverCache = ref<Record<string, { loading: boolean; error: string | null; items: MilestoneEventMediaItem[] }>>({});
let mediaHoverTimer: ReturnType<typeof setTimeout> | null = null;

function clearMediaHoverSoon() {
  if (!import.meta.client) return;
  if (mediaHoverTimer) clearTimeout(mediaHoverTimer);
  mediaHoverTimer = setTimeout(() => {
    if (!mediaHoverPinned.value) {
      mediaHover.value = null;
    }
  }, 120);
}

async function ensureEventMedia(eventId: string) {
  const existing = mediaHoverCache.value[eventId];
  if (existing && (existing.loading || existing.items.length || existing.error)) return;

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
    x: targetRect.left - containerRect.left + (targetRect.width / 2),
    y: targetRect.bottom - containerRect.top + 10
  };
  void ensureEventMedia(eventId);
}

const tooltipText = (visual: YearVisual) => `Year ${visual.yearData.year} • Age ${visual.yearData.year - birthYear.value}`;

const handleMonthCreate = (year: number, month: number) => {
  emit('select-month', {
    monthKey: monthKey(year, month),
    year,
    month,
    defaultEventDate: monthStartDateKey(year, month)
  });
};

const isHoveredMonth = (key: string) => key === props.hoveredMonthKey;
</script>

<template>
  <div ref="viewportEl" class="relative w-full overflow-hidden">
    <div ref="innerEl" class="relative mx-auto" :style="{ width: `${frameWidthPx}px`, height: `${canvasHeightPx}px` }">
      <svg class="absolute inset-0" :width="frameWidthPx" :height="canvasHeightPx">
        <defs>
          <linearGradient id="milestones-neutral-ribbon" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="color-mix(in srgb, var(--ui-bg) 86%, var(--ui-color-neutral-300) 14%)" />
            <stop offset="50%" stop-color="color-mix(in srgb, var(--ui-bg) 80%, var(--ui-color-neutral-300) 20%)" />
            <stop offset="100%" stop-color="color-mix(in srgb, var(--ui-bg) 84%, var(--ui-color-neutral-400) 16%)" />
          </linearGradient>
        </defs>
        <path
          :d="pipePathD"
          fill="none"
          stroke="url(#milestones-neutral-ribbon)"
          :stroke-width="RIBBON_PX"
          stroke-linecap="round"
          stroke-linejoin="round"
        />

        <path
          v-for="transition in phaseStripeTransitions"
          :key="transition.id"
          :d="transition.d"
          :fill="transition.fill"
        />

        <rect
          v-for="rect in phaseStripeRects"
          :key="rect.id"
          :x="rect.left"
          :y="rect.top"
          :width="rect.width"
          :height="rect.height"
          :fill="rect.fill"
          rx="999"
          ry="999"
        />
      </svg>

      <div
        v-for="visual in yearVisuals"
        :key="visual.yearData.id"
        :ref="(el) => setYearEl(visual, el)"
        class="absolute"
        :style="{
          left: `${visual.xStart}px`,
          top: `${visual.top}px`,
          width: `${visual.width}px`,
          height: `${visual.height}px`
        }"
      >
        <UTooltip v-if="visual.state === 'A'" :text="tooltipText(visual)" :content="{ side: 'top', sideOffset: 6 }">
          <button
            type="button"
            class="group absolute inset-0 rounded-full transition-colors hover:bg-default/30"
            :aria-label="tooltipText(visual)"
            @click="emit('create-event', monthStartDateKey(visual.yearData.year, visual.yearData.startMonth))"
          >
            <svg
              class="absolute top-1/2 h-7 w-4 -translate-x-1/2 -translate-y-1/2 overflow-visible"
              :style="{ left: `${visual.markerLocalX}px` }"
              viewBox="0 0 16 28"
              fill="none"
            >
              <path
                d="M8 3 V21 M8 21 L12.5 16.5"
                stroke="color-mix(in srgb, var(--ui-color-neutral-700) 85%, white 15%)"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </button>
        </UTooltip>

        <div
          v-else
          class="absolute inset-0"
        >
          <div
            class="pointer-events-none absolute rounded-full border backdrop-blur-sm"
            :style="{
              left: `${STATE_C_RAIL_INSET_PX}px`,
              right: `${STATE_C_RAIL_INSET_PX}px`,
              top: `${(visual.height / 2) - (STATE_C_RAIL_HEIGHT_PX / 2)}px`,
              height: `${STATE_C_RAIL_HEIGHT_PX}px`,
              borderColor: 'color-mix(in srgb, var(--ui-color-neutral-400) 42%, transparent)',
              background: 'color-mix(in srgb, var(--ui-bg) 82%, var(--ui-color-neutral-300) 18%)',
              boxShadow: '0 8px 16px -28px rgba(15, 23, 42, 0.38)'
            }"
          />

          <div
            class="pointer-events-none absolute top-1/2 z-10 -translate-x-1/2"
            :style="{ left: `${visual.markerLocalX}px`, transform: 'translate(-50%, calc(-50% - 22px))' }"
          >
            <div class="rounded-full border border-default/60 bg-default/94 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-muted shadow-sm">
              {{ visual.yearChipText }}
            </div>
          </div>

          <svg
            class="pointer-events-none absolute top-1/2 h-7 w-4 -translate-x-1/2 -translate-y-1/2 overflow-visible"
            :style="{ left: `${visual.markerLocalX}px` }"
            viewBox="0 0 16 28"
            fill="none"
          >
              <path
                d="M8 3 V21 M8 21 L12.5 16.5"
                stroke="color-mix(in srgb, var(--ui-color-neutral-700) 82%, white 18%)"
                stroke-width="1.7"
                stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>

          <template v-for="month in visual.months" :key="month.key">
            <button
              type="button"
              class="absolute bottom-0 rounded-2xl transition-colors hover:bg-default/28"
              :style="{
                left: `${month.localLeft}px`,
                top: '0px',
                width: `${month.width}px`,
                height: '100%'
              }"
              :aria-label="`${tooltipText(visual)} • ${formatMonthLong(visual.yearData.year, month.month)}`"
              @mouseenter="emit('hover-month', month.key)"
              @mouseleave="emit('hover-month', null)"
              @click="handleMonthCreate(visual.yearData.year, month.month)"
            >
              <span
                class="pointer-events-none absolute left-1/2 top-[18px] -translate-x-1/2 text-[9px] font-semibold uppercase tracking-[0.11em] text-muted"
              >
                {{ formatMonthShort(visual.yearData.year, month.month) }}
              </span>
            </button>

            <svg
              class="pointer-events-none absolute h-7 w-4 -translate-x-1/2 overflow-visible"
              :style="{
                left: `${month.localX}px`,
                top: `${month.lineTop - 4}px`
              }"
              viewBox="0 0 16 28"
              fill="none"
            >
              <path
                d="M8 3 V21 M8 21 L12.5 16.5"
                :stroke="isHoveredMonth(month.key) ? 'var(--ui-color-primary-500)' : 'color-mix(in srgb, var(--ui-color-neutral-600) 82%, white 18%)'"
                stroke-width="1.45"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>

            <span
              v-if="month.pills.length"
              class="pointer-events-none absolute left-1/2 h-2 w-2 -translate-x-1/2 rounded-full border border-default/80 bg-default"
              :style="{
                left: `${month.localX}px`,
                top: `${month.dotTop}px`
              }"
            />
          </template>

          <div class="pointer-events-none absolute inset-0">
            <svg class="absolute inset-0 h-full w-full overflow-visible">
              <g v-for="signpost in visual.signposts" :key="signpost.id">
                <line
                  :x1="signpost.localX"
                  :y1="signpostAnchorY(visual, signpost) - visual.top"
                  :x2="signpost.localX"
                  :y2="signpost.localY + (signpost.side === 'above' ? 15 : 1)"
                  stroke="color-mix(in srgb, var(--ui-color-neutral-500) 58%, white 42%)"
                  stroke-width="1.15"
                />
              </g>

              <g v-for="month in visual.months" :key="`${month.key}-events`">
                <template v-for="pill in month.pills" :key="pill.id">
                  <line
                    :x1="pill.localX"
                    :y1="month.dotTop + 8"
                    :x2="pill.localX"
                    :y2="pill.localY + (pill.side === 'above' ? 15 : -7)"
                    stroke="color-mix(in srgb, var(--ui-color-neutral-500) 56%, white 44%)"
                    stroke-width="1.15"
                  />
                </template>
              </g>
            </svg>
          </div>

          <button
            v-for="signpost in visual.signposts"
            :key="`${signpost.id}-button`"
            type="button"
            class="absolute max-w-[174px] -translate-x-1/2 rounded-full border bg-default/95 px-2.5 py-1 text-[11px] font-medium text-default shadow-sm"
            :class="signpost.side === 'above' ? '' : '-translate-y-1/2'"
            :style="{
              left: `${signpost.localX}px`,
              top: `${signpost.localY}px`,
              borderColor: signpost.stripeColor,
              opacity: props.hoveredPhaseId && props.hoveredPhaseId !== signpost.phase.id ? '0.72' : '1'
            }"
            @mouseenter="emit('hover-phase', signpost.phase.id); emit('hover-month', monthKey(visual.yearData.year, signpost.month))"
            @mouseleave="emit('hover-phase', null); emit('hover-month', null)"
            @click="emit('edit-phase', signpost.phase.id)"
          >
            <span class="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle" :style="{ background: signpost.stripeColor }" />
            <span class="align-middle">{{ signpost.label }}</span>
          </button>

          <template v-for="month in visual.months" :key="`${month.key}-pills`">
            <button
              v-for="pill in month.pills"
              :key="pill.id"
              type="button"
              class="absolute max-w-[132px] -translate-x-1/2 rounded-full border border-default/70 bg-default/96 px-2.5 py-1 text-left text-[13px] font-medium text-default shadow-sm"
              :class="pill.side === 'above' ? '-translate-y-full' : ''"
              :style="{
                left: `${pill.localX}px`,
                top: `${pill.localY}px`
              }"
              @mouseenter="showMediaHover($event, pill.event.id); emit('hover-month', month.key)"
              @mouseleave="clearMediaHoverSoon(); emit('hover-month', null)"
              @click="emit('edit-event', pill.event.id)"
            >
              <span class="block truncate">{{ getMilestoneEventLabel(pill.event) }}</span>
            </button>
          </template>
        </div>
      </div>

      <div
        v-if="mediaHover"
        class="absolute z-40"
        :style="{ left: `${mediaHover.x}px`, top: `${mediaHover.y}px` }"
        @mouseenter="mediaHoverPinned = true"
        @mouseleave="mediaHoverPinned = false; clearMediaHoverSoon()"
      >
        <div class="-translate-x-1/2 rounded-2xl border border-default/70 bg-default/96 p-3 shadow-lg backdrop-blur-sm">
          <div v-if="mediaHoverCache[mediaHover.eventId]?.loading" class="text-sm text-muted">Loading photos…</div>
          <div v-else-if="mediaHoverCache[mediaHover.eventId]?.error" class="text-sm text-error">
            {{ mediaHoverCache[mediaHover.eventId]?.error }}
          </div>
          <div v-else-if="(mediaHoverCache[mediaHover.eventId]?.items?.length ?? 0) === 0" class="text-sm text-muted">
            No photos attached.
          </div>
          <div v-else class="grid grid-cols-3 gap-2">
            <a
              v-for="item in mediaHoverCache[mediaHover.eventId]?.items ?? []"
              :key="item.id"
              :href="withCacheVersion(item.originalUrl, item.createdAt)"
              target="_blank"
              rel="noreferrer"
              class="block overflow-hidden rounded-xl border border-default"
            >
              <img
                :src="withCacheVersion(item.thumbUrl, item.createdAt)"
                alt=""
                class="h-20 w-20 object-cover"
                loading="lazy"
                decoding="async"
              >
            </a>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
