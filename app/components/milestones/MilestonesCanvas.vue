<script setup lang="ts">
import type { MilestoneEvent, MilestonePhase, MilestonePlan } from '~~/lib/domain/milestones';
import {
  parseDateKeyToUTC,
  utcDateToDateKey
} from '~~/lib/domain/milestonesLayout';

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
  (e: 'hover-phase', id: string | null): void;
  (e: 'hover-month', key: string | null): void;
  (e: 'select-month', payload: { monthKey: string; year: number; month: number; defaultEventDate: string }): void;
  (e: 'create-phase', defaultStartDate: string): void;
  (e: 'create-event', defaultDate: string): void;
  (e: 'create-plan', defaultTargetDate: string | null): void;
  (e: 'edit-phase', id: string): void;
  (e: 'edit-event', id: string): void;
  (e: 'edit-plan', id: string): void;
}>();

const PIPE_H_PX = 12;
const CELL_PX = PIPE_H_PX;
// Phase ribbon area above each week row.
// Baseline is 3 lanes (always reserved), with 4–5 lanes shrinking to fit.
const RIBBON_PX = 24;
const GUTTER_LABEL_OFFSET_PX = Math.floor(RIBBON_PX / 2);
// Each year row contains two lines of gutter text + phase ribbon + week tiles,
// all sharing a single consistent coordinate system.
const ROW_PX = RIBBON_PX + CELL_PX;
// Calendar months (1..12).
const COLS = 12;
const GUTTER_PX = 76;
const MIN_CELL_W_PX = 28;
const MIN_FRAME_WIDTH_PX = (COLS * MIN_CELL_W_PX) + (GUTTER_PX * 2);
const MAX_LIFESPAN_YEARS = 120;
const ROW_GAP_PX = 4;

const addYearsUTC = (dateKey: string, years: number) => {
  const base = parseDateKeyToUTC(dateKey);
  const next = new Date(base.getTime());
  next.setUTCFullYear(next.getUTCFullYear() + years);
  return utcDateToDateKey(next);
};

const formatMonthDay = (dateKey: string) => {
  const dt = parseDateKeyToUTC(dateKey);
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(dt);
};

const formatWeekRange = (startKey: string, endKey: string) => {
  const start = parseDateKeyToUTC(startKey);
  const end = parseDateKeyToUTC(endKey);
  const sameMonth = start.getUTCFullYear() === end.getUTCFullYear() && start.getUTCMonth() === end.getUTCMonth();
  if (sameMonth) {
    const startLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(start);
    const endDay = new Intl.DateTimeFormat(undefined, { day: 'numeric' }).format(end);
    return `${startLabel}–${endDay}`;
  }
  return `${formatMonthDay(startKey)}–${formatMonthDay(endKey)}`;
};

