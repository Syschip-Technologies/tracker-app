<script setup lang="ts">
import type { MilestoneEvent, MilestonePhase } from '~~/lib/domain/milestones';
import {
  clampWeekForYear,
  getIsoWeekInfoUTC,
  parseDateKeyToUTC,
  utcDateToDateKey,
  weekEndUTC,
  weekStartUTC,
  weeksInIsoYear
} from '~~/lib/domain/milestonesLayout';

const props = defineProps<{
  birthDate: string;
  lifespanYears: number;
  timeZone: string | null;
  phases: MilestonePhase[];
  events: MilestoneEvent[];
  hoveredPhaseId: string | null;
  hoveredWeekKey: string | null;
}>();

const emit = defineEmits<{
  (e: 'hover-phase', id: string | null): void;
  (e: 'hover-week', key: string | null): void;
  (e: 'select-week', payload: { weekKey: string; weekYear: number; week: number; defaultEventDate: string }): void;
}>();

const CELL_PX = 14;
const COLS = 53;
const GUTTER_PX = 56;
const MIN_GAP_PX = 0;
const MAX_GAP_PX = 16;
const MAX_LIFESPAN_YEARS = 120;
const PIPE_H_PX = 10;
const ROW_GAP_PX = 4;

const addYearsUTC = (dateKey: string, years: number) => {
  const base = parseDateKeyToUTC(dateKey);
  const next = new Date(base.getTime());
  next.setUTCFullYear(next.getUTCFullYear() + years);
  return utcDateToDateKey(next);
};

const birthInfo = computed(() => getIsoWeekInfoUTC(props.birthDate));
const birthWeekYear = computed(() => birthInfo.value.year);
const birthWeek = computed(() => birthInfo.value.week);

const lifespanYearsClamped = computed(() => {
  return Math.max(1, Math.min(MAX_LIFESPAN_YEARS, Math.round(props.lifespanYears || 80)));
});

const endDateKey = computed(() => addYearsUTC(props.birthDate, lifespanYearsClamped.value));
const endInfo = computed(() => getIsoWeekInfoUTC(endDateKey.value));

type YearRow = {
  id: string;
  rowIndex: number;
  year: number;
  maxWeeks: number;
  startWeek: number;
  endWeek: number;
  direction: 'ltr' | 'rtl';
  labelSide: 'left' | 'right';
};

const viewportEl = ref<HTMLElement | null>(null);
const innerEl = ref<HTMLElement | null>(null);
const canvasWidthPx = ref(0);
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

const rowYears = computed(() => {
  const start = birthWeekYear.value;
  const end = endInfo.value.year;
  const count = Math.max(1, Math.min(MAX_LIFESPAN_YEARS, end - start + 1));
  return Array.from({ length: count }, (_v, idx) => start + idx);
});

const gapPx = computed(() => {
  const available = Math.max(0, canvasWidthPx.value - (GUTTER_PX * 2));
  const rawGap = (available - (COLS * CELL_PX)) / Math.max(1, (COLS - 1));
  if (!Number.isFinite(rawGap)) return MIN_GAP_PX;
  return Math.min(MAX_GAP_PX, Math.max(MIN_GAP_PX, Math.floor(rawGap)));
});
const stridePx = computed(() => CELL_PX + gapPx.value);
const gridWidthPx = computed(() => (COLS * CELL_PX) + (Math.max(0, COLS - 1) * gapPx.value));
const rowStridePx = computed(() => CELL_PX + ROW_GAP_PX);
const canvasHeightPx = computed(() => (rows.value.length * CELL_PX) + (Math.max(0, rows.value.length - 1) * ROW_GAP_PX));

const rows = computed<YearRow[]>(() => {
  const startYear = birthWeekYear.value;
  const startWeek = birthWeek.value;
  const endYear = endInfo.value.year;
  const endWeek = endInfo.value.week;

  const out: YearRow[] = [];
  rowYears.value.forEach((year, rowIndex) => {
    if (year < startYear || year > endYear) return;
    const maxWeeks = weeksInIsoYear(year);

    const rowStart = year === startYear ? clampWeekForYear(year, startWeek) : 1;
    const rowEnd = year === endYear ? clampWeekForYear(year, endWeek) : maxWeeks;
    if (rowEnd < rowStart) return;

    const direction: YearRow['direction'] = rowIndex % 2 === 0 ? 'ltr' : 'rtl';
    const labelSide: YearRow['labelSide'] = direction === 'ltr' ? 'left' : 'right';

    out.push({
      id: `${year}-${rowStart}-${rowEnd}-${maxWeeks}`,
      rowIndex,
      year,
      maxWeeks,
      startWeek: rowStart,
      endWeek: rowEnd,
      direction,
      labelSide
    });
  });

  return out;
});

