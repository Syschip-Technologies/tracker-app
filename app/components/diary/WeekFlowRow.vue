<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch, nextTick } from 'vue';
import DiaryCard from '~/components/diary/DiaryCard.vue';
import type { DayEntry } from '../../../lib/domain/appData';

type WeekMeta = {
  id: string;
  weekNumber: number;
  days: string[];
  direction: 'ltr' | 'rtl';
};

const props = defineProps<{
  week: WeekMeta;
  getDay: (dateKey: string) => DayEntry | undefined;
  today: string;
}>();

const emit = defineEmits<{
  'open-day': [dateKey: string];
}>();

const MIN_LINES = 2;
const MAX_LINES = 5;
const WIDTH_TOLERANCE = 1;
const GAP_SIZE_PX = 8; // Tailwind gap-2
const MAX_CARD_WIDTH = 640;
const TWO_LINE_TARGET_WIDTH = 156; // target width that comfortably fits two lines
const EMPTY_CARD_TARGET = 74;
const EMPTY_CARD_MIN = 56;
const HORIZONTAL_PADDING = 24; // Reserve space on left and right to match other views
const MIN_CONTENT_WIDTH = 48;
const HEADER_MIN_WIDTH = 70;
const MIN_CARD_WIDTH = Math.max(MIN_CONTENT_WIDTH, HEADER_MIN_WIDTH);
const CARD_TEXT_PADDING = 24;
const TEXT_EDGE_BUFFER = 12;
const FONT_SPEC = '14px Outfit, sans-serif';
const DAYS_IN_WEEK = 7; // Always calculate widths as if full week for consistency

const lineCount = ref<number>(MIN_LINES);
const rowRef = ref<HTMLDivElement | null>(null);
const containerRef = ref<HTMLDivElement | null>(null);
const baseWidth = ref<number>(TWO_LINE_TARGET_WIDTH);
const emptyWidth = ref<number>(EMPTY_CARD_TARGET);
const maxWidth = ref<number>(MAX_CARD_WIDTH);
const calculatedWidths = ref<Record<string, number>>({});
let resizeObserver: ResizeObserver | null = null;
let logicalOverflow = false;

let measuring = false;
let queuedMeasurement = false;
let queuedReset = false;

const isEntryEmpty = (entry?: DayEntry | null) => {
  if (!entry) return true;
  const text = entry.text?.trim() ?? '';
  const diary = entry.diaryEntry?.trim() ?? '';
  const habits = entry.completedHabits?.length ?? 0;
  return text.length === 0 && diary.length === 0 && habits === 0;
};

const fitsWithinRow = () => !logicalOverflow;

let measureCanvas: HTMLCanvasElement | null = null;
let measureContext: CanvasRenderingContext2D | null = null;
let spaceWidth = 4;

const ensureMeasureContext = () => {
  if (!import.meta.client) {
    return null;
  }

  if (!measureCanvas) {
    measureCanvas = document.createElement('canvas');
  }

  if (!measureContext && measureCanvas) {
    measureContext = measureCanvas.getContext('2d');
    if (measureContext) {
      measureContext.font = FONT_SPEC;
      spaceWidth = measureContext.measureText(' ').width || 4;
    }
  }

  return measureContext;
};

const calculateLinesForWidth = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number) => {
  const trimmed = text.trim();
  if (!trimmed) {
    return 1;
  }

  if (maxWidth <= 0) {
    return Number.POSITIVE_INFINITY;
  }

  const words = trimmed.split(/\s+/);
  let lines = 1;
  let currentWidth = 0;

  for (const word of words) {
    if (!word) {
      continue;
    }

    const wordWidth = ctx.measureText(word).width;

    if (wordWidth > maxWidth) {
      return Number.POSITIVE_INFINITY;
    }

    if (currentWidth === 0) {
      currentWidth = wordWidth;
      continue;
    }

    if (currentWidth + spaceWidth + wordWidth <= maxWidth) {
      currentWidth += spaceWidth + wordWidth;
    } else {
      lines++;
      currentWidth = wordWidth;
    }
  }

  return lines;
};

const measureContentWidth = (text: string, lines: number) => {
  const trimmed = text.trim();
  if (!trimmed) {
    return MIN_CARD_WIDTH;
  }

  const ctx = ensureMeasureContext();
  if (!ctx) {
    return Math.max(MIN_CARD_WIDTH, Math.min(TWO_LINE_TARGET_WIDTH, MAX_CARD_WIDTH));
  }

  ctx.font = FONT_SPEC;

  let left = MIN_CARD_WIDTH;
  let right = MAX_CARD_WIDTH;
  let best = MAX_CARD_WIDTH;

  while (left <= right) {
    const mid = Math.floor((left + right) / 2);
  const available = Math.max(0, mid - CARD_TEXT_PADDING - TEXT_EDGE_BUFFER);
    const neededLines = calculateLinesForWidth(ctx, trimmed, available);

    if (neededLines <= lines) {
      best = mid;
      right = mid - 1;
    } else {
      left = mid + 1;
    }
  }

  return Math.max(MIN_CARD_WIDTH, Math.min(best, MAX_CARD_WIDTH));
};

