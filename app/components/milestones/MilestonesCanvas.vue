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
const GUTTER_PX = 64;
const MIN_GAP_PX = 0;
const MAX_GAP_PX = 16;
const MAX_LIFESPAN_YEARS = 120;
const PIPE_H_PX = 10;
const ROW_GAP_PX = 4; // must match parent spacing between rows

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
  startWeek: number;
  endWeek: number;
  weekCount: number;
  direction: 'ltr' | 'rtl';
  labelSide: 'left' | 'right';
  weeks: number[]; // render order left->right
  gapPx: number;
  edgePx: number;
  stridePx: number;
  contentWidthPx: number;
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

const rows = computed<YearRow[]>(() => {
  const startYear = birthWeekYear.value;
  const startWeek = birthWeek.value;
  const endYear = endInfo.value.year;
  const endWeek = endInfo.value.week;

  const available = Math.max(0, canvasWidthPx.value - (GUTTER_PX * 2));

  const out: YearRow[] = [];
  rowYears.value.forEach((year, rowIndex) => {
    if (year < startYear || year > endYear) return;
    const maxWeeks = weeksInIsoYear(year);

    const rowStart = year === startYear ? clampWeekForYear(year, startWeek) : 1;
    const rowEnd = year === endYear ? clampWeekForYear(year, endWeek) : maxWeeks;
    const weekCount = Math.max(0, rowEnd - rowStart + 1);
    if (weekCount <= 0) return;

    const direction: YearRow['direction'] = rowIndex % 2 === 0 ? 'ltr' : 'rtl';
    const labelSide: YearRow['labelSide'] = direction === 'ltr' ? 'left' : 'right';

    const rawGap = (available - weekCount * CELL_PX) / (weekCount + 1);
    const gapPx = Math.min(MAX_GAP_PX, Math.max(MIN_GAP_PX, Math.floor(rawGap)));
    const edgePx = gapPx;
    const stridePx = CELL_PX + gapPx;
    const contentWidthPx = weekCount * CELL_PX + Math.max(0, weekCount - 1) * gapPx + edgePx * 2;

    const asc = Array.from({ length: weekCount }, (_v, i) => rowStart + i);
    const weeks = direction === 'ltr' ? asc : [...asc].reverse();

    out.push({
      id: `${year}-${rowStart}-${rowEnd}`,
      rowIndex,
      year,
      startWeek: rowStart,
      endWeek: rowEnd,
      weekCount,
      direction,
      labelSide,
      weeks,
      gapPx,
      edgePx,
      stridePx,
      contentWidthPx
    });
  });

  return out;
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

      const maxWeeks = weeksInIsoYear(year);
      const rawStart = year === span.startYear ? clampWeekForYear(year, span.startWeek) : 1;
      const rawEnd = year === span.endYear ? clampWeekForYear(year, span.endWeek) : maxWeeks;

      const startWeek = Math.max(row.startWeek, rawStart);
      const endWeek = Math.min(row.endWeek, rawEnd);
      if (endWeek < startWeek) continue;

      const localStart = startWeek - row.startWeek;
      const localEnd = endWeek - row.startWeek;
      const physStart = row.direction === 'rtl' ? (row.weekCount - 1 - localStart) : localStart;
      const physEnd = row.direction === 'rtl' ? (row.weekCount - 1 - localEnd) : localEnd;

      const left = row.edgePx + Math.min(physStart, physEnd) * row.stridePx;
      const width = Math.abs(physEnd - physStart) * row.stridePx + CELL_PX;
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

const pipeTopPx = computed(() => Math.max(0, Math.floor((CELL_PX - PIPE_H_PX) / 2)));
</script>

<template>
  <div ref="viewportEl" class="milestones-canvas w-full h-full overflow-x-auto overflow-y-visible">
    <div ref="innerEl" class="relative">
      <div class="space-y-1">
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
          <div class="relative flex" :style="{ height: CELL_PX + 'px' }" :class="row.direction === 'rtl' ? 'justify-end' : 'justify-start'">
            <div
              class="relative"
              :style="{ width: row.contentWidthPx + 'px', height: CELL_PX + 'px', paddingLeft: row.edgePx + 'px', paddingRight: row.edgePx + 'px' }"
            >
              <!-- serpentine ribbon (pipe) -->
              <div
                class="absolute inset-x-0 pointer-events-none rounded-full bg-muted/45 dark:bg-muted/20"
                :style="{ top: pipeTopPx + 'px', height: PIPE_H_PX + 'px' }"
              ></div>
              <div
                v-if="row.rowIndex < rows.length - 1"
                class="absolute pointer-events-none rounded-full bg-muted/45 dark:bg-muted/20"
                :class="row.direction === 'ltr' ? 'right-0' : 'left-0'"
                :style="{ top: pipeTopPx + 'px', width: PIPE_H_PX + 'px', height: (CELL_PX + ROW_GAP_PX) + 'px' }"
              ></div>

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

              <div class="relative z-10 flex items-center" :style="{ columnGap: row.gapPx + 'px' }">
                <button
                  v-for="week in row.weeks"
                  :key="`${row.year}-W${week}`"
                  type="button"
                  class="relative box-border h-[14px] w-[14px] rounded-full border border-dotted border-transparent transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary/60"
                  :class="isKeyHovered(`${row.year}-W${week}`) ? 'border-white/85' : 'hover:border-white/70'"
                  @mouseenter="handleTileEnter($event, row.year, week)"
                  @mouseleave="handleTileLeave(row.year, week)"
                  @click="handleTileClick(row.year, week)"
                >
                  <span
                    v-if="(eventCounts.get(`${row.year}-W${week}`) ?? 0) > 0"
                    class="absolute inset-0 flex items-center justify-center text-[11px] text-muted"
                  >
                    ✦
                  </span>
                  <span
                    v-if="(eventCounts.get(`${row.year}-W${week}`) ?? 0) > 1"
                    class="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-black/70 px-1 text-[10px] font-semibold text-white"
                  >
                    {{ eventCounts.get(`${row.year}-W${week}`) }}
                  </span>
                </button>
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
