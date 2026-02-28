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
type YearRow = {
  id: string;
  rowIndex: number;
  year: number;
  direction: 'ltr' | 'rtl';
  startMonth: number;
  endMonth: number;
};
type MonthEventPill = {
  id: string;
  event: MilestoneEvent;
  x: number;
  y: number;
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
  y: number;
  anchorY: number;
};
type TimelineMonth = {
  month: number;
  key: string;
  x: number;
  displayCol: number;
  tickStartY: number;
  tickEndY: number;
  dotY: number;
  pinY: number;
  pills: MonthEventPill[];
};
type YearVisual = {
  row: YearRow;
  state: TimelineYearState;
  events: MilestoneEvent[];
  boundaries: Array<{ phase: MilestonePhase; kind: 'start' | 'end'; month: number }>;
  months: TimelineMonth[];
  signposts: PhaseSignpost[];
  yearCenterX: number;
  nodeWidth: number;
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
const GUTTER_PX = 64;
const RIBBON_PX = 28;
const RIBBON_GAP_PX = 2;
// Semantic zoom: most years should be compact; years with any activity expand.
const ROW_EMPTY_PX = 64;
const ROW_EXPANDED_PX = 176;
const ROW_GAP_PX = 10;
const EXPANDED_NODE_MAX_PX = 720;
const EXPANDED_NODE_MIN_PX = 520;
const EMPTY_NODE_PX = 76;
const MAX_LIFESPAN_YEARS = 120;

const viewportEl = ref<HTMLElement | null>(null);
const innerEl = ref<HTMLElement | null>(null);
const currentRowEl = ref<HTMLElement | null>(null);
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

const rows = computed<YearRow[]>(() => {
  const result: YearRow[] = [];
  for (let year = birthYear.value; year <= endYear.value; year += 1) {
    const startMonth = year === birthYear.value ? birthMonth.value : 1;
    const finishMonth = year === endYear.value ? endMonth.value : 12;
    const direction: YearRow['direction'] = result.length % 2 === 0 ? 'ltr' : 'rtl';
    result.push({
      id: `year-${year}`,
      rowIndex: result.length,
      year,
      direction,
      startMonth,
      endMonth: finishMonth
    });
  }
  return result;
});

const trackWidthPx = computed(() => {
  const available = canvasWidthPx.value > 0 ? canvasWidthPx.value - (GUTTER_PX * 2) : 900;
  return Math.max(640, available);
});
const frameWidthPx = computed(() => trackWidthPx.value + (GUTTER_PX * 2));
const monthWidthPx = computed(() => trackWidthPx.value / COLS);
const rowLayout = computed(() => {
  const layouts: Array<{ top: number; height: number; centerY: number }> = [];
  let cursor = 0;
  for (const row of rows.value) {
    const hasEvents = (rowEventMap.value.get(row.year)?.length ?? 0) > 0;
    const hasBoundaries = (rowBoundaryMap.value.get(row.year)?.length ?? 0) > 0;
    const height = (hasEvents || hasBoundaries) ? ROW_EXPANDED_PX : ROW_EMPTY_PX;
    layouts.push({ top: cursor, height, centerY: cursor + (height / 2) });
    cursor += height;
    if (row.rowIndex < rows.value.length - 1) cursor += ROW_GAP_PX;
  }
  return layouts;
});
const canvasHeightPx = computed(() => {
  if (!rowLayout.value.length) return 0;
  const last = rowLayout.value[rowLayout.value.length - 1]!;
  return Math.ceil(last.top + last.height);
});

const xLeftForCol = (col1: number) => GUTTER_PX + ((col1 - 1) * monthWidthPx.value);
const xRightForCol = (col1: number) => xLeftForCol(col1) + monthWidthPx.value;
const xForCol = (col1: number) => xLeftForCol(col1) + (monthWidthPx.value / 2);
const displayColForMonth = (row: YearRow, month: number) => (row.direction === 'rtl' ? (COLS - month + 1) : month);
const xForMonth = (row: YearRow, month: number) => xForCol(displayColForMonth(row, month));
const yForRow = (rowIndex: number) => rowLayout.value[rowIndex]?.centerY ?? 0;
const rowTopForIndex = (rowIndex: number) => rowLayout.value[rowIndex]?.top ?? 0;
const ribbonTopForRow = (rowIndex: number) => yForRow(rowIndex) - (RIBBON_PX / 2);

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
  const map = new Map<number, Array<{ phase: MilestonePhase; kind: 'start' | 'end'; month: number }>>();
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
      if (left.phase.startDate !== right.phase.startDate) return left.phase.startDate.localeCompare(right.phase.startDate);
      return left.kind.localeCompare(right.kind);
    });
  }

  return map;
});