const weekToCol = (direction: YearRow['direction'], week: number) => {
  // Cols are 1..53. For RTL, week 1 is rightmost.
  return direction === 'rtl' ? (COLS - week) : (week - 1);
};
const xForWeek = (direction: YearRow['direction'], week: number) => {
  const col = weekToCol(direction, week);
  return col * stridePx.value + (CELL_PX / 2);
};
const yForRow = (rowIndex: number) => {
  return rowIndex * rowStridePx.value + (CELL_PX / 2);
};

const pipePathD = computed(() => {
  if (!rows.value.length) return '';
  const endWeekEdge = COLS; // week 53 column (phantom for 52-week years)

  const parts: string[] = [];
  for (let i = 0; i < rows.value.length; i++) {
    const row = rows.value[i]!;
    const isFirst = i === 0;
    const isLast = i === rows.value.length - 1;
    const y = yForRow(row.rowIndex);

    const startWeek = isFirst ? row.startWeek : 1;
    const endWeek = isLast ? row.endWeek : endWeekEdge;

    const xStart = xForWeek(row.direction, startWeek);
    const xEnd = xForWeek(row.direction, endWeek);

    if (isFirst) {
      parts.push(`M ${xStart} ${y}`);
    } else {
      parts.push(`L ${xStart} ${y}`);
    }
    parts.push(`L ${xEnd} ${y}`);

    if (!isLast) {
      const yNext = yForRow(rows.value[i + 1]!.rowIndex);
      parts.push(`L ${xEnd} ${yNext}`);
    }
  }

  return parts.join(' ');
});

type PhaseSpan = {
  phase: MilestonePhase;
  startYear: number;
  startWeek: number;
  endYear: number;
  endWeek: number;
  startIdx: number;
  endIdx: number;
  track: number;
};

const yearOffsets = computed(() => {
  const map = new Map<number, number>();
  let sum = 0;
  for (const year of rowYears.value) {
    map.set(year, sum);
    sum += weeksInIsoYear(year);
  }
  return map;
});

const toGlobalWeekIndex = (weekYear: number, week: number) => {
  const offset = yearOffsets.value.get(weekYear);
  if (offset == null) return null;
  const clamped = clampWeekForYear(weekYear, week);
  return offset + (clamped - 1);
};

const phaseSpans = computed<PhaseSpan[]>(() => {
  const spans: Omit<PhaseSpan, 'track'>[] = [];
  for (const phase of props.phases ?? []) {
    const startInfo = getIsoWeekInfoUTC(phase.startDate);
    const endInfo = getIsoWeekInfoUTC(phase.endDate ?? phase.startDate);
    const startIdx = toGlobalWeekIndex(startInfo.year, startInfo.week);
    const endIdx = toGlobalWeekIndex(endInfo.year, endInfo.week);
    if (startIdx == null || endIdx == null) continue;
    const lo = Math.min(startIdx, endIdx);
    const hi = Math.max(startIdx, endIdx);
    spans.push({
      phase,
      startYear: startInfo.year,
      startWeek: startInfo.week,
      endYear: endInfo.year,
      endWeek: endInfo.week,
      startIdx: lo,
      endIdx: hi
    });
  }

  spans.sort((a, b) => (a.startIdx - b.startIdx) || (a.endIdx - b.endIdx) || a.phase.title.localeCompare(b.phase.title));

  const trackEnd: number[] = [];
  return spans.map((span) => {
    let track = trackEnd.findIndex((end) => end < span.startIdx);
    if (track === -1) {
      track = trackEnd.length;
      trackEnd.push(span.endIdx);
    } else {
      trackEnd[track] = span.endIdx;
    }
    return { ...span, track };
  });
});

const trackCount = computed(() => {
  const max = phaseSpans.value.reduce((acc, p) => Math.max(acc, p.track + 1), 0);
  return Math.max(1, max);
});

const trackHeightPx = computed(() => CELL_PX / trackCount.value);

const colorCssVar = (key: string | null | undefined) => {
  const safe = (key || 'violet').toLowerCase().replace(/[^a-z0-9-]/g, '');
  return `--ui-color-${safe}-500`;
};
const phaseFill = (phase: MilestonePhase) => `color-mix(in srgb, var(${colorCssVar(phase.colorKey)}) 22%, transparent)`;
const phaseStroke = (phase: MilestonePhase) => `color-mix(in srgb, var(${colorCssVar(phase.colorKey)}) 58%, transparent)`;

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
  isHovered: boolean;
};

