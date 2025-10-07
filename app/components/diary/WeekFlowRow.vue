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
const EMPTY_CARD_TARGET = 72;
const EMPTY_CARD_MIN = 54;
const HORIZONTAL_PADDING = 12; // Reserve space on left and right to match other views
const EXPANSION_ALLOWANCE = 240;
const MIN_CONTENT_WIDTH = 48;
const WEEK_SLOT_COUNT = 7; // Always calculate widths as if full week for consistency

const lineCount = ref<number>(MIN_LINES);
const rowRef = ref<HTMLDivElement | null>(null);
const containerRef = ref<HTMLDivElement | null>(null);
const baseWidth = ref<number>(TWO_LINE_TARGET_WIDTH);
const emptyWidth = ref<number>(EMPTY_CARD_TARGET);
const maxWidth = ref<number>(MAX_CARD_WIDTH);
let resizeObserver: ResizeObserver | null = null;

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

const fitsWithinRow = () => {
  const row = rowRef.value;
  if (!row) return true;
  return row.scrollWidth <= row.clientWidth + WIDTH_TOLERANCE;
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
  const baselineSlotWidth = Math.max(
    MIN_CONTENT_WIDTH,
    Math.floor(availableForCards / WEEK_SLOT_COUNT)
  );

  const counts = props.week.days.reduce(
    (acc, dateKey) => {
      const entry = props.getDay(dateKey);
      if (isEntryEmpty(entry)) {
        acc.empty += 1;
      } else {
        acc.content += 1;
      }
      return acc;
    },
    { empty: 0, content: 0 }
  );

  const emptyCount = counts.empty;
  const contentCount = counts.content;

  if (availableForCards <= 0) {
    baseWidth.value = TWO_LINE_TARGET_WIDTH;
    emptyWidth.value = EMPTY_CARD_TARGET;
    maxWidth.value = MAX_CARD_WIDTH;
    return;
  }

  if (contentCount === 0) {
    const emptyBaseline = Math.floor(availableForCards / Math.max(WEEK_SLOT_COUNT, actualDaysInWeek));
    const emptyCap = Math.max(EMPTY_CARD_MIN, Math.min(EMPTY_CARD_TARGET, emptyBaseline));
    emptyWidth.value = emptyCap;
    baseWidth.value = TWO_LINE_TARGET_WIDTH;
    maxWidth.value = TWO_LINE_TARGET_WIDTH;
    return;
  }

  let emptyWidthCandidate = Math.min(EMPTY_CARD_TARGET, baselineSlotWidth);
  emptyWidthCandidate = Math.max(EMPTY_CARD_MIN, emptyWidthCandidate);

  if (emptyCount > 0) {
    const minEmptyTotal = emptyCount * EMPTY_CARD_MIN;
    const availableAfterMinEmpty = Math.max(0, availableForCards - minEmptyTotal);
    const maxContentShare = Math.floor(availableAfterMinEmpty / Math.max(contentCount, 1));

    if (maxContentShare > baselineSlotWidth) {
      const targetContentShare = Math.min(MAX_CARD_WIDTH, maxContentShare);
      const targetEmptyTotal = Math.max(
        minEmptyTotal,
        availableForCards - targetContentShare * contentCount
      );
      const emptyWidthForTarget = Math.floor(targetEmptyTotal / Math.max(emptyCount, 1));
      emptyWidthCandidate = Math.max(
        EMPTY_CARD_MIN,
        Math.min(emptyWidthCandidate, emptyWidthForTarget)
      );
    }
  }

  let remainingForContent = Math.max(0, availableForCards - emptyCount * emptyWidthCandidate);

  const minRequiredForContent = contentCount * MIN_CONTENT_WIDTH;
  if (remainingForContent < minRequiredForContent && emptyCount > 0) {
    const reclaimed = Math.max(
      0,
      Math.floor((availableForCards - minRequiredForContent) / emptyCount)
    );
    emptyWidthCandidate = Math.max(EMPTY_CARD_MIN, Math.min(emptyWidthCandidate, reclaimed));
    remainingForContent = Math.max(0, availableForCards - emptyCount * emptyWidthCandidate);
  }

  let perContentShare = Math.floor(remainingForContent / Math.max(contentCount, 1));
  if (!Number.isFinite(perContentShare) || perContentShare <= 0) {
    perContentShare = MIN_CONTENT_WIDTH;
  }

  let base = Math.min(perContentShare, MAX_CARD_WIDTH);
  base = Math.min(base, baselineSlotWidth);
  base = Math.max(MIN_CONTENT_WIDTH, base);

  const allowExpansion = lines === MIN_LINES;

  const extraBudget = Math.max(0, remainingForContent - base * contentCount);
  let allowedExpansion = 0;
  if (allowExpansion && extraBudget > 0 && contentCount > 0) {
    const perCardExtra = Math.floor(extraBudget / contentCount);
    const expansionCap = Math.min(EXPANSION_ALLOWANCE, Math.max(0, MAX_CARD_WIDTH - base));
    allowedExpansion = Math.min(perCardExtra, expansionCap);
  }

  emptyWidth.value = emptyWidthCandidate;
  baseWidth.value = base;
  maxWidth.value = allowExpansion
    ? Math.min(MAX_CARD_WIDTH, base + allowedExpansion)
    : base;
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
        :base-width="baseWidth"
        :empty-width="emptyWidth"
        :max-width="maxWidth"
        :max-lines="lineCount"
        @click="handleClick(dateKey)"
      />
    </div>
  </div>
</template>
