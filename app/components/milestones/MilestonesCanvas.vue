<script setup lang="ts">
import type { MilestoneEvent, MilestonePhase } from '~~/lib/domain/milestones';
import {
  WEEKS_PER_YEAR_MAX,
  clampWeekForYear,
  getIsoWeekInfoUTC,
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

const CELL = 14;
const GAP = 3;
const ROW_STRIDE = CELL + GAP;
const COL_STRIDE = CELL + GAP;

const baseWeekYear = computed(() => getIsoWeekInfoUTC(props.birthDate).year);
const rowYears = computed(() => {
  const start = baseWeekYear.value;
  const count = Math.max(1, Math.min(120, Math.round(props.lifespanYears || 80)));
  return Array.from({ length: count }, (_v, idx) => start + idx);
});

const canvasWidth = computed(() => WEEKS_PER_YEAR_MAX * CELL + (WEEKS_PER_YEAR_MAX - 1) * GAP);
const canvasHeight = computed(() => rowYears.value.length * CELL + (rowYears.value.length - 1) * GAP);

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

const trackHeight = computed(() => CELL / trackCount.value);

const colorCssVar = (key: string | null | undefined) => {
  const safe = (key || 'violet').toLowerCase().replace(/[^a-z0-9-]/g, '');
  return `--ui-color-${safe}-500`;
};
const phaseFill = (phase: MilestonePhase) => `color-mix(in srgb, var(${colorCssVar(phase.colorKey)}) 22%, transparent)`;
const phaseStroke = (phase: MilestonePhase) => `color-mix(in srgb, var(${colorCssVar(phase.colorKey)}) 58%, transparent)`;

type PhaseSegment = {
  id: string;
  phaseId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  stroke: string;
  isHovered: boolean;
};

const phaseSegments = computed<PhaseSegment[]>(() => {
  const out: PhaseSegment[] = [];
  for (const span of phaseSpans.value) {
    for (let row = 0; row < rowYears.value.length; row++) {
      const year = rowYears.value[row];
      if (year < span.startYear || year > span.endYear) continue;
      const maxWeeks = weeksInIsoYear(year);
      const startWeek = year === span.startYear ? clampWeekForYear(year, span.startWeek) : 1;
      const endWeek = year === span.endYear ? clampWeekForYear(year, span.endWeek) : maxWeeks;
      if (endWeek < startWeek) continue;

      const startIdx = (startWeek - 1);
      const endIdx = (endWeek - 1);
      const evenRow = row % 2 === 0;
      const physStart = evenRow ? startIdx : (WEEKS_PER_YEAR_MAX - 1 - startIdx);
      const physEnd = evenRow ? endIdx : (WEEKS_PER_YEAR_MAX - 1 - endIdx);
      const x1 = physStart * COL_STRIDE;
      const x2 = physEnd * COL_STRIDE;
      const x = Math.min(x1, x2);
      const width = Math.abs(x2 - x1) + CELL;

      const y = row * ROW_STRIDE + span.track * trackHeight.value;
      const height = trackHeight.value;

      out.push({
        id: `${span.phase.id}-${year}-${startWeek}-${endWeek}`,
        phaseId: span.phase.id,
        x,
        y,
        width,
        height,
        fill: phaseFill(span.phase),
        stroke: phaseStroke(span.phase),
        isHovered: props.hoveredPhaseId === span.phase.id
      });
    }
  }

  return out;
});

type EventCell = {
  key: string; // `${year}-W${week}`
  weekYear: number;
  week: number;
  row: number;
  col: number; // physical column (0..52)
  x: number;
  y: number;
  count: number;
  isHovered: boolean;
};

const eventCells = computed<EventCell[]>(() => {
  const map = new Map<string, { weekYear: number; week: number; count: number }>();
  for (const event of props.events ?? []) {
    const info = getIsoWeekInfoUTC(event.eventDate);
    const key = `${info.year}-W${info.week}`;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(key, { weekYear: info.year, week: info.week, count: 1 });
    }
  }

  const out: EventCell[] = [];
  for (const [key, value] of map.entries()) {
    const row = rowYears.value.indexOf(value.weekYear);
    if (row === -1) continue;
    const maxWeeks = weeksInIsoYear(value.weekYear);
    if (value.week < 1 || value.week > maxWeeks) continue;

    const evenRow = row % 2 === 0;
    const weekIndex = value.week - 1;
    const col = evenRow ? weekIndex : (WEEKS_PER_YEAR_MAX - 1 - weekIndex);
    const x = col * COL_STRIDE;
    const y = row * ROW_STRIDE;

    out.push({
      key,
      weekYear: value.weekYear,
      week: value.week,
      row,
      col,
      x,
      y,
      count: value.count,
      isHovered: props.hoveredWeekKey === key
    });
  }
  return out;
});