const yearVisuals = computed<YearVisual[]>(() => {
  return rows.value.map((row) => {
    const events = [...(rowEventMap.value.get(row.year) ?? [])];
    const boundaries = [...(rowBoundaryMap.value.get(row.year) ?? [])];
    const state: TimelineYearState = events.length === 0 && boundaries.length === 0
      ? 'A'
      : 'C';

    const nodeWidth = state === 'C'
      ? Math.min(trackWidthPx.value, Math.max(EXPANDED_NODE_MIN_PX, Math.min(EXPANDED_NODE_MAX_PX, trackWidthPx.value)))
      : EMPTY_NODE_PX;
    const yearCenterX = GUTTER_PX + (trackWidthPx.value / 2);
    const yCenter = yForRow(row.rowIndex);
    const tickStartY = yCenter - (RIBBON_PX / 2);
    const tickEndY = yCenter + (RIBBON_PX / 2);
    const pillMinX = yearCenterX - (nodeWidth / 2) + 42;
    const pillMaxX = yearCenterX + (nodeWidth / 2) - 42;

    const monthBuckets = new Map<number, MilestoneEvent[]>();
    for (const event of events) {
      const month = parseDateKeyToUTC(event.eventDate).getUTCMonth() + 1;
      const list = monthBuckets.get(month) ?? [];
      list.push(event);
      monthBuckets.set(month, list);
    }

    const denseLayout = Array.from(monthBuckets.values()).some((items) => items.length > 1) || events.length >= 6;
    const months: TimelineMonth[] = Array.from({ length: 12 }, (_unused, index) => {
      const month = index + 1;
      const monthEvents = [...(monthBuckets.get(month) ?? [])].sort(eventSort);
      const x = xForMonth(row, month);
      const pills = monthEvents.map((event, itemIndex) => {
        const total = monthEvents.length;
        const spread = total <= 1 ? 0 : ((itemIndex - ((total - 1) / 2)) * 110);
        const side = denseLayout && itemIndex % 2 === 1 ? 'above' : 'below';
        const pillX = clampNumber(x + spread, pillMinX, pillMaxX);
        return {
          id: `${event.id}-${month}-${itemIndex}`,
          event,
          x: pillX,
          y: side === 'above' ? yCenter - 50 - (Math.floor(itemIndex / 2) * 28) : yCenter + 50 + (Math.floor(itemIndex / 2) * 28),
          side
        } satisfies MonthEventPill;
      });

      return {
        month,
        key: monthKey(row.year, month),
        x,
        displayCol: displayColForMonth(row, month),
        tickStartY,
        tickEndY,
        dotY: yCenter,
        pinY: yCenter - (RIBBON_PX / 2) - 8,
        pills
      } satisfies TimelineMonth;
    });

    const monthAnchorLookup = new Map<number, TimelineMonth>(months.map((month) => [month.month, month]));
    const sameMonthStacks = new Map<number, number>();
    const signposts = boundaries.map((boundary) => {
      const stackIndex = sameMonthStacks.get(boundary.month) ?? 0;
      sameMonthStacks.set(boundary.month, stackIndex + 1);
      const month = monthAnchorLookup.get(boundary.month)!;
      const side = boundary.kind === 'start' ? 'above' : 'below';
      const signpostX = clampNumber(month.x, pillMinX + 18, pillMaxX - 18);
      return {
        id: `${boundary.phase.id}-${boundary.kind}-${row.year}-${boundary.month}`,
        phase: boundary.phase,
        month: boundary.month,
        kind: boundary.kind,
        side,
        label: `${boundary.kind === 'start' ? 'Start' : 'End'} of ${boundary.phase.title}`,
        x: signpostX,
        y: side === 'above' ? yCenter - 70 - (stackIndex * 28) : yCenter + 54 + (stackIndex * 28),
        anchorY: month.pinY - 6
      } satisfies PhaseSignpost;
    });

    return {
      row,
      state,
      events,
      boundaries,
      months,
      signposts,
      yearCenterX,
      nodeWidth
    };
  });
});

