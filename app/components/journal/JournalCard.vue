<script setup lang="ts">
import type { DayEntry, DayColor } from '~~/lib/domain/appData';
import { getJournalMetadataItems } from '~~/lib/domain/journal';

const props = defineProps<{
  dateKey: string;
  entry?: DayEntry;
  isToday: boolean;
  // layout: 'default' | 'fill' (fill is used by calendar grid to allow equal column widths)
  layout?: 'default' | 'fill';
  disabled?: boolean;
  // whether to show the weekday label in compact/grid view
  showWeekday?: boolean;
  // sizing hints from parent (WeekFlowRow)
  baseWidth?: number;
  emptyWidth?: number;
  maxWidth?: number;
  maxLines?: number;
  calculatedWidth?: number;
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
const mediaThumbPreviewUrl = computed(() => props.entry?.mediaThumbPreviewUrl ?? null);
const mediaThumbUrl = computed(() => props.entry?.mediaThumbUrl ?? null);
const cardMediaSrc = computed(() => mediaThumbPreviewUrl.value || mediaThumbUrl.value || null);
const hasMediaPreview = computed(() => typeof cardMediaSrc.value === 'string' && cardMediaSrc.value.length > 0);
const cardMediaLoading = computed<'eager' | 'lazy'>(() => mediaThumbPreviewUrl.value ? 'eager' : 'lazy');
const cardMediaDecoding = computed<'sync' | 'async'>(() => mediaThumbPreviewUrl.value ? 'sync' : 'async');
const hasJournalEntry = computed(() => typeof props.entry?.journalEntry === 'string' && props.entry.journalEntry.trim().length > 0);
const { tintJournalCards, journalStatusSeries, journalTags } = useUserPreferences();
const showWeekday = computed(() => (props.showWeekday === undefined ? true : props.showWeekday));
const headerLabel = computed(() => {
  const dayLabel = String(dayNum);
  if (!showWeekday.value) {
    return dayLabel;
  }
  return `${dayLabel} | ${weekdayShort}`;
});

// Calculate dynamic width for card
const textRef = computed(() => text.value);
const effectiveMaxLines = props.maxLines ?? 3;

const { width } = useTextWidth({
  text: textRef,
  fontSize: '14px',
  fontFamily: 'Outfit, sans-serif',
  lineHeight: 1.5,
  padding: 32,
  emptyWidth: props.emptyWidth ?? 72,
  baseWidth: props.baseWidth ?? 150,
  maxLines: effectiveMaxLines,
  maxWidth: props.maxWidth ?? 720
});

const headerPadding = 24; // px total horizontal padding (p-3)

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

const headerWidth = computed(() => measureHeaderText(headerLabel.value) + headerPadding);

const emptyStateWidth = computed(() => {
  // Tighter default for empty cards, but never smaller than header label width
  return Math.max(64, headerWidth.value);
});

const daySurfaceClass: Record<DayColor, string> = {
  red: 'bg-[color:color-mix(in_srgb,var(--journal-red-bg)_24%,var(--home-panel-bg)_76%)]',
  yellow: 'bg-[color:color-mix(in_srgb,var(--journal-amber-bg)_28%,var(--home-panel-bg)_72%)]',
  green: 'bg-[color:color-mix(in_srgb,var(--journal-green-bg)_24%,var(--home-panel-bg)_76%)]',
  neutral: 'bg-[var(--home-panel-bg)]'
};

const hasTintAccent = computed(() => tintJournalCards.value && color.value !== 'neutral');

const cardSurfaceClass = computed(() => {
  if (!hasTintAccent.value) {
    return daySurfaceClass.neutral;
  }
  return daySurfaceClass[color.value];
});

const cardWidth = computed(() => {
  if (typeof props.calculatedWidth === 'number') {
    return props.calculatedWidth;
  }
  const trimmed = text.value.trim();
  const emptyW = props.emptyWidth ?? emptyStateWidth.value;
  const baseW = props.baseWidth ?? headerWidth.value;
  const maxW = props.maxWidth ?? 720;

  if (!trimmed) {
    return emptyW;
  }

  // measured width for current maxLines (provided by parent)
  const measured = Math.max(width.value, emptyStateWidth.value);

  // default to base width (1/7th share). If content needs more, expand up to maxWidth.
  const desired = Math.max(baseW, Math.min(measured, maxW));
  return Math.max(desired, emptyW);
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

const lineCountForHeight = computed(() => props.maxLines ?? contentLinesDefault);

const computedMinHeight = computed(() => {
  const lines = lineCountForHeight.value;
  const contentHeight = lines * defaultFontSize * defaultLineHeight;
  return Math.max(100, Math.round(contentHeight + headerArea + verticalPadding));
});

const cardSizeStyle = computed(() => {
  if (props.layout === 'fill') {
    return {
      minHeight: `${Math.max(80, fillMinHeight)}px`
    };
  }

  return {
    width: `${cardWidth.value}px`,
      minHeight: `${computedMinHeight.value}px`
  };
});

const cardStyle = computed<Record<string, string>>(() => ({ ...cardSizeStyle.value }));

const todayClasses = computed(() =>
  props.isToday ? 'ring-2 ring-primary/50' : ''
);

const cardInteractionClass = computed(() => {
  if (props.disabled) return 'cursor-default';
  return 'cursor-pointer hover:z-20 hover:-translate-y-[3px] hover:scale-[1.008] hover:shadow-md';
});

const metadataItems = computed(() => getJournalMetadataItems({
  color: props.entry?.color,
  statusSeries: journalStatusSeries.value,
  tags: journalTags.value,
  statusSelections: props.entry?.statusSelections,
  tagIds: props.entry?.tagIds
}));

const handleClick = () => {
  if (props.disabled) return;
  emit('click');
};
</script>

<template>
  <div
    :style="cardStyle"
    :class="[
      'journal-card group relative overflow-hidden rounded-xl p-3 box-border shadow-none transform-gpu transition-transform transition-shadow duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)]',
      cardSurfaceClass,
      cardInteractionClass,
      todayClasses
    ]"
    :aria-disabled="props.disabled ? 'true' : undefined"
    @click="handleClick"
  >
    <!-- Left mood stripe (only for tinted, non-neutral entries) -->
    <div
      v-if="hasTintAccent && !hasMediaPreview"
      aria-hidden="true"
      class="pointer-events-none absolute left-0 top-[16%] bottom-[16%] w-[3px] rounded-full opacity-70"
      :class="{
        'bg-[var(--journal-green-badge)]': color === 'green',
        'bg-[var(--journal-amber-badge)]': color === 'yellow',
        'bg-[var(--journal-red-badge)]': color === 'red'
      }"
    />

    <div v-if="hasMediaPreview" class="pointer-events-none absolute inset-0 bg-neutral-100 dark:bg-neutral-900">
      <img
        :src="cardMediaSrc!"
        alt=""
        class="h-full w-full scale-[1.03] object-cover opacity-[0.45] saturate-[1] transition-opacity duration-300 ease-out group-hover:opacity-100 dark:opacity-[0.4]"
        :loading="cardMediaLoading"
        :decoding="cardMediaDecoding"
      >
      <div class="absolute inset-0 bg-gradient-to-b from-white/66 via-white/58 to-white/74 transition-opacity duration-300 ease-out group-hover:opacity-0 dark:from-black/46 dark:via-black/38 dark:to-black/56" />
    </div>

    <div
      :class="[
        'relative z-[1] transition-opacity duration-200 ease-out',
        hasMediaPreview ? 'group-hover:opacity-0' : ''
      ]"
    >
    <!-- Card header -->
      <div class="flex items-center justify-between gap-2 pb-2">
        <span class="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{{ headerLabel }}</span>
        <div class="flex items-center gap-1.5">
          <JournalMetadataDots :items="metadataItems" />
          <UTooltip v-if="hasJournalEntry" text="Journal entry saved" :content="{ side: 'top', align: 'end' }">
            <span class="inline-flex h-4.5 min-w-4.5 items-center justify-center px-1 text-[color:var(--journal-card-entry-icon)]">
              <UIcon name="i-lucide-file-text" class="h-3 w-3" />
            </span>
          </UTooltip>
        </div>
      </div>

      <!-- Entry text -->
      <div v-if="text" class="text-sm leading-relaxed text-default break-normal hyphens-none">
        {{ text }}
      </div>

      <!-- Today prompt -->
      <div v-if="isToday && !text" class="text-sm text-muted italic">
        Today's entry
      </div>
    </div>
  </div>
</template>