const applyLineCount = async (value: number) => {
  const clamped = Math.max(MIN_LINES, Math.min(MAX_LINES, value));
  if (lineCount.value !== clamped) {
    lineCount.value = clamped;
  }
  updateSizingForLines(clamped);
  await nextTick();
};

const ensureRowFits = async (reset: boolean) => {
  if (!import.meta.client) {
    return;
  }

  if (measuring) {
    return;
  }

  const row = rowRef.value;
  if (!row) {
    return;
  }

  measuring = true;
  try {
    await nextTick();

    const start = reset ? MIN_LINES : Math.max(MIN_LINES, Math.min(MAX_LINES, lineCount.value));

    for (let lines = start; lines <= MAX_LINES; lines++) {
      await applyLineCount(lines);
      if (fitsWithinRow()) {
        lastKnownWidth = containerRef.value?.getBoundingClientRect().width ?? lastKnownWidth;
        return;
      }
    }

    await applyLineCount(MAX_LINES);
    lastKnownWidth = containerRef.value?.getBoundingClientRect().width ?? lastKnownWidth;
  } finally {
    measuring = false;
  }
};

const updateSizingForLines = (lines: number) => {
  const rawContainerWidth = rowRef.value?.clientWidth ?? containerRef.value?.clientWidth ?? lastKnownWidth ?? 0;
  const containerWidth = Math.max(0, rawContainerWidth - (HORIZONTAL_PADDING * 2));
  const actualDaysInWeek = props.week.days.length;
  const totalGap = Math.max(0, (actualDaysInWeek - 1) * GAP_SIZE_PX);
  const availableForCards = Math.max(0, containerWidth - totalGap);

  if (availableForCards <= 0) {
    calculatedWidths.value = props.week.days.reduce<Record<string, number>>((acc, dateKey) => {
      acc[dateKey] = MIN_CARD_WIDTH;
      return acc;
    }, {});
    baseWidth.value = MIN_CARD_WIDTH;
    emptyWidth.value = MIN_CARD_WIDTH;
    maxWidth.value = MAX_CARD_WIDTH;
    logicalOverflow = true;
    return;
  }

  let emptyCount = 0;
  let contentCount = 0;
  const entryCache: Record<string, DayEntry | undefined> = {};

  for (const dateKey of props.week.days) {
    const entry = props.getDay(dateKey);
    entryCache[dateKey] = entry;
    if (!entry || isEntryEmpty(entry)) {
      emptyCount += 1;
    } else {
      contentCount += 1;
    }
  }

  let emptyWidthCandidate = Math.min(
    EMPTY_CARD_TARGET,
    Math.floor(availableForCards / DAYS_IN_WEEK)
  );
  emptyWidthCandidate = Math.max(EMPTY_CARD_MIN, emptyWidthCandidate);

  const sharedSlotWidth = Math.max(MIN_CARD_WIDTH, Math.floor(availableForCards / Math.max(DAYS_IN_WEEK, 1)));

  if (contentCount === 0) {
    const widthMap = props.week.days.reduce<Record<string, number>>((acc, dateKey) => {
      acc[dateKey] = Math.max(HEADER_MIN_WIDTH, emptyWidthCandidate);
      return acc;
    }, {});
    calculatedWidths.value = widthMap;
    emptyWidth.value = Math.max(HEADER_MIN_WIDTH, emptyWidthCandidate);
    baseWidth.value = Math.max(MIN_CARD_WIDTH, Math.floor(availableForCards / Math.max(actualDaysInWeek, 1)));
    maxWidth.value = MAX_CARD_WIDTH;
    logicalOverflow = false;
    return;
  }

  const widthsMap: Record<string, number> = {};
  let totalMeasured = 0;
  const growableKeys: string[] = [];

  for (const dateKey of props.week.days) {
    const entry = entryCache[dateKey];

    if (!entry || isEntryEmpty(entry)) {
      widthsMap[dateKey] = Math.max(HEADER_MIN_WIDTH, emptyWidthCandidate);
      totalMeasured += widthsMap[dateKey];
      continue;
    }

    let measuredWidth = measureContentWidth(entry.text ?? '', lines);
    if (lines === MIN_LINES) {
      measuredWidth = Math.max(sharedSlotWidth, measuredWidth);
    }
    const widthValue = Math.max(MIN_CARD_WIDTH, measuredWidth);
    widthsMap[dateKey] = widthValue;
    totalMeasured += widthValue;
    if (widthValue < MAX_CARD_WIDTH - 0.5) {
      growableKeys.push(dateKey);
    }
  }

  // Distribute any leftover space across growable content cards when the row already needs extra height.
  const shouldFillRow = lines > MIN_LINES;
  let remaining = Math.max(0, availableForCards - totalMeasured);
  if (shouldFillRow && remaining > 0 && growableKeys.length > 0) {
    let activeKeys = [...growableKeys];
    let consumedTotal = 0;

    while (remaining > 0 && activeKeys.length > 0) {
      const perCard = remaining / activeKeys.length;
      let consumedThisPass = 0;
      const stillGrowable: string[] = [];

      for (const key of activeKeys) {
        const currentWidth = widthsMap[key];
        if (currentWidth === undefined) {
          continue;
        }
        const cap = Math.max(0, MAX_CARD_WIDTH - currentWidth);
        if (cap <= 0) {
          continue;
        }
        const add = Math.min(cap, perCard);
        if (add > 0) {
          const nextWidth = currentWidth + add;
          widthsMap[key] = nextWidth;
          consumedThisPass += add;
          if (MAX_CARD_WIDTH - nextWidth > 0.5) {
            stillGrowable.push(key);
          }
        }
      }

      if (consumedThisPass <= 0.0001) {
        break;
      }

      consumedTotal += consumedThisPass;
      remaining = Math.max(0, remaining - consumedThisPass);
      activeKeys = stillGrowable;
    }

    totalMeasured += consumedTotal;
  }

  calculatedWidths.value = widthsMap;
  emptyWidth.value = Math.max(HEADER_MIN_WIDTH, emptyWidthCandidate);
  baseWidth.value = sharedSlotWidth;
  maxWidth.value = MAX_CARD_WIDTH;
  logicalOverflow = (totalMeasured + totalGap) > (containerWidth + WIDTH_TOLERANCE);
};