const monthLabel = (year: number, month1: number) => {
  const dt = new Date(Date.UTC(year, month1 - 1, 1));
  return new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' }).format(dt);
};
const monthRange = (year: number, month1: number) => {
  const startKey = `${year}-${String(month1).padStart(2, '0')}-01`;
  const lastDay = new Date(Date.UTC(year, month1, 0)).getUTCDate();
  const endKey = `${year}-${String(month1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  return { startKey, endKey };
};
const monthTooltipText = (year: number, month1: number) => monthLabel(year, month1);

const birthDt = computed(() => parseDateKeyToUTC(props.birthDate));
const birthYear = computed(() => birthDt.value.getUTCFullYear());
const birthMonth = computed(() => birthDt.value.getUTCMonth() + 1);

const lifespanYearsClamped = computed(() => {
  return Math.max(1, Math.min(MAX_LIFESPAN_YEARS, Math.round(props.lifespanYears || 80)));
});

const endDateKey = computed(() => addYearsUTC(props.birthDate, lifespanYearsClamped.value));
const endDt = computed(() => parseDateKeyToUTC(endDateKey.value));
const endYear = computed(() => endDt.value.getUTCFullYear());
const endMonth = computed(() => endDt.value.getUTCMonth() + 1);

type YearRow = {
  id: string;
  rowIndex: number;
  year: number;
  maxMonths: number;
  startMonth: number;
  endMonth: number;
  direction: 'ltr' | 'rtl';
  labelSide: 'left' | 'right';
};

const viewportEl = ref<HTMLElement | null>(null);
const innerEl = ref<HTMLElement | null>(null);
const scrollbarEl = ref<HTMLElement | null>(null);
const canvasWidthPx = ref(0);
const didAutoCenterCurrentMonth = ref(false);
const currentRowEl = ref<HTMLElement | null>(null);
const didAutoScrollToCurrentRow = ref(false);
onMounted(() => {
  if (!import.meta.client) return;
  const el = viewportEl.value;
  if (!el || typeof ResizeObserver === 'undefined') return;
  const ro = new ResizeObserver(() => {
    canvasWidthPx.value = Math.ceil(el.getBoundingClientRect().width);
  });
  ro.observe(el);
  canvasWidthPx.value = Math.ceil(el.getBoundingClientRect().width);
  onBeforeUnmount(() => ro.disconnect());
});

const showHorizontalScrollbar = computed(() => {
  // Only show a scrollbar when the viewport is too narrow to display the full
  // 53-week grid even at the minimum gap.
  return canvasWidthPx.value > 0 && canvasWidthPx.value < MIN_FRAME_WIDTH_PX;
});

onMounted(() => {
  if (!import.meta.client) return;
  const main = viewportEl.value;
  const bar = scrollbarEl.value;
  if (!main || !bar) return;

  let syncing = false;
  const syncFromMain = () => {
    if (syncing) return;
    syncing = true;
    bar.scrollLeft = main.scrollLeft;
    requestAnimationFrame(() => {
      syncing = false;
    });
  };
  const syncFromBar = () => {
    if (syncing) return;
    syncing = true;
    main.scrollLeft = bar.scrollLeft;
    requestAnimationFrame(() => {
      syncing = false;
    });
  };

  main.addEventListener('scroll', syncFromMain, { passive: true });
  bar.addEventListener('scroll', syncFromBar, { passive: true });
  bar.scrollLeft = main.scrollLeft;

  onBeforeUnmount(() => {
    main.removeEventListener('scroll', syncFromMain);
    bar.removeEventListener('scroll', syncFromBar);
  });
});

const rowYears = computed(() => {
  const start = birthYear.value;
  const end = endYear.value;
  const count = Math.max(1, Math.min(MAX_LIFESPAN_YEARS, end - start + 1));
  return Array.from({ length: count }, (_v, idx) => start + idx);
});

const cellWidthPx = computed(() => {
  const available = Math.max(0, canvasWidthPx.value - (GUTTER_PX * 2));
  const raw = available / COLS;
  if (!Number.isFinite(raw) || raw <= 0) return MIN_CELL_W_PX;
  return Math.max(MIN_CELL_W_PX, raw);
});
const gapPx = computed(() => 0);
const stridePx = computed(() => cellWidthPx.value + gapPx.value);
const gridWidthPx = computed(() => (COLS * cellWidthPx.value) + (Math.max(0, COLS - 1) * gapPx.value));
const frameWidthPx = computed(() => gridWidthPx.value + (GUTTER_PX * 2));
const rowStridePx = computed(() => ROW_PX + ROW_GAP_PX);
const canvasHeightPx = computed(() => (rows.value.length * ROW_PX) + (Math.max(0, rows.value.length - 1) * ROW_GAP_PX));

const baseRows = computed<YearRow[]>(() => {
  const startYear = birthYear.value;
  const startMonthLocal = birthMonth.value;
  const endYearLocal = endYear.value;
  const endMonthLocal = endMonth.value;

  const out: YearRow[] = [];
  rowYears.value.forEach((year, rowIndex) => {
    if (year < startYear || year > endYearLocal) return;
    const maxMonths = 12;

    const rowStart = year === startYear ? Math.min(12, Math.max(1, startMonthLocal)) : 1;
    const rowEnd = year === endYearLocal ? Math.min(12, Math.max(1, endMonthLocal)) : maxMonths;
    if (rowEnd < rowStart) return;

    // Alternate direction based on rendered rows (robust even if rows are skipped).
    const direction: YearRow['direction'] = out.length % 2 === 0 ? 'ltr' : 'rtl';
    const labelSide: YearRow['labelSide'] = direction === 'ltr' ? 'left' : 'right';

    out.push({
      id: `${year}-${rowStart}-${rowEnd}-${maxMonths}`,
      rowIndex,
      year,
      maxMonths,
      startMonth: rowStart,
      endMonth: rowEnd,
      direction,
      labelSide
    });
  });

  return out;
});

const rows = computed<YearRow[]>(() => {
  return baseRows.value;
});

type HoverTooltipState = { text: string; x: number; y: number };
const hoverTooltip = ref<HoverTooltipState | null>(null);

const setHoverTooltipFromEvent = (evt: MouseEvent, text: string) => {
  if (!import.meta.client) return;
  const target = evt.currentTarget as HTMLElement | null;
  const container = innerEl.value;
  if (!target || !container) return;
  const t = target.getBoundingClientRect();
  const c = container.getBoundingClientRect();
  hoverTooltip.value = {
    text,
    x: t.left - c.left + (t.width / 2),
    y: t.top - c.top
  };
};

const clearHoverTooltip = () => {
  hoverTooltip.value = null;
};

type HoverPanelState = { monthKey: string; x: number; y: number };
const hoverPanel = ref<HoverPanelState | null>(null);
const hoverPanelHovered = ref(false);

const setHoverPanelFromEvent = (evt: MouseEvent, monthKey: string) => {
  if (!import.meta.client) return;
  const target = evt.currentTarget as HTMLElement | null;
  const container = innerEl.value;
  if (!target || !container) return;
  const t = target.getBoundingClientRect();
  const c = container.getBoundingClientRect();
  hoverPanel.value = {
    monthKey,
    x: t.left - c.left + (t.width / 2),
    y: t.bottom - c.top
  };
};

const clearHoverPanel = () => {
  hoverPanelHovered.value = false;
  hoverPanel.value = null;
};

const xLeftForCol = (col1: number) => GUTTER_PX + ((col1 - 1) * stridePx.value);
const xRightForCol = (col1: number) => xLeftForCol(col1) + cellWidthPx.value;
const xForCol = (col1: number) => xLeftForCol(col1) + (cellWidthPx.value / 2);
const displayColForMonth = (row: YearRow, month1: number) => {
  return row.direction === 'rtl' ? (COLS - month1 + 1) : month1;
};
const xForMonthInRow = (row: YearRow, month1: number) => {
  return xForCol(displayColForMonth(row, month1));
};
const xStartEdgeForMonthInRow = (row: YearRow, month1: number) => {
  const col = displayColForMonth(row, month1);
  return row.direction === 'rtl' ? xRightForCol(col) : xLeftForCol(col);
};
const xEndEdgeForMonthInRow = (row: YearRow, month1: number) => {
  const col = displayColForMonth(row, month1);
  return row.direction === 'rtl' ? xLeftForCol(col) : xRightForCol(col);
};
const yForRow = (rowIndex: number) => {
  // Keep the pipe centered on the week tiles row (not the full row).
  return rowIndex * rowStridePx.value + RIBBON_PX + (CELL_PX / 2);
};

const hoveredKeyLocal = ref<string | null>(null);

const pipePathD = computed(() => {
  if (!rows.value.length) return '';

  const leftX = xLeftForCol(1);
  const rightX = xRightForCol(COLS);
  const r = Math.max(1, Math.floor(rowStridePx.value / 2));

  const parts: string[] = [];
  for (let i = 0; i < rows.value.length; i++) {
    const row = rows.value[i]!;
    const isFirst = i === 0;
    const isLast = i === rows.value.length - 1;
    const y = yForRow(row.rowIndex);
    const xStart = isFirst
      ? xStartEdgeForMonthInRow(row, row.startMonth)
      : (row.direction === 'rtl' ? rightX : leftX);
    const xEnd = isLast
      ? xEndEdgeForMonthInRow(row, row.endMonth)
      : (row.direction === 'rtl' ? leftX : rightX);

    if (isFirst) {
      parts.push(`M ${xStart} ${y}`);
    } else {
      // Ensure continuity even if we ever change placement rules.
      parts.push(`L ${xStart} ${y}`);
    }

    // Full row segment.
    parts.push(`L ${xEnd} ${y}`);

    if (!isLast) {
      const nextRow = rows.value[i + 1]!;
      const yNext = yForRow(nextRow.rowIndex);
      // Smooth semicircle turn at the edge (bulges into the gutter).
      const sweep = xEnd === rightX ? 1 : 0;
      parts.push(`A ${r} ${r} 0 0 ${sweep} ${xEnd} ${yNext}`);
    }
  }

  return parts.join(' ');
});

type PipeTone = 'past' | 'current' | 'future';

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
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    if (y && m) return `${y}-${m}`;
  } catch {
    // fall through
  }
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
});

const toneForMonthKey = (key: string): PipeTone => {
  const nowKey = currentMonthKey.value;
  if (key < nowKey) return 'past';
  if (key === nowKey) return 'current';
  return 'future';
};

const toneForYearMonth = (year: number, month1: number): PipeTone => {
  return toneForMonthKey(`${year}-${String(month1).padStart(2, '0')}`);
};

const toneBgClass = (tone: PipeTone) => {
  if (tone === 'past') return 'bg-[var(--milestones-month-past)]';
  if (tone === 'current') return 'bg-[var(--milestones-month-current)]';
  return 'bg-[var(--milestones-month-future)]';
};

type PipeToneSegment = { id: string; d: string; tone: Exclude<PipeTone, 'future'> };
const pipeToneSegments = computed<PipeToneSegment[]>(() => {
  const out: PipeToneSegment[] = [];
  for (const row of rows.value) {
    const y = yForRow(row.rowIndex);
    if (row.endMonth < row.startMonth) continue;

    let groupTone: PipeTone | null = null;
    let groupStart = row.startMonth;
    for (let month1 = row.startMonth; month1 <= row.endMonth; month1++) {
      const key = `${row.year}-${String(month1).padStart(2, '0')}`;
      const tone = toneForMonthKey(key);
      if (tone === 'future') {
        // Future is drawn by the base pipe; only overlay past/current.
        if (groupTone && groupTone !== 'future') {
          const x1 = xStartEdgeForMonthInRow(row, groupStart);
          const x2 = xEndEdgeForMonthInRow(row, month1 - 1);
          out.push({ id: `${row.id}-${groupStart}-${month1 - 1}-${groupTone}`, d: `M ${x1} ${y} L ${x2} ${y}`, tone: groupTone });
        }
        groupTone = null;
        groupStart = month1 + 1;
        continue;
      }

      if (groupTone == null) {
        groupTone = tone;
        groupStart = month1;
        continue;
      }
      if (tone !== groupTone) {
        const x1 = xStartEdgeForMonthInRow(row, groupStart);
        const x2 = xEndEdgeForMonthInRow(row, month1 - 1);
        out.push({ id: `${row.id}-${groupStart}-${month1 - 1}-${groupTone}`, d: `M ${x1} ${y} L ${x2} ${y}`, tone: groupTone });
        groupTone = tone;
        groupStart = month1;
      }
    }

    if (groupTone && groupTone !== 'future') {
      const x1 = xStartEdgeForMonthInRow(row, groupStart);
      const x2 = xEndEdgeForMonthInRow(row, row.endMonth);
      out.push({ id: `${row.id}-${groupStart}-${row.endMonth}-${groupTone}`, d: `M ${x1} ${y} L ${x2} ${y}`, tone: groupTone });
    }
  }
  return out;
});

const pipeToneStroke = (tone: PipeToneSegment['tone']) => {
  if (tone === 'past') return 'var(--milestones-pipe-past)';
  return 'var(--milestones-pipe-current)';
};

type PipeArcSegment = { id: string; d: string; tone: PipeToneSegment['tone'] };
const pipeArcSegments = computed<PipeArcSegment[]>(() => {
  const out: PipeArcSegment[] = [];
  if (rows.value.length <= 1) return out;

  const leftX = xLeftForCol(1);
  const rightX = xRightForCol(COLS);
  const r = Math.max(1, Math.floor(rowStridePx.value / 2));

  for (let i = 0; i < rows.value.length - 1; i++) {
    const row = rows.value[i]!;
    const nextRow = rows.value[i + 1]!;
    const y = yForRow(row.rowIndex);
    const yNext = yForRow(nextRow.rowIndex);
    const xEdge = row.direction === 'rtl' ? leftX : rightX;
    const sweep = xEdge === rightX ? 1 : 0;

    const tone = toneForYearMonth(row.year, row.endMonth);
    if (tone === 'future') continue;

    out.push({
      id: `${row.id}-arc-${tone}`,
      d: `M ${xEdge} ${y} A ${r} ${r} 0 0 ${sweep} ${xEdge} ${yNext}`,
      tone
    });
  }

  return out;
});

const hoverPipeD = ref<string>('');
const hoverPipeActive = ref(false);
let hoverPipeClearTimer: number | null = null;

const snapPx = (x: number) => {
  if (!import.meta.client) return x;
  const dpr = window.devicePixelRatio || 1;
  return Math.round(x * dpr) / dpr;
};

const clearHoverPipeSoon = () => {
  if (!import.meta.client) return;

  if (hoverPipeClearTimer != null) {
    window.clearTimeout(hoverPipeClearTimer);
    hoverPipeClearTimer = null;
  }

  hoverPipeActive.value = false;
  hoverPipeClearTimer = window.setTimeout(() => {
    if (!hoverPipeActive.value) hoverPipeD.value = '';
    hoverPipeClearTimer = null;
  }, 160);
};

let hoverUiClearTimer: number | null = null;
const cancelClearHoverUi = () => {
  if (!import.meta.client) return;
  if (hoverUiClearTimer != null) {
    window.clearTimeout(hoverUiClearTimer);
    hoverUiClearTimer = null;
  }
};
const clearHoverUiNow = () => {
  cancelClearHoverUi();
  hoveredKeyLocal.value = null;
  emit('hover-month', null);
  clearHoverTooltip();
  clearHoverPanel();
  clearHoverPipeSoon();
};
const scheduleClearHoverUi = () => {
  if (!import.meta.client) return;
  cancelClearHoverUi();
  hoverUiClearTimer = window.setTimeout(() => {
    hoverUiClearTimer = null;
    if (hoverPanelHovered.value) return;
    clearHoverUiNow();
  }, 140);
};

const setHoverPipeFromEdges = (left: number, right: number, y: number) => {
  if (!import.meta.client) return;

  if (hoverPipeClearTimer != null) {
    window.clearTimeout(hoverPipeClearTimer);
    hoverPipeClearTimer = null;
  }

  const x1 = snapPx(Math.min(left, right));
  const x2 = snapPx(Math.max(left, right));
  hoverPipeD.value = `M ${x1} ${y} L ${x2} ${y}`;
  hoverPipeActive.value = true;
};

const setHoverPipeByMonthKey = (monthKeyLocal: string | null) => {
  if (!import.meta.client) return;
  if (!monthKeyLocal) {
    clearHoverPipeSoon();
    return;
  }

  const [yStr, mStr] = monthKeyLocal.split('-');
  const year = Number(yStr);
  const month1 = Number(mStr);
  if (!Number.isFinite(year) || !Number.isFinite(month1) || month1 < 1 || month1 > 12) {
    hoverPipeActive.value = false;
    hoverPipeD.value = '';
    return;
  }

  const row = rows.value.find((r) => r.year === year) ?? null;
  if (!row || month1 < row.startMonth || month1 > row.endMonth) {
    clearHoverPipeSoon();
    return;
  }

  const y = yForRow(row.rowIndex);
  const edgeA = xStartEdgeForMonthInRow(row, month1);
  const edgeB = xEndEdgeForMonthInRow(row, month1);
  setHoverPipeFromEdges(edgeA, edgeB, y);
};

watch(() => props.hoveredMonthKey, (key) => {
  setHoverPipeByMonthKey(key || null);
}, { immediate: true });

type PipeDivider = { id: string; d: string };
const pipeMonthDividers = computed<PipeDivider[]>(() => {
  const out: PipeDivider[] = [];
  for (const row of rows.value) {
    const y = yForRow(row.rowIndex);
    const y1 = y - (PIPE_H_PX / 2);
    const y2 = y + (PIPE_H_PX / 2);
    for (let col1 = 2; col1 <= COLS; col1++) {
      if (!hasMonthDividerLeft(row, col1)) continue;
      const x = snapPx(xLeftForCol(col1));
      out.push({
        id: `${row.id}-divider-${col1}`,
        d: `M ${x} ${y1} L ${x} ${y2}`
      });
    }
  }
  return out;
});

type CurrentMarker = { x: number; y: number };
const currentMonthMarker = computed<CurrentMarker | null>(() => {
  const [yStr, mStr] = currentMonthKey.value.split('-');
  const year = Number(yStr);
  const month1 = Number(mStr);
  if (!Number.isFinite(year) || !Number.isFinite(month1)) return null;

  const row = rows.value.find((r) => r.year === year) ?? null;
  if (!row || month1 < row.startMonth || month1 > row.endMonth) return null;

  return {
    x: snapPx(xForMonthInRow(row, month1)),
    y: yForRow(row.rowIndex)
  };
});

const autoCenterOnCurrentMonth = async () => {
  if (!import.meta.client) return;
  if (didAutoCenterCurrentMonth.value) return;
  if (!showHorizontalScrollbar.value) return;
  if (!canvasWidthPx.value) return;

  const marker = currentMonthMarker.value;
  const viewport = viewportEl.value;
  if (!marker || !viewport) return;

  // Wait for layout so clientWidth/scrollWidth are correct.
  await nextTick();
  requestAnimationFrame(() => {
    const vw = viewport.clientWidth;
    const maxScroll = Math.max(0, frameWidthPx.value - vw);
    const target = Math.max(0, Math.min(maxScroll, marker.x - (vw / 2)));
    viewport.scrollTo({ left: target, behavior: 'smooth' });
    didAutoCenterCurrentMonth.value = true;
  });
};

watch(
  () => [currentMonthMarker.value?.x ?? null, canvasWidthPx.value, rows.value.length],
  () => { void autoCenterOnCurrentMonth(); },
  { immediate: true }
);

const rowForCurrentMonth = computed(() => {
  const [yStr, mStr] = currentMonthKey.value.split('-');
  const year = Number(yStr);
  const month1 = Number(mStr);
  if (!Number.isFinite(year) || !Number.isFinite(month1)) return null;
  const row = rows.value.find((r) => r.year === year) ?? null;
  if (!row || month1 < row.startMonth || month1 > row.endMonth) return null;
  return row;
});

const setRowEl = (row: YearRow, el: Element | null) => {
  if (!import.meta.client) return;
  if (!el) return;
  if (rowForCurrentMonth.value?.id === row.id) {
    currentRowEl.value = el as HTMLElement;
  }
};

const autoScrollToCurrentRow = async () => {
  if (!import.meta.client) return;
  if (didAutoScrollToCurrentRow.value) return;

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
};

watch(
  () => [rowForCurrentMonth.value?.id ?? null, rows.value.length],
  () => { void autoScrollToCurrentRow(); },
  { immediate: true }
);

type PhaseSpan = {
  phase: MilestonePhase;
  startDateKey: string;
  endDateKey: string;
  startYear: number;
  startMonth: number;
  endYear: number;
  endMonth: number;
};

const phaseSpans = computed<PhaseSpan[]>(() => {
  const spans: PhaseSpan[] = [];
  for (const phase of props.phases ?? []) {
    const startDateKey = phase.startDate;
    const endDateKey = phase.endDate ?? phase.startDate;
    const lo = startDateKey <= endDateKey ? startDateKey : endDateKey;
    const hi = startDateKey <= endDateKey ? endDateKey : startDateKey;
    const startDtLocal = parseDateKeyToUTC(lo);
    const endDtLocal = parseDateKeyToUTC(hi);
    spans.push({
      phase,
      startDateKey: lo,
      endDateKey: hi,
      startYear: startDtLocal.getUTCFullYear(),
      startMonth: startDtLocal.getUTCMonth() + 1,
      endYear: endDtLocal.getUTCFullYear(),
      endMonth: endDtLocal.getUTCMonth() + 1
    });
  }

  spans.sort((a, b) => (a.startDateKey.localeCompare(b.startDateKey)) || (a.endDateKey.localeCompare(b.endDateKey)) || a.phase.title.localeCompare(b.phase.title));
  return spans;
});

const colorCssVar = (key: string | null | undefined) => {
  const safe = (key || 'violet').toLowerCase().replace(/[^a-z0-9-]/g, '');
  return `--ui-color-${safe}-500`;
};
const phaseFill = (phase: MilestonePhase) => `color-mix(in srgb, var(${colorCssVar(phase.colorKey)}) 34%, transparent)`;
const phaseStroke = (phase: MilestonePhase) => `color-mix(in srgb, var(${colorCssVar(phase.colorKey)}) 72%, transparent)`;

type RowPhaseSegment = {
  id: string;
  rowId: string;
  phaseId: string;
  left: number;
  top: number;
  width: number;
  height: number;
  fill: string;
  stroke: string;
  radiusClass: string;
  isHovered: boolean;
};

const phaseSegments = computed<RowPhaseSegment[]>(() => {
  const out: RowPhaseSegment[] = [];

  const colForMonth = (row: YearRow, month1: number) => {
    if (month1 < row.startMonth || month1 > row.endMonth) return null;
    if (month1 > row.maxMonths) return null;
    if (month1 < 1 || month1 > COLS) return null;
    return displayColForMonth(row, month1) - 1;
  };

  for (const row of rows.value) {
    const segmentsForRow: Array<{
      span: PhaseSpan;
      startMonth: number;
      endMonth: number;
      colStart: number;
      colEnd: number;
      track: number;
      isTrueStart: boolean;
      isTrueEnd: boolean;
    }> = [];

    for (const span of phaseSpans.value) {
      const year = row.year;
      if (year < span.startYear || year > span.endYear) continue;

      const maxMonths = row.maxMonths;
      const rawStart = year === span.startYear ? Math.min(12, Math.max(1, span.startMonth)) : 1;
      const rawEnd = year === span.endYear ? Math.min(12, Math.max(1, span.endMonth)) : maxMonths;

      const startMonthLocal = Math.max(row.startMonth, rawStart);
      const endMonthLocal = Math.min(Math.min(row.endMonth, maxMonths), rawEnd);
      if (endMonthLocal < startMonthLocal) continue;

      const colStart = colForMonth(row, startMonthLocal);
      const colEnd = colForMonth(row, endMonthLocal);
      if (colStart == null || colEnd == null) continue;

      segmentsForRow.push({
        span,
        startMonth: startMonthLocal,
        endMonth: endMonthLocal,
        colStart,
        colEnd,
        track: -1,
        isTrueStart: year === span.startYear && startMonthLocal === rawStart,
        isTrueEnd: year === span.endYear && endMonthLocal === rawEnd
      });
    }

    if (!segmentsForRow.length) continue;

    // Per-year track assignment, so lane sizing is determined by max overlap
    // within the year (even if overlap changes mid-year).
    segmentsForRow.sort((a, b) => (a.startMonth - b.startMonth) || (a.endMonth - b.endMonth) || a.span.phase.title.localeCompare(b.span.phase.title));
    const trackEnd: number[] = [];
    for (const seg of segmentsForRow) {
      let track = trackEnd.findIndex((end) => end < seg.startMonth);
      if (track === -1) {
        track = trackEnd.length;
        trackEnd.push(seg.endMonth);
      } else {
        trackEnd[track] = seg.endMonth;
      }
      seg.track = track;
    }

    const laneCount = Math.max(1, trackEnd.length);
    const slotCount = Math.max(3, laneCount);
    const laneHeight = RIBBON_PX / slotCount;

    for (const seg of segmentsForRow) {
      const left = Math.min(seg.colStart, seg.colEnd) * stridePx.value;
      const width = Math.abs(seg.colEnd - seg.colStart) * stridePx.value + cellWidthPx.value;
      const top = seg.track * laneHeight;

      const radiusClass = [
        'rounded-none',
        seg.isTrueStart ? 'rounded-l-full' : '',
        seg.isTrueEnd ? 'rounded-r-full' : ''
      ].filter(Boolean).join(' ');

      out.push({
        id: `${seg.span.phase.id}-${row.year}-${seg.startMonth}-${seg.endMonth}`,
        rowId: row.id,
        phaseId: seg.span.phase.id,
        left,
        top,
        width,
        height: laneHeight,
        fill: phaseFill(seg.span.phase),
        stroke: phaseStroke(seg.span.phase),
        radiusClass,
        isHovered: props.hoveredPhaseId === seg.span.phase.id
      });
    }
  }
  return out;
});

const phaseSegmentsByRowId = computed(() => {
  const map = new Map<string, RowPhaseSegment[]>();
  for (const seg of phaseSegments.value) {
    const list = map.get(seg.rowId) ?? [];
    list.push(seg);
    map.set(seg.rowId, list);
  }
  // Keep the DOM stable (less reflow) by sorting each row's segments.
  for (const list of map.values()) {
    list.sort((a, b) => (a.top - b.top) || (a.left - b.left) || a.id.localeCompare(b.id));
  }
  return map;
});

type MonthMarker = { count: number; colorKeys: string[] };

const safeColorVar = (key: string | null | undefined) => {
  const safe = (key || 'violet').toLowerCase().replace(/[^a-z0-9-]/g, '');
  return `--ui-color-${safe}-500`;
};
const markerTextStyle = (key: string | null | undefined) => ({ color: `var(${safeColorVar(key)})` });
const markerBgStyle = (key: string | null | undefined) => ({ backgroundColor: `var(${safeColorVar(key)})` });

const memoryMarkers = computed(() => {
  const map = new Map<string, MonthMarker>();
  for (const event of props.events ?? []) {
    const dt = parseDateKeyToUTC(event.eventDate);
    const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    const existing = map.get(key) ?? { count: 0, colorKeys: [] };
    existing.count += 1;
    existing.colorKeys.push(event.colorKey ?? 'violet');
    map.set(key, existing);
  }
  return map;
});

const memoryMarkerForKey = (key: string) => memoryMarkers.value.get(key) ?? null;

type PlanMarker = { count: number; colorKeys: string[] };

const planMarkers = computed(() => {
  const acc = new Map<string, PlanMarker>();
  for (const item of props.plans ?? []) {
    if (!item.targetDate) continue;
    const dt = parseDateKeyToUTC(item.targetDate);
    const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
    const existing = acc.get(key) ?? { count: 0, colorKeys: [] };
    existing.count += 1;
    existing.colorKeys.push(item.colorKey ?? 'violet');
    acc.set(key, existing);
  }
  return acc;
});

const planMarkerForKey = (key: string) => planMarkers.value.get(key) ?? null;

const isKeyHovered = (key: string) => {
  return key === hoveredKeyLocal.value || key === props.hoveredMonthKey;
};

const handleTileEnter = (evt: MouseEvent, year: number, month1: number) => {
  const key = `${year}-${String(month1).padStart(2, '0')}`;
  cancelClearHoverUi();
  hoveredKeyLocal.value = key;
  emit('hover-month', key);
  setHoverTooltipFromEvent(evt, monthTooltipText(year, month1));
  setHoverPanelFromEvent(evt, key);

  // Pixel-perfect hover bar: use the actual rendered tile bounds to avoid
  // sub-pixel drift between CSS layout and the SVG coordinate space.
  const target = evt.currentTarget as HTMLElement | null;
  const container = innerEl.value;
  const row = rows.value.find((r) => r.year === year) ?? null;
  if (target && container && row) {
    const t = target.getBoundingClientRect();
    const c = container.getBoundingClientRect();
    const left = t.left - c.left;
    const right = t.right - c.left;
    setHoverPipeFromEdges(left, right, yForRow(row.rowIndex));
  } else {
    setHoverPipeByMonthKey(key);
  }
};

const handleTileLeave = (_year: number, _month1: number) => {
  scheduleClearHoverUi();
};

const handleTileClick = (year: number, month1: number) => {
  const { startKey } = monthRange(year, month1);
  emit('select-month', {
    monthKey: `${year}-${String(month1).padStart(2, '0')}`,
    year,
    month: month1,
    defaultEventDate: startKey
  });
};

const labelForRow = (row: YearRow) => {
  const age = row.year - birthYear.value;
  return { year: row.year, age };
};

const monthForCol = (row: YearRow, col1: number) => {
  const month1 = row.direction === 'rtl' ? (COLS - col1 + 1) : col1;
  if (month1 < row.startMonth || month1 > row.endMonth) return null;
  if (month1 > row.maxMonths) return null;
  return month1;
};
const monthForColUnsafe = (row: YearRow, col1: number) => {
  // Used only inside template branches where monthForCol(...) !== null.
  return monthForCol(row, col1) ?? row.startMonth;
};
const monthKey = (year: number, month1: number) => `${year}-${String(month1).padStart(2, '0')}`;
const isCurrentMonth = (year: number, month1: number) => monthKey(year, month1) === currentMonthKey.value;

const hasMonthDividerLeft = (row: YearRow, col1: number) => {
  if (col1 <= 1) return false;
  return monthForCol(row, col1) !== null && monthForCol(row, col1 - 1) !== null;
};

const todayDateKey = computed(() => todayKey());

type HoverPanelTone = 'past' | 'current' | 'future';
type HoverPanelRowItem =
  | { kind: 'phase'; id: string; title: string; subtitle: string }
  | { kind: 'memory'; id: string; title: string; subtitle: string; dateKey: string }
  | { kind: 'plan'; id: string; title: string; subtitle: string; dateKey: string };

const hoverToneForMonthKey = (key: string): HoverPanelTone => {
  if (key < currentMonthKey.value) return 'past';
  if (key > currentMonthKey.value) return 'future';
  return 'current';
};

const monthWindowForKey = (key: string) => {
  const [yStr, mStr] = key.split('-');
  const year = Number(yStr);
  const month1 = Number(mStr);
  if (!Number.isFinite(year) || !Number.isFinite(month1) || month1 < 1 || month1 > 12) return null;
  const { startKey: rawStart, endKey: rawEnd } = monthRange(year, month1);
  const startKey = rawStart < props.birthDate ? props.birthDate : rawStart;
  const endKey = rawEnd > endDateKey.value ? endDateKey.value : rawEnd;
  if (endKey < startKey) return null;
  return { year, month1, startKey, endKey };
};

const hoverPanelModel = computed(() => {
  const panel = hoverPanel.value;
  if (!panel) return null;

  const win = monthWindowForKey(panel.monthKey);
  if (!win) return null;

  const tone = hoverToneForMonthKey(panel.monthKey);
  const defaultDateKey = tone === 'current' ? todayDateKey.value : win.startKey;
  const defaultPhaseStartKey = tone === 'current' ? todayDateKey.value : win.startKey;

  const phaseEndForFilter = (phase: MilestonePhase) => phase.endDate ?? todayDateKey.value;
  const phasesInMonth = (props.phases ?? [])
    .filter((p) => p.startDate <= win.endKey && phaseEndForFilter(p) >= win.startKey)
    .sort((a, b) => (a.sortOrder - b.sortOrder) || a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title));

  const phaseItems = phasesInMonth.slice(0, 5).map<HoverPanelRowItem>((p) => {
    const end = phaseEndForFilter(p);
    const subtitle = p.endDate
      ? `${formatMonthDay(p.startDate)}–${formatMonthDay(end)}`
      : `${formatMonthDay(p.startDate)}–present`;
    return { kind: 'phase', id: p.id, title: p.title, subtitle };
  });
  const morePhases = Math.max(0, phasesInMonth.length - phaseItems.length);

  const memoriesInMonth = (props.events ?? [])
    .filter((e) => e.eventDate >= win.startKey && e.eventDate <= win.endKey)
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.title.localeCompare(b.title));

  const plansInMonth = (props.plans ?? [])
    .filter((p) => !!p.targetDate && (p.targetDate! >= win.startKey && p.targetDate! <= win.endKey))
    .sort((a, b) => (a.targetDate ?? '').localeCompare(b.targetDate ?? '') || a.title.localeCompare(b.title));

  const eventRows: HoverPanelRowItem[] = [
    ...memoriesInMonth.map((e) => ({
      kind: 'memory' as const,
      id: e.id,
      title: e.title,
      subtitle: formatMonthDay(e.eventDate),
      dateKey: e.eventDate
    })),
    ...plansInMonth.map((p) => ({
      kind: 'plan' as const,
      id: p.id,
      title: p.title,
      subtitle: formatMonthDay(p.targetDate!),
      dateKey: p.targetDate!
    }))
  ].sort((a, b) => {
    if (a.kind === 'phase' || b.kind === 'phase') return 0;
    const ak = (a as any).dateKey as string;
    const bk = (b as any).dateKey as string;
    return ak.localeCompare(bk) || a.title.localeCompare(b.title);
  });

  const visibleEventRows = eventRows.slice(0, 10);
  const moreEvents = Math.max(0, eventRows.length - visibleEventRows.length);

  const hasAny = phaseItems.length > 0 || visibleEventRows.length > 0;

  return {
    tone,
    monthKey: panel.monthKey,
    startKey: win.startKey,
    endKey: win.endKey,
    defaultDateKey,
    defaultPhaseStartKey,
    phases: phaseItems,
    events: visibleEventRows,
    morePhases,
    moreEvents,
    hasAny
  };
});

const handleHoverPanelAddPhase = () => {
  const model = hoverPanelModel.value;
  if (!model) return;
  emit('create-phase', model.defaultPhaseStartKey);
  clearHoverUiNow();
};

const handleHoverPanelAddMemory = () => {
  const model = hoverPanelModel.value;
  if (!model) return;
  emit('create-event', model.defaultDateKey);
  clearHoverUiNow();
};

const handleHoverPanelAddPlan = () => {
  const model = hoverPanelModel.value;
  if (!model) return;
  emit('create-plan', model.defaultDateKey);
  clearHoverUiNow();
};

const handleHoverPanelEdit = (item: HoverPanelRowItem) => {
  if (item.kind === 'phase') emit('edit-phase', item.id);
  else if (item.kind === 'memory') emit('edit-event', item.id);
  else emit('edit-plan', item.id);
  clearHoverUiNow();
};
</script>

<template>
  <div class="relative">
    <div
      ref="viewportEl"
      class="milestones-canvas milestones-canvas--hide-scrollbar w-full overflow-x-auto"
      @scroll="clearHoverUiNow"
    >
      <div
        ref="innerEl"
        class="relative mx-auto"
        :style="{ width: frameWidthPx + 'px' }"
      >
      <!-- Single lightweight tooltip (avoid 4k tooltip components) -->
      <div
        v-if="hoverTooltip"
        class="absolute z-30 pointer-events-none"
        :style="{ left: hoverTooltip.x + 'px', top: hoverTooltip.y + 'px' }"
      >
        <div
          class="-translate-x-1/2 -translate-y-full mb-1 rounded-md bg-default/95 px-2 py-1 text-[11px] font-semibold text-primary shadow-sm whitespace-nowrap"
        >
          {{ hoverTooltip.text }}
        </div>
      </div>

      <!-- Hover month panel (clickable; stays open while hovered) -->
      <div
        v-if="hoverPanel && hoverPanelModel"
        class="absolute z-40"
        :style="{ left: hoverPanel.x + 'px', top: hoverPanel.y + 'px' }"
        @mouseenter="hoverPanelHovered = true; cancelClearHoverUi()"
        @mouseleave="hoverPanelHovered = false; scheduleClearHoverUi()"
      >
        <div
          class="-translate-x-1/2 mt-2 w-[360px] max-w-[min(360px,calc(100vw-1.5rem))] rounded-lg border border-default bg-default/95 shadow-sm backdrop-blur-md overflow-hidden"
        >
          <div v-if="hoverPanelModel.hasAny" class="p-3 space-y-3">
            <div v-if="hoverPanelModel.phases.length" class="space-y-2">
              <div class="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">Phases</div>
              <div class="space-y-1">
                <button
                  v-for="item in hoverPanelModel.phases"
                  :key="item.id"
                  type="button"
                  class="w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/50"
                  @click="handleHoverPanelEdit(item)"
                >
                  <div class="flex items-start gap-2">
                    <UIcon name="i-lucide-ribbon" class="mt-0.5 h-4 w-4 text-muted shrink-0" />
                    <div class="min-w-0">
                      <div class="truncate text-sm font-medium text-default">{{ item.title }}</div>
                      <div class="truncate text-xs text-muted">{{ item.subtitle }}</div>
                    </div>
                  </div>
                </button>
                <div v-if="hoverPanelModel.morePhases > 0" class="px-2 text-xs text-muted">
                  +{{ hoverPanelModel.morePhases }} more
                </div>
              </div>
            </div>

            <div v-if="hoverPanelModel.events.length" class="space-y-2">
              <div class="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">Events</div>
              <div class="space-y-1">
                <button
                  v-for="item in hoverPanelModel.events"
                  :key="`${item.kind}-${item.id}`"
                  type="button"
                  class="w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/50"
                  @click="handleHoverPanelEdit(item)"
                >
                  <div class="flex items-start gap-2">
                    <UIcon
                      :name="item.kind === 'memory' ? 'i-lucide-sparkles' : 'i-lucide-flag'"
                      class="mt-0.5 h-4 w-4 text-muted shrink-0"
                    />
                    <div class="min-w-0">
                      <div class="truncate text-sm font-medium text-default">{{ item.title }}</div>
                      <div class="truncate text-xs text-muted">{{ item.subtitle }}</div>
                    </div>
                  </div>
                </button>
                <div v-if="hoverPanelModel.moreEvents > 0" class="px-2 text-xs text-muted">
                  +{{ hoverPanelModel.moreEvents }} more
                </div>
              </div>
            </div>
          </div>

          <div v-if="hoverPanelModel.hasAny" class="border-t border-default/60 dark:border-[color-mix(in_srgb,var(--ui-color-neutral-700)_70%,transparent)]" />

          <div class="p-3">
            <div class="flex flex-wrap items-center justify-center gap-2">
              <UButton
                size="xs"
                color="primary"
                variant="solid"
                class="rounded-full"
                @click="handleHoverPanelAddPhase"
              >
                Add phase
              </UButton>
              <UButton
                v-if="hoverPanelModel.tone !== 'future'"
                size="xs"
                color="primary"
                variant="solid"
                class="rounded-full"
                @click="handleHoverPanelAddMemory"
              >
                Add memory
              </UButton>
              <UButton
                v-if="hoverPanelModel.tone !== 'past'"
                size="xs"
                color="primary"
                variant="solid"
                class="rounded-full"
                @click="handleHoverPanelAddPlan"
              >
                Add plan
              </UButton>
            </div>
          </div>
        </div>
      </div>

      <!-- Continuous serpentine pipe (behind tiles) -->
      <svg
        class="absolute left-0 top-0 pointer-events-none"
        :width="frameWidthPx"
        :height="canvasHeightPx"
      >
        <path
          :d="pipePathD"
          fill="none"
          stroke="var(--milestones-pipe-future)"
          :stroke-width="PIPE_H_PX"
          stroke-linecap="butt"
          stroke-linejoin="round"
        />
        <!-- Subtle past/current tint along the serpentine (future is base pipe) -->
        <path
          v-for="seg in pipeToneSegments"
          :key="seg.id"
          :d="seg.d"
          fill="none"
          :stroke="pipeToneStroke(seg.tone)"
          :stroke-width="PIPE_H_PX"
          stroke-linecap="butt"
          stroke-linejoin="miter"
        />
        <!-- Tint the non-interactive year connector curves too -->
        <path
          v-for="seg in pipeArcSegments"
          :key="seg.id"
          :d="seg.d"
          fill="none"
          :stroke="pipeToneStroke(seg.tone)"
          :stroke-width="PIPE_H_PX"
          stroke-linecap="butt"
          stroke-linejoin="miter"
        />
        <!-- Month boundaries inside the serpentine ribbon (always visible) -->
        <path
          v-for="seg in pipeMonthDividers"
          :key="seg.id"
          :d="seg.d"
          fill="none"
          stroke="var(--ui-bg)"
          :stroke-width="2"
          stroke-linecap="butt"
          shape-rendering="geometricPrecision"
        />
        <path
          v-for="seg in pipeMonthDividers"
          :key="`${seg.id}-ink`"
          :d="seg.d"
          fill="none"
          stroke="var(--milestones-divider)"
          stroke-width="1"
          stroke-linecap="butt"
          shape-rendering="geometricPrecision"
        />
        <!-- Current month marker -->
        <g v-if="currentMonthMarker">
          <circle
            :cx="currentMonthMarker.x"
            :cy="currentMonthMarker.y"
            r="2.75"
            fill="var(--color-white)"
          />
        </g>
        <!-- Hover highlight (on top; hides boundaries for a clean primary segment) -->
        <path
          v-if="hoverPipeD"
          :d="hoverPipeD"
          fill="none"
          stroke="var(--milestones-pipe-hover)"
          :stroke-width="PIPE_H_PX"
          stroke-linecap="butt"
          stroke-linejoin="miter"
          class="transition-opacity duration-150"
          :class="hoverPipeActive ? 'opacity-100' : 'opacity-0'"
        />
      </svg>

      <div class="flex flex-col" :style="{ gap: ROW_GAP_PX + 'px' }">
        <div
          v-for="row in rows"
          :key="row.id"
          :ref="(el) => setRowEl(row, el)"
          class="relative"
          :style="{ height: ROW_PX + 'px' }"
        >
          <div
            class="relative z-10 grid items-center"
            :style="{ gridTemplateColumns: `${GUTTER_PX}px ${gridWidthPx}px ${GUTTER_PX}px`, height: ROW_PX + 'px' }"
          >
          <!-- left gutter -->
          <div class="flex items-center justify-start">
            <div
              v-if="row.labelSide === 'left'"
              class="flex items-center gap-1.5"
              :style="{ transform: `translateY(${GUTTER_LABEL_OFFSET_PX}px)` }"
            >
              <div class="flex flex-col gap-0.5">
                <div class="text-xs font-semibold text-default leading-none">
                  {{ labelForRow(row).year }}
                </div>
                <div class="text-[11px] text-muted leading-none">
                  Age {{ labelForRow(row).age }}
                </div>
              </div>
              <UIcon
                name="i-lucide-arrow-right"
                class="h-3 w-3 text-muted"
                aria-hidden="true"
              />
            </div>
          </div>

          <!-- tiles -->
          <div class="relative flex items-center" :style="{ height: ROW_PX + 'px', width: gridWidthPx + 'px' }">
            <div class="relative" :style="{ width: gridWidthPx + 'px', height: ROW_PX + 'px' }">
              <!-- phase ribbon -->
              <div
                class="absolute left-0 right-0 top-0"
                :style="{ height: RIBBON_PX + 'px' }"
              >
                <div
                  v-for="seg in (phaseSegmentsByRowId.get(row.id) ?? [])"
                  :key="seg.id"
                  class="absolute cursor-default"
                  :class="seg.radiusClass"
                  :style="{
                    left: seg.left + 'px',
                    top: seg.top + 'px',
                    width: seg.width + 'px',
                    height: seg.height + 'px',
                    backgroundColor: seg.fill,
                    borderColor: seg.stroke,
                    borderWidth: seg.isHovered ? '1px' : '0px',
                    borderStyle: 'solid',
                    opacity: seg.isHovered ? '1' : '0.9'
                  }"
                  @mouseenter="emit('hover-phase', seg.phaseId)"
                  @mouseleave="emit('hover-phase', null)"
                ></div>
              </div>

              <!-- month tiles -->
              <div
                class="absolute left-0 right-0 bottom-0 z-10 grid items-center"
                :style="{
                  height: CELL_PX + 'px',
                  gridTemplateColumns: `repeat(${COLS}, ${cellWidthPx}px)`,
                  columnGap: '0px'
                }"
              >
                <template v-for="col1 in COLS" :key="`${row.year}-${col1}`">
                  <template v-if="monthForCol(row, col1) !== null">
                    <button
                      type="button"
                      class="group relative box-border h-full w-full rounded-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary/60"
                      :class="isKeyHovered(monthKey(row.year, monthForColUnsafe(row, col1))) ? 'ring-1 ring-inset ring-black/15 dark:ring-white/15' : ''"
                      @mouseenter="handleTileEnter($event, row.year, monthForColUnsafe(row, col1))"
                      @mouseleave="handleTileLeave(row.year, monthForColUnsafe(row, col1))"
                      @click="handleTileClick(row.year, monthForColUnsafe(row, col1))"
                    >
                      <!-- Past / current / future region tint (Design A) -->
                      <span
                        aria-hidden="true"
                        class="absolute inset-0 rounded-xs"
                        :class="toneBgClass(toneForYearMonth(row.year, monthForColUnsafe(row, col1)))"
                      />
                      <!-- Hover/active overlay (keeps the hover box within the month cell) -->
                      <span
                        aria-hidden="true"
                        class="absolute inset-0 rounded-xs bg-muted/0 transition-colors duration-150 group-hover:bg-muted/15"
                        :class="isKeyHovered(monthKey(row.year, monthForColUnsafe(row, col1))) ? 'bg-muted/20' : ''"
                      />
                      <!-- Memory markers (spread across cell width, then collapse to +N) -->
                      <template v-if="(memoryMarkerForKey(monthKey(row.year, monthForColUnsafe(row, col1)))?.count ?? 0) > 0">
                        <div
                          class="absolute inset-x-1 top-0.5 flex items-center pointer-events-none"
                          :class="(memoryMarkerForKey(monthKey(row.year, monthForColUnsafe(row, col1)))?.count ?? 0) === 1 ? 'justify-center' : 'justify-between'"
                        >
                          <span
                            v-for="(c, i) in (memoryMarkerForKey(monthKey(row.year, monthForColUnsafe(row, col1)))?.colorKeys ?? []).slice(0, 6)"
                            :key="`e-${row.year}-${col1}-${i}`"
                            class="text-[11px] leading-none"
                            :style="markerTextStyle(c)"
                          >✦</span>
                        </div>
                        <span
                          v-if="(memoryMarkerForKey(monthKey(row.year, monthForColUnsafe(row, col1)))?.count ?? 0) > 6"
                          class="absolute right-0.5 top-0.5 text-[10px] font-semibold leading-none text-muted"
                        >+{{ (memoryMarkerForKey(monthKey(row.year, monthForColUnsafe(row, col1)))?.count ?? 0) - 6 }}</span>
                      </template>

                      <!-- Plan markers (spread across cell width, then collapse to +N) -->
                      <template v-if="(planMarkerForKey(monthKey(row.year, monthForColUnsafe(row, col1)))?.count ?? 0) > 0">
                        <div
                          class="absolute inset-x-1 bottom-0.5 flex items-center pointer-events-none"
                          :class="(planMarkerForKey(monthKey(row.year, monthForColUnsafe(row, col1)))?.count ?? 0) === 1 ? 'justify-center' : 'justify-between'"
                        >
                          <span
                            v-for="(c, i) in (planMarkerForKey(monthKey(row.year, monthForColUnsafe(row, col1)))?.colorKeys ?? []).slice(0, 5)"
                            :key="`b-${row.year}-${col1}-${i}`"
                            class="h-1.5 w-1.5 rounded-full"
                            :style="markerBgStyle(c)"
                          />
                        </div>
                        <span
                          v-if="(planMarkerForKey(monthKey(row.year, monthForColUnsafe(row, col1)))?.count ?? 0) > 5"
                          class="absolute left-0.5 bottom-0.5 text-[10px] font-semibold leading-none text-muted"
                        >+{{ (planMarkerForKey(monthKey(row.year, monthForColUnsafe(row, col1)))?.count ?? 0) - 5 }}</span>
                      </template>
                    </button>
                  </template>
                  <div v-else class="h-full w-full" aria-hidden="true"></div>
                </template>
              </div>
            </div>
          </div>

          <!-- right gutter -->
          <div class="flex items-center justify-end text-right">
            <div
              v-if="row.labelSide === 'right'"
              class="flex items-center justify-end gap-1.5"
              :style="{ transform: `translateY(${GUTTER_LABEL_OFFSET_PX}px)` }"
            >
              <UIcon
                name="i-lucide-arrow-left"
                class="h-3 w-3 text-muted"
                aria-hidden="true"
              />
              <div class="flex flex-col gap-0.5">
                <div class="text-xs font-semibold text-default leading-none">
                  {{ labelForRow(row).year }}
                </div>
                <div class="text-[11px] text-muted leading-none">
                  Age {{ labelForRow(row).age }}
                </div>
              </div>
            </div>
          </div>
          </div>
        </div>
      </div>
      </div>
    </div>

    <!-- Sticky horizontal scrollbar helper (keeps horizontal scrolling accessible) -->
    <div
      v-if="showHorizontalScrollbar"
      class="milestones-scrollbar sticky bottom-0 z-40 w-full bg-default/85 backdrop-blur-sm ring-1 ring-default/10"
    >
      <div
        ref="scrollbarEl"
        class="milestones-scrollbar__inner h-4 w-full overflow-x-auto overflow-y-hidden"
        aria-hidden="true"
      >
        <div :style="{ width: frameWidthPx + 'px', height: '1px' }"></div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.milestones-canvas--hide-scrollbar {
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.milestones-canvas--hide-scrollbar::-webkit-scrollbar {
  width: 0;
  height: 0;
}

.milestones-scrollbar__inner {
  scrollbar-width: thin;
}
.milestones-scrollbar__inner::-webkit-scrollbar:horizontal {
  height: 10px;
}
.milestones-scrollbar__inner::-webkit-scrollbar:vertical {
  width: 0px;
}
</style>