const colorCssVar = (key: string | null | undefined) => {
  const safe = (key || 'neutral').toLowerCase().replace(/[^a-z0-9-]/g, '');
  return `--ui-color-${safe}-500`;
};

const phaseColorValue = (colorKey: string | null | undefined) => `var(${colorCssVar(colorKey)}, var(--ui-color-neutral-500))`;
const phaseFill = (phase: MilestonePhase) => `color-mix(in srgb, ${phaseColorValue(phase.colorKey)} 86%, white 14%)`;
const phaseMutedFill = (phase: MilestonePhase) => `color-mix(in srgb, ${phaseColorValue(phase.colorKey)} 65%, white 35%)`;

const phaseStripeRects = computed<StripeRect[]>(() => {
  const rects: StripeRect[] = [];

  for (const row of rows.value) {
    for (let month = row.startMonth; month <= row.endMonth; month += 1) {
      const startKey = monthStartDateKey(row.year, month);
      const endKey = monthEndDateKey(row.year, month);
      const activePhases = [...(props.phases ?? [])]
        .filter((phase) => phase.startDate <= endKey && (phase.endDate ?? endDateKey.value) >= startKey)
        .sort(phaseSort)
        .slice(0, 3);

      const bandCount = activePhases.length;
      if (bandCount === 0) continue;

      const totalGap = RIBBON_GAP_PX * Math.max(0, bandCount - 1);
      const bandHeight = (RIBBON_PX - totalGap) / bandCount;
      const left = Math.min(xLeftForCol(displayColForMonth(row, month)), xRightForCol(displayColForMonth(row, month)));
      const width = monthWidthPx.value;
      const rowRibbonTop = ribbonTopForRow(row.rowIndex);

      activePhases.forEach((phase, index) => {
        rects.push({
          id: `${phase.id}-${row.year}-${month}-rect`,
          phaseId: phase.id,
          year: row.year,
          month,
          fill: props.hoveredPhaseId && props.hoveredPhaseId !== phase.id ? phaseMutedFill(phase) : phaseFill(phase),
          left,
          width,
          top: rowRibbonTop + (index * (bandHeight + RIBBON_GAP_PX)),
          height: bandHeight
        });
      });
    }
  }

  return rects;
});