const scheduleMeasurement = (reset: boolean) => {
  if (!import.meta.client) {
    return;
  }

  queuedReset = queuedReset || reset;

  if (queuedMeasurement) {
    return;
  }

  queuedMeasurement = true;

  const runner = async () => {
    queuedMeasurement = false;
    const useReset = queuedReset;
    queuedReset = false;
    await ensureRowFits(useReset);
  };

  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(() => {
      void runner();
    });
  } else {
    window.setTimeout(() => {
      void runner();
    }, 16);
  }
};

const contentSignature = () =>
  props.week.days.map((dateKey) => {
    const entry = props.getDay(dateKey);
    if (!entry) return dateKey;
    return [
      dateKey,
      entry.text ?? '',
      entry.diaryEntry ?? '',
      entry.color ?? 'neutral',
      entry.completedHabits?.join(',') ?? ''
    ].join('|');
  }).join('||');

watch(
  () => props.week.days.slice(),
  () => {
    scheduleMeasurement(true);
  }
);

watch(
  () => contentSignature(),
  () => {
    scheduleMeasurement(true);
  }
);

let lastKnownWidth = 0;

onMounted(() => {
  scheduleMeasurement(true);
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) {
        scheduleMeasurement(false);
        return;
      }
      const width = entry.contentRect.width;
      const reset = width > lastKnownWidth + WIDTH_TOLERANCE;
      lastKnownWidth = width;
      scheduleMeasurement(reset);
    });
    const target = containerRef.value ?? rowRef.value;
    if (target) {
      resizeObserver.observe(target);
      lastKnownWidth = target.getBoundingClientRect().width;
    }
  }
});

onBeforeUnmount(() => {
  const target = containerRef.value ?? rowRef.value;
  if (resizeObserver && target) {
    resizeObserver.unobserve(target);
  }
  resizeObserver?.disconnect();
  resizeObserver = null;
});

const handleClick = (dateKey: string) => {
  emit('open-day', dateKey);
};
</script>

<template>
  <div ref="containerRef" class="flex items-stretch gap-3">
    <div class="flex w-14 flex-shrink-0 items-center justify-center">
      <span class="text-[11px] uppercase tracking-wide text-muted">W{{ props.week.weekNumber }}</span>
    </div>
    <div
      ref="rowRef"
      class="flex w-full min-w-0 flex-nowrap items-stretch gap-2"
      :style="{
        paddingLeft: `${HORIZONTAL_PADDING}px`,
        paddingRight: `${HORIZONTAL_PADDING}px`,
        boxSizing: 'border-box'
      }"
    >
      <DiaryCard
        v-for="dateKey in props.week.days"
        :key="dateKey"
        class="flex-shrink-0"
        :date-key="dateKey"
        :entry="props.getDay(dateKey)"
        :is-today="dateKey === props.today"
        :show-weekday="true"
        :base-width="baseWidth"
        :empty-width="emptyWidth"
        :max-width="maxWidth"
        :calculated-width="calculatedWidths[dateKey]"
        :max-lines="lineCount"
        @click="handleClick(dateKey)"
      />
    </div>
  </div>
</template>