const phaseSegments = computed<RowPhaseSegment[]>(() => {
  const out: RowPhaseSegment[] = [];
  for (const span of phaseSpans.value) {
    for (const row of rows.value) {
      const year = row.year;
      if (year < span.startYear || year > span.endYear) continue;

      const maxWeeks = row.maxWeeks;
      const rawStart = year === span.startYear ? clampWeekForYear(year, span.startWeek) : 1;
      const rawEnd = year === span.endYear ? clampWeekForYear(year, span.endWeek) : maxWeeks;

      const startWeek = Math.max(row.startWeek, rawStart);
      const endWeek = Math.min(Math.min(row.endWeek, maxWeeks), rawEnd);
      if (endWeek < startWeek) continue;

      const colStart = row.direction === 'rtl' ? (COLS - startWeek) : (startWeek - 1);
      const colEnd = row.direction === 'rtl' ? (COLS - endWeek) : (endWeek - 1);
      const left = Math.min(colStart, colEnd) * stridePx.value;
      const width = Math.abs(colEnd - colStart) * stridePx.value + CELL_PX;
      const top = span.track * trackHeightPx.value;

      out.push({
        id: `${span.phase.id}-${year}-${startWeek}-${endWeek}`,
        rowId: row.id,
        phaseId: span.phase.id,
        left,
        top,
        width,
        height: trackHeightPx.value,
        fill: phaseFill(span.phase),
        stroke: phaseStroke(span.phase),
        isHovered: props.hoveredPhaseId === span.phase.id
      });
    }
  }
  return out;
});