const hoveredCell = ref<{ row: number; col: number; key: string } | null>(null);
const tooltip = ref<{ x: number; y: number; text: string } | null>(null);

const externalHoveredCell = computed(() => {
  const key = props.hoveredWeekKey;
  if (!key) return null;
  const match = /^(\d{4})-W(\d{1,2})$/.exec(key);
  if (!match) return null;

  const weekYear = Number.parseInt(match[1]!, 10);
  const week = Number.parseInt(match[2]!, 10);
  if (!Number.isFinite(weekYear) || !Number.isFinite(week)) return null;

  const row = rowYears.value.indexOf(weekYear);
  if (row === -1) return null;

  const maxWeeks = weeksInIsoYear(weekYear);
  if (week < 1 || week > maxWeeks) return null;

  const evenRow = row % 2 === 0;
  const weekIndex = week - 1;
  const col = evenRow ? weekIndex : (WEEKS_PER_YEAR_MAX - 1 - weekIndex);
  return { row, col, key };
});

const renderedHighlightCell = computed(() => hoveredCell.value ?? externalHoveredCell.value);
const renderedTooltip = computed(() => {
  if (tooltip.value) return tooltip.value;
  const ext = externalHoveredCell.value;
  if (!ext) return null;
  const match = /^(\d{4})-W(\d{1,2})$/.exec(ext.key);
  if (!match) return null;
  const weekYear = Number.parseInt(match[1]!, 10);
  const week = Number.parseInt(match[2]!, 10);
  const start = weekStartUTC(weekYear, week);
  const end = weekEndUTC(weekYear, week);
  return {
    x: ext.col * COL_STRIDE + CELL / 2,
    y: ext.row * ROW_STRIDE,
    text: `${ext.key} · ${formatDate(start)} – ${formatDate(end)}`
  };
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

const handleMove = (evt: MouseEvent) => {
  const el = evt.currentTarget as HTMLElement | null;
  if (!el) return;
  const rect = el.getBoundingClientRect();
  const x = evt.clientX - rect.left;
  const y = evt.clientY - rect.top;

  const col = Math.floor(x / COL_STRIDE);
  const row = Math.floor(y / ROW_STRIDE);
  if (col < 0 || col >= WEEKS_PER_YEAR_MAX || row < 0 || row >= rowYears.value.length) {
    hoveredCell.value = null;
    tooltip.value = null;
    emit('hover-week', null);
    return;
  }

  const weekYear = rowYears.value[row];
  const weekIndex = (row % 2 === 0) ? col : (WEEKS_PER_YEAR_MAX - 1 - col);
  const week = weekIndex + 1;
  const maxWeeks = weeksInIsoYear(weekYear);
  if (week > maxWeeks) {
    hoveredCell.value = null;
    tooltip.value = null;
    emit('hover-week', null);
    return;
  }

  const key = `${weekYear}-W${week}`;
  hoveredCell.value = { row, col, key };
  emit('hover-week', key);

  const start = weekStartUTC(weekYear, week);
  const end = weekEndUTC(weekYear, week);
  tooltip.value = {
    x: col * COL_STRIDE + CELL / 2,
    y: row * ROW_STRIDE,
    text: `${key} · ${formatDate(start)} – ${formatDate(end)}`
  };
};

const handleLeave = () => {
  hoveredCell.value = null;
  tooltip.value = null;
  emit('hover-week', null);
};

const handlePhaseEnter = (id: string) => emit('hover-phase', id);
const handlePhaseLeave = () => emit('hover-phase', null);

const handleClick = () => {
  const cell = hoveredCell.value;
  if (!cell) return;
  const match = /^(\d{4})-W(\d{1,2})$/.exec(cell.key);
  if (!match) return;
  const weekYear = Number.parseInt(match[1]!, 10);
  const week = Number.parseInt(match[2]!, 10);
  if (!Number.isFinite(weekYear) || !Number.isFinite(week)) return;

  const start = weekStartUTC(weekYear, week);
  const defaultEventDate = start.toISOString().slice(0, 10);
  emit('select-week', { weekKey: cell.key, weekYear, week, defaultEventDate });
};
</script>

<template>
  <div class="rounded-lg border border-muted bg-default overflow-auto">
    <div class="min-w-[980px]">
      <div class="px-3 py-2 border-b border-muted flex items-center justify-between">
        <div class="text-sm font-medium text-default">
          Life Flow
        </div>
        <div class="text-xs text-muted">
          Weeks run Mon–Sun · {{ rowYears[0] }}–{{ rowYears[rowYears.length - 1] }}
        </div>
      </div>

      <div
        class="relative"
        :style="{ width: canvasWidth + 'px', height: canvasHeight + 'px' }"
        @mousemove="handleMove"
        @mouseleave="handleLeave"
        @click="handleClick"
      >
        <svg
          :width="canvasWidth"
          :height="canvasHeight"
          class="absolute inset-0"
          role="img"
          aria-label="Milestones life flow"
        >
          <defs>
            <pattern id="milestones-grid" :width="COL_STRIDE" :height="ROW_STRIDE" patternUnits="userSpaceOnUse">
              <rect
                :width="CELL"
                :height="CELL"
                x="0"
                y="0"
                fill="transparent"
                stroke="rgba(148,163,184,0.14)"
                stroke-width="1"
              />
            </pattern>
          </defs>

          <rect :width="canvasWidth" :height="canvasHeight" fill="url(#milestones-grid)" />

          <template v-for="(year, row) in rowYears" :key="year">
            <rect
              v-if="weeksInIsoYear(year) === 52"
              :x="(row % 2 === 0 ? (WEEKS_PER_YEAR_MAX - 1) : 0) * COL_STRIDE"
              :y="row * ROW_STRIDE"
              :width="CELL"
              :height="CELL"
              fill="rgba(148,163,184,0.10)"
            />
          </template>

          <g>
            <rect
              v-for="seg in phaseSegments"
              :key="seg.id"
              :x="seg.x"
              :y="seg.y"
              :width="seg.width"
              :height="seg.height"
              :fill="seg.fill"
              :stroke="seg.stroke"
              :stroke-width="seg.isHovered ? 1 : 0"
              :opacity="seg.isHovered ? 1 : 0.75"
              rx="3"
              @mouseenter="handlePhaseEnter(seg.phaseId)"
              @mouseleave="handlePhaseLeave"
            />
          </g>

          <g>
            <template v-for="cell in eventCells" :key="cell.key">
              <text
                :x="cell.x + CELL / 2"
                :y="cell.y + CELL / 2 + 4"
                text-anchor="middle"
                font-size="12"
                fill="rgba(148,163,184,0.95)"
                :opacity="cell.isHovered ? 1 : 0.75"
              >
                ✦
              </text>
              <template v-if="cell.count > 1">
                <circle
                  :cx="cell.x + CELL - 2"
                  :cy="cell.y + 2"
                  r="7"
                  fill="rgba(15,23,42,0.72)"
                />
                <text
                  :x="cell.x + CELL - 2"
                  :y="cell.y + 6"
                  text-anchor="middle"
                  font-size="9"
                  fill="white"
                >
                  {{ cell.count }}
                </text>
              </template>
            </template>
          </g>

          <rect
            v-if="renderedHighlightCell"
            :x="renderedHighlightCell.col * COL_STRIDE"
            :y="renderedHighlightCell.row * ROW_STRIDE"
            :width="CELL"
            :height="CELL"
            fill="transparent"
            stroke="rgba(99,102,241,0.9)"
            stroke-width="2"
            rx="3"
          />
        </svg>

        <div
          v-if="renderedTooltip"
          class="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md bg-black/70 px-2 py-1 text-[11px] text-white backdrop-blur"
          :style="{ left: renderedTooltip.x + 'px', top: renderedTooltip.y + 'px' }"
        >
          {{ renderedTooltip.text }}
        </div>
      </div>
    </div>
  </div>
</template>