const phaseStripeTransitions = computed<StripeTransition[]>(() => {
  const transitions: StripeTransition[] = [];
  const smoothing = Math.min(16, monthWidthPx.value * 0.24);

  for (const row of rows.value) {
    const monthsInDisplayOrder = Array.from({ length: row.endMonth - row.startMonth + 1 }, (_unused, index) => row.startMonth + index)
      .sort((left, right) => displayColForMonth(row, left) - displayColForMonth(row, right));

    for (const phase of props.phases ?? []) {
      const monthBands = monthsInDisplayOrder
        .map((month) => {
          const rect = phaseStripeRects.value.find((item) => item.phaseId === phase.id && item.id === `${phase.id}-${row.year}-${month}-rect`);
          return rect ? { month, rect } : null;
        })
        .filter((item): item is { month: number; rect: StripeRect } => !!item);

      for (let index = 0; index < monthBands.length - 1; index += 1) {
        const current = monthBands[index]!;
        const next = monthBands[index + 1]!;
        if (Math.abs(displayColForMonth(row, next.month) - displayColForMonth(row, current.month)) !== 1) continue;

        const boundaryX = Math.max(current.rect.left, next.rect.left);
        const leftX = boundaryX - smoothing;
        const rightX = boundaryX + smoothing;
        transitions.push({
          id: `${phase.id}-${row.year}-${current.month}-${next.month}-transition`,
          phaseId: phase.id,
          fill: props.hoveredPhaseId && props.hoveredPhaseId !== phase.id ? phaseMutedFill(phase) : phaseFill(phase),
          d: [
            `M ${leftX} ${current.rect.top}`,
            `C ${leftX + (smoothing * 0.6)} ${current.rect.top}, ${rightX - (smoothing * 0.6)} ${next.rect.top}, ${rightX} ${next.rect.top}`,
            `L ${rightX} ${next.rect.top + next.rect.height}`,
            `C ${rightX - (smoothing * 0.6)} ${next.rect.top + next.rect.height}, ${leftX + (smoothing * 0.6)} ${current.rect.top + current.rect.height}, ${leftX} ${current.rect.top + current.rect.height}`,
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
  return stripeAnchorMap.value.get(`${signpost.phase.id}:${visual.row.year}:${signpost.month}`)?.y ?? signpost.anchorY;
};

const pipePathD = computed(() => {
  if (!rows.value.length) return '';

  const leftX = GUTTER_PX;
  const rightX = frameWidthPx.value - GUTTER_PX;
  const parts: string[] = [];

  rows.value.forEach((row, index) => {
    const y = yForRow(row.rowIndex);
    const xStart = index === 0 ? (row.direction === 'rtl' ? rightX : leftX) : (row.direction === 'rtl' ? rightX : leftX);
    const xEnd = row.direction === 'rtl' ? leftX : rightX;
    if (index === 0) {
      parts.push(`M ${xStart} ${y}`);
    } else {
      parts.push(`L ${xStart} ${y}`);
    }
    parts.push(`L ${xEnd} ${y}`);

    const next = rows.value[index + 1];
    if (!next) return;
    const yNext = yForRow(next.rowIndex);
    const r = Math.max(1, Math.floor(Math.abs(yNext - y) / 2));
    // Inward U-turn: keep the curve inside the canvas bounds.
    const sweep = xEnd === rightX ? 0 : 1;
    parts.push(`A ${r} ${r} 0 0 ${sweep} ${xEnd} ${yNext}`);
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

const rowForCurrentMonth = computed(() => {
  const [yearRaw] = currentMonthKey.value.split('-');
  const year = Number(yearRaw);
  return rows.value.find((row) => row.year === year) ?? null;
});

const setRowEl = (row: YearRow, el: Element | ComponentPublicInstance | null) => {
  if (!import.meta.client) return;
  if (!el || !(el instanceof Element)) return;
  if (rowForCurrentMonth.value?.id === row.id) {
    currentRowEl.value = el as HTMLElement;
  }
};

watch(
  () => rowForCurrentMonth.value?.id ?? null,
  async () => {
    if (!import.meta.client || didAutoScrollToCurrentRow.value) return;
    const el = currentRowEl.value;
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

const yearHover = ref<{ text: string; x: number; y: number } | null>(null);
let yearHoverTimer: ReturnType<typeof setTimeout> | null = null;

function clearMediaHoverSoon() {
  if (!import.meta.client) return;
  if (mediaHoverTimer) clearTimeout(mediaHoverTimer);
  mediaHoverTimer = setTimeout(() => {
    if (!mediaHoverPinned.value) {
      mediaHover.value = null;
    }
  }, 120);
}

function clearYearHoverSoon() {
  if (!import.meta.client) return;
  if (yearHoverTimer) clearTimeout(yearHoverTimer);
  yearHoverTimer = setTimeout(() => {
    yearHover.value = null;
  }, 80);
}

function cancelYearHoverClear() {
  if (!import.meta.client) return;
  if (yearHoverTimer) clearTimeout(yearHoverTimer);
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

const tooltipText = (row: YearRow) => `Year ${row.year} • Age ${row.year - birthYear.value}`;
const yearChipText = (row: YearRow) => `${row.year} • Age ${row.year - birthYear.value}`;

function showYearHover(evt: Event, row: YearRow) {
  if (!import.meta.client) return;
  if (yearHoverTimer) clearTimeout(yearHoverTimer);

  const target = evt.currentTarget as HTMLElement | null;
  const container = innerEl.value;
  if (!target || !container) return;
  const targetRect = target.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  yearHover.value = {
    text: tooltipText(row),
    x: targetRect.left - containerRect.left + (targetRect.width / 2),
    y: targetRect.top - containerRect.top - 10
  };
}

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
        <path
          :d="pipePathD"
          fill="none"
          stroke="color-mix(in srgb, var(--ui-color-neutral-400) 72%, white 28%)"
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

      <div class="relative flex flex-col" :style="{ gap: `${ROW_GAP_PX}px` }">
        <div
          v-for="visual in yearVisuals"
          :key="visual.row.id"
          :ref="(el) => setRowEl(visual.row, el)"
          class="relative"
          :style="{ height: `${rowLayout[visual.row.rowIndex]?.height ?? ROW_EMPTY_PX}px` }"
        >
          <div class="absolute inset-0">
            <div
              v-if="visual.state === 'A'"
              class="absolute left-1/2 top-1/2"
              :style="{ transform: 'translate(-50%, -50%)' }"
            >
              <button
                type="button"
                class="group flex h-16 w-12 items-center justify-center rounded-full transition-colors hover:bg-default/55"
                :title="tooltipText(visual.row)"
                :aria-label="tooltipText(visual.row)"
                @mouseenter="showYearHover($event, visual.row)"
                @mouseleave="clearYearHoverSoon()"
                @focus="showYearHover($event, visual.row)"
                @blur="clearYearHoverSoon()"
                @click="emit('create-event', monthStartDateKey(visual.row.year, visual.row.startMonth))"
              >
                <span
                  class="h-7 w-0.5 bg-neutral-700/80 transition-colors group-hover:bg-primary"
                  :style="{ height: `${RIBBON_PX}px` }"
                />
              </button>
            </div>

            <div
              v-else
              class="absolute left-1/2 top-1/2 rounded-[34px] border px-6 py-5 backdrop-blur-sm"
              :style="{
                width: `${visual.nodeWidth}px`,
                transform: 'translate(-50%, -50%)',
                borderColor: 'color-mix(in srgb, var(--ui-color-neutral-400) 82%, transparent)',
                background: 'color-mix(in srgb, var(--ui-bg) 62%, transparent)',
                boxShadow: '0 10px 28px -24px rgba(15, 23, 42, 0.35)'
              }"
            >
              <div class="pointer-events-none absolute left-5 top-3 z-10">
                <div class="rounded-full border border-default/65 bg-default/90 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">
                  {{ yearChipText(visual.row) }}
                </div>
              </div>

              <div class="pointer-events-none absolute inset-x-5 top-1/2 -translate-y-1/2">
                <div class="h-[1px] w-full bg-[color-mix(in_srgb,var(--ui-color-neutral-400)_70%,transparent)]" />
              </div>

              <div class="pointer-events-none absolute inset-x-6 top-1/2 -translate-y-1/2">
                <div class="flex justify-between">
                  <div
                    v-for="month in visual.months"
                    :key="month.key"
                    class="relative flex w-0 flex-1 justify-center"
                  >
                    <span class="absolute h-7 w-px bg-neutral-500/80" :style="{ top: `${month.tickStartY - rowTopForIndex(visual.row.rowIndex) - 34}px`, height: `${RIBBON_PX}px` }" />
                    <span class="absolute h-1.5 w-1.5 rounded-full bg-neutral-500/80" :style="{ top: `${month.dotY - rowTopForIndex(visual.row.rowIndex) - 8}px` }" />
                  </div>
                </div>
              </div>

              <div class="relative grid grid-cols-12 gap-0 pt-5">
                <button
                  v-for="month in visual.months"
                  :key="month.key"
                  type="button"
                  class="relative flex h-28 items-center justify-center rounded-2xl transition-colors hover:bg-default/45"
                  :title="`${tooltipText(visual.row)} • ${new Intl.DateTimeFormat(undefined, { month: 'long' }).format(new Date(Date.UTC(visual.row.year, month.month - 1, 1)))}`"
                  @mouseenter="emit('hover-month', month.key)"
                  @mouseleave="emit('hover-month', null)"
                  @click="handleMonthCreate(visual.row.year, month.month)"
                >
                  <div class="absolute top-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                    {{ new Intl.DateTimeFormat(undefined, { month: 'short' }).format(new Date(Date.UTC(visual.row.year, month.month - 1, 1))) }}
                  </div>
                  <div
                    class="absolute top-7 h-7 w-px bg-neutral-500/90"
                    :class="isHoveredMonth(month.key) ? 'bg-primary' : ''"
                  />
                  <div
                    class="absolute top-[22px] h-2.5 w-2.5 rounded-full border border-default/80"
                    :class="month.pills.length ? 'bg-default' : 'bg-neutral-500/80'"
                  />
                </button>
              </div>

              <div class="pointer-events-none absolute inset-x-6 top-0 bottom-0">
                <svg class="absolute inset-0 h-full w-full overflow-visible">
                  <g v-for="signpost in visual.signposts" :key="signpost.id">
                    <line
                      :x1="signpost.x - (visual.yearCenterX - (visual.nodeWidth / 2) - 24)"
                      :y1="signpostAnchorY(visual, signpost) - rowTopForIndex(visual.row.rowIndex)"
                      :x2="signpost.x - (visual.yearCenterX - (visual.nodeWidth / 2) - 24)"
                      :y2="signpost.y - rowTopForIndex(visual.row.rowIndex) + (signpost.side === 'above' ? 18 : 0)"
                      stroke="color-mix(in srgb, var(--ui-color-neutral-500) 60%, white 40%)"
                      stroke-width="1.25"
                    />
                  </g>

                  <g v-for="month in visual.months" :key="`${month.key}-events`">
                    <template v-for="pill in month.pills" :key="pill.id">
                      <line
                        :x1="pill.x - (visual.yearCenterX - (visual.nodeWidth / 2) - 24)"
                        :y1="month.pinY - rowTopForIndex(visual.row.rowIndex) + 2"
                        :x2="pill.x - (visual.yearCenterX - (visual.nodeWidth / 2) - 24)"
                        :y2="pill.y - rowTopForIndex(visual.row.rowIndex) + (pill.side === 'above' ? 18 : -8)"
                        stroke="color-mix(in srgb, var(--ui-color-neutral-500) 58%, white 42%)"
                        stroke-width="1.25"
                      />
                      <circle
                        :cx="month.x - (visual.yearCenterX - (visual.nodeWidth / 2) - 24)"
                        :cy="month.pinY - rowTopForIndex(visual.row.rowIndex)"
                        r="4"
                        fill="var(--ui-bg)"
                        stroke="color-mix(in srgb, var(--ui-color-neutral-600) 68%, white 32%)"
                        stroke-width="1.2"
                      />
                    </template>
                  </g>
                </svg>

                <button
                  v-for="signpost in visual.signposts"
                  :key="`${signpost.id}-button`"
                  type="button"
                  class="pointer-events-auto absolute -translate-x-1/2 rounded-full border bg-default/95 px-3 py-1 text-xs font-medium text-default shadow-sm"
                  :class="signpost.side === 'above' ? '' : '-translate-y-1/2'"
                  :style="{
                    left: `${signpost.x - (visual.yearCenterX - (visual.nodeWidth / 2) - 24)}px`,
                    top: `${signpost.y - rowTopForIndex(visual.row.rowIndex)}px`,
                    borderColor: phaseColorValue(signpost.phase.colorKey),
                    opacity: props.hoveredPhaseId && props.hoveredPhaseId !== signpost.phase.id ? '0.7' : '1'
                  }"
                  @mouseenter="emit('hover-phase', signpost.phase.id); emit('hover-month', monthKey(visual.row.year, signpost.month))"
                  @mouseleave="emit('hover-phase', null); emit('hover-month', null)"
                  @click="emit('edit-phase', signpost.phase.id)"
                >
                  {{ signpost.label }}
                </button>

                <template v-for="month in visual.months" :key="`${month.key}-pills`">
                  <button
                  v-for="pill in month.pills"
                  :key="pill.id"
                  type="button"
                  class="pointer-events-auto absolute max-w-[144px] -translate-x-1/2 rounded-full border border-default/70 bg-default/96 px-3 py-1 text-left text-sm font-medium text-default shadow-sm"
                  :class="pill.side === 'above' ? '-translate-y-full' : ''"
                  :style="{
                    left: `${pill.x - (visual.yearCenterX - (visual.nodeWidth / 2) - 24)}px`,
                      top: `${pill.y - rowTopForIndex(visual.row.rowIndex)}px`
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
          </div>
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

      <div
        v-if="yearHover"
        class="absolute z-30"
        :style="{ left: `${yearHover.x}px`, top: `${yearHover.y}px` }"
        @mouseenter="cancelYearHoverClear()"
        @mouseleave="clearYearHoverSoon()"
      >
        <div class="-translate-x-1/2 -translate-y-full rounded-full border border-default/70 bg-default/96 px-3 py-1 text-xs font-medium text-default shadow-sm backdrop-blur-sm">
          {{ yearHover.text }}
        </div>
      </div>
    </div>
  </div>
</template>
