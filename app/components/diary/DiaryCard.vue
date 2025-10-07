<script setup lang="ts">
import { computed } from 'vue';
import { useTextWidth } from '~/composables/useTextWidth';
import type { DayEntry, DayColor } from '../../../lib/domain/appData';

const props = defineProps<{
  dateKey: string;
  entry?: DayEntry;
  isToday: boolean;
  // layout: 'default' | 'fill' (fill is used by calendar grid to allow equal column widths)
  layout?: 'default' | 'fill';
  // whether to show the weekday label in compact/grid view
  showWeekday?: boolean;
}>();

const emit = defineEmits<{
  click: [];
}>();

// Parse date components
const parts = props.dateKey.split('-').map(v => parseInt(v, 10));
const year = parts[0] ?? 2024;
const month = parts[1] ?? 1;
const day = parts[2] ?? 1;
const dateObj = new Date(year, month - 1, day);
const weekdayShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dateObj.getDay()] ?? 'Sun';
const dayNum = day;

// Get entry data
const color = computed<DayColor>(() => props.entry?.color ?? 'neutral');
const text = computed(() => props.entry?.text ?? '');
const showWeekday = computed(() => (props.showWeekday === undefined ? true : props.showWeekday));

// Calculate dynamic width for card
const textRef = computed(() => text.value);
const { width } = useTextWidth({
  text: textRef,
  fontSize: '14px',
  fontFamily: 'Outfit, sans-serif',
  lineHeight: 1.5,
  padding: 32,
  emptyWidth: 70,
  baseWidth: 150,
  maxLines: 3,
  maxWidth: 720
});

const headerPadding = 24; // px total horizontal padding (p-3)
const headerGap = 8; // matches gap between header elements

const measureHeaderText = (() => {
  let canvas: HTMLCanvasElement | null = null;
  let context: CanvasRenderingContext2D | null = null;

  const ensureContext = () => {
    if (!import.meta.client) return null;
    if (!canvas) {
      canvas = document.createElement('canvas');
    }
    if (!context && canvas) {
      context = canvas.getContext('2d');
    }
    return context;
  };

  return (value: string) => {
    const ctx = ensureContext();
    if (!ctx) {
      return value.length * 7; // fallback approximation for SSR
    }
    ctx.font = '12px Outfit, sans-serif';
    return ctx.measureText(value).width;
  };
})();

const headerWidthFor = (dayLabel: string, weekdayLabel: string) => {
  const left = measureHeaderText(dayLabel);
  const right = measureHeaderText(weekdayLabel);
  return left + right + headerGap + headerPadding;
};

const headerWidth = computed(() => {
  const dayLabel = String(dayNum);
  return headerWidthFor(dayLabel, weekdayShort);
});

const emptyStateWidth = computed(() => {
  return Math.max(70, headerWidth.value);
});

// Color class mapping
const colorClasses: Record<DayColor, string> = {
  red: 'bg-red-100 text-red-900 dark:bg-red-500/40 dark:text-red-50',
  yellow: 'bg-yellow-100 text-amber-900 dark:bg-yellow-400/60 dark:text-amber-50',
  green: 'bg-green-100 text-emerald-900 dark:bg-green-500/40 dark:text-emerald-50',
  neutral: 'bg-gray-100 text-gray-900 dark:bg-gray-800/90 dark:text-gray-50'
};

const cardWidth = computed(() => {
  const trimmed = text.value.trim();
  if (!trimmed) {
    return emptyStateWidth.value;
  }
  return Math.max(width.value, emptyStateWidth.value);
});

// For calendar grid (layout === 'fill') we should NOT set an inline width so CSS grid
// can control equal column widths. Instead provide a computed minHeight that defaults
// to two lines of content and allows vertical expansion.
const defaultFontSize = 14; // px (matches useTextWidth fontSize)
const defaultLineHeight = 1.5;
const contentLinesDefault = 2;
const contentHeightDefault = contentLinesDefault * defaultFontSize * defaultLineHeight; // px
const headerArea = 28; // approximate header height (day number + weekday)
const verticalPadding = 24; // padding inside card

const fillMinHeight = Math.round(contentHeightDefault + headerArea + verticalPadding);

const cardStyle = computed(() => {
  if (props.layout === 'fill') {
    return {
      minHeight: `${Math.max(80, fillMinHeight)}px`
    };
  }

  return {
    width: `${cardWidth.value}px`,
    minHeight: '100px'
  };
});

const todayClasses = computed(() =>
  props.isToday ? 'ring-2 ring-primary/50 bg-primary/10' : ''
);
</script>

<template>
  <div
    :style="cardStyle"
    :class="[
      'diary-card p-3 cursor-pointer transition-all duration-200',
      'shadow-sm hover:shadow-md hover:-translate-y-1',
      'dark:shadow-lg dark:shadow-black/40 dark:hover:shadow-xl dark:hover:shadow-black/50',
      'border border-black/5 dark:border-white/10',
      colorClasses[color],
      todayClasses
    ]"
    style="border-radius: var(--ui-radius)"
    @click="emit('click')"
  >
    <!-- Card header -->
    <div class="flex items-center justify-between gap-2 pb-2">
      <div class="flex items-center gap-2">
        <span class="text-xs font-medium text-gray-600 dark:text-gray-300">{{ dayNum }}</span>
      </div>
      <span class="text-xs font-medium text-gray-600 dark:text-gray-300">{{ weekdayShort }}</span>
    </div>

    <!-- Entry text -->
    <div v-if="text" class="text-sm text-default leading-relaxed">
      {{ text }}
    </div>

    <!-- Today prompt -->
    <div v-if="isToday && !text" class="text-sm text-muted italic">
      Today's entry
    </div>
  </div>
</template>