const eventCounts = computed(() => {
  const map = new Map<string, number>();
  for (const event of props.events ?? []) {
    const info = getIsoWeekInfoUTC(event.eventDate);
    const key = `${info.year}-W${info.week}`;
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return map;
});

const formatDate = (date: Date) => {
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: props.timeZone || undefined,
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
    return fmt.format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
};

const hoveredKeyLocal = ref<string | null>(null);
const tooltip = ref<{ x: number; y: number; text: string } | null>(null);

const isKeyHovered = (key: string) => {
  return key === hoveredKeyLocal.value || key === props.hoveredWeekKey;
};

const handleTileEnter = (evt: MouseEvent, weekYear: number, week: number) => {
  const key = `${weekYear}-W${week}`;
  hoveredKeyLocal.value = key;
  emit('hover-week', key);

  const el = evt.currentTarget as HTMLElement | null;
  const host = innerEl.value;
  if (!el || !host) return;
  const hostRect = host.getBoundingClientRect();
  const tileRect = el.getBoundingClientRect();
  const start = weekStartUTC(weekYear, week);
  const end = weekEndUTC(weekYear, week);
  tooltip.value = {
    x: tileRect.left - hostRect.left + tileRect.width / 2,
    y: tileRect.top - hostRect.top,
    text: `${key} · ${formatDate(start)} – ${formatDate(end)}`
  };
};

const handleTileLeave = (weekYear: number, week: number) => {
  hoveredKeyLocal.value = null;
  tooltip.value = null;
  emit('hover-week', null);
};

const handleTileClick = (weekYear: number, week: number) => {
  const start = weekStartUTC(weekYear, week);
  emit('select-week', {
    weekKey: `${weekYear}-W${week}`,
    weekYear,
    week,
    defaultEventDate: start.toISOString().slice(0, 10)
  });
};

const labelForRow = (row: YearRow) => {
  const age = row.year - birthWeekYear.value;
  return { year: row.year, age };
};

const weekForCol = (row: YearRow, col1: number) => {
  return row.direction === 'rtl' ? (COLS - (col1 - 1)) : col1;
};
const isWeekRenderable = (row: YearRow, week: number) => {
  return week >= row.startWeek && week <= row.endWeek && week <= row.maxWeeks;
};
const weekKey = (year: number, week: number) => `${year}-W${week}`;
</script>

<template>
  <div ref="viewportEl" class="milestones-canvas w-full h-full overflow-x-auto overflow-y-visible">
    <div ref="innerEl" class="relative">
      <!-- Continuous serpentine pipe (behind tiles) -->
      <svg
        class="absolute top-0 pointer-events-none"
        :width="gridWidthPx"
        :height="canvasHeightPx"
        :style="{ left: GUTTER_PX + 'px' }"
      >
        <path
          :d="pipePathD"
          fill="none"
          stroke="currentColor"
          class="text-muted/45 dark:text-muted/25"
          :stroke-width="PIPE_H_PX"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>

      <div class="flex flex-col" :style="{ gap: ROW_GAP_PX + 'px' }">
        <div
          v-for="row in rows"
          :key="row.id"
          class="grid items-center"
          :style="{ gridTemplateColumns: `${GUTTER_PX}px 1fr ${GUTTER_PX}px` }"
        >
          <!-- left gutter -->
          <div class="flex items-center justify-start">
            <div v-if="row.labelSide === 'left'" class="flex flex-col gap-0.5">
              <div class="text-xs font-semibold text-default leading-none">
                {{ labelForRow(row).year }}
              </div>
              <div class="text-[11px] text-muted leading-none">
                Age {{ labelForRow(row).age }}
              </div>
            </div>
          </div>

          <!-- tiles -->
          <div class="relative" :style="{ height: CELL_PX + 'px' }">
            <div class="relative" :style="{ width: gridWidthPx + 'px', height: CELL_PX + 'px' }">
              <!-- phase tracks -->
              <div class="absolute inset-0">
                <div
                  v-for="seg in phaseSegments.filter((s) => s.rowId === row.id)"
                  :key="seg.id"
                  class="absolute rounded-sm cursor-default"
                  :style="{
                    left: seg.left + 'px',
                    top: seg.top + 'px',
                    width: seg.width + 'px',
                    height: seg.height + 'px',
                    backgroundColor: seg.fill,
                    borderColor: seg.stroke,
                    borderWidth: seg.isHovered ? '1px' : '0px',
                    borderStyle: 'solid',
                    opacity: seg.isHovered ? '1' : '0.75'
                  }"
                  @mouseenter="emit('hover-phase', seg.phaseId)"
                  @mouseleave="emit('hover-phase', null)"
                ></div>
              </div>

              <div
                class="relative z-10 grid"
                :style="{
                  gridTemplateColumns: `repeat(${COLS}, ${CELL_PX}px)`,
                  columnGap: gapPx + 'px'
                }"
              >
                <template v-for="col1 in COLS" :key="`${row.year}-${col1}`">
                  <template v-if="isWeekRenderable(row, weekForCol(row, col1))">
                    <button
                      type="button"
                      class="relative box-border h-[14px] w-[14px] rounded-full border border-dotted border-transparent transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary/60"
                      :class="isKeyHovered(weekKey(row.year, weekForCol(row, col1))) ? 'border-white drop-shadow-[0_0_0.75px_rgba(0,0,0,0.55)]' : 'hover:border-white/80 hover:drop-shadow-[0_0_0.75px_rgba(0,0,0,0.45)]'"
                      @mouseenter="handleTileEnter($event, row.year, weekForCol(row, col1))"
                      @mouseleave="handleTileLeave(row.year, weekForCol(row, col1))"
                      @click="handleTileClick(row.year, weekForCol(row, col1))"
                    >
                      <span
                        v-if="(eventCounts.get(weekKey(row.year, weekForCol(row, col1))) ?? 0) > 0"
                        class="absolute inset-0 flex items-center justify-center text-[11px] text-muted"
                      >
                        ✦
                      </span>
                      <span
                        v-if="(eventCounts.get(weekKey(row.year, weekForCol(row, col1))) ?? 0) > 1"
                        class="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-black/70 px-1 text-[10px] font-semibold text-white"
                      >
                        {{ eventCounts.get(weekKey(row.year, weekForCol(row, col1))) }}
                      </span>
                    </button>
                  </template>
                  <div v-else class="h-[14px] w-[14px]" aria-hidden="true"></div>
                </template>
              </div>
            </div>
          </div>

          <!-- right gutter -->
          <div class="flex items-center justify-end text-right">
            <div v-if="row.labelSide === 'right'" class="flex flex-col gap-0.5">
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

      <div
        v-if="tooltip"
        class="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-full rounded-md bg-black/70 px-2 py-1 text-[11px] text-white backdrop-blur"
        :style="{ left: tooltip.x + 'px', top: tooltip.y + 'px' }"
      >
        {{ tooltip.text }}
      </div>
    </div>
  </div>
</template>

<style scoped>
.milestones-canvas {
  scrollbar-width: none;
  -ms-overflow-style: none;
}
.milestones-canvas::-webkit-scrollbar {
  width: 0;
  height: 0;
}
</style>
