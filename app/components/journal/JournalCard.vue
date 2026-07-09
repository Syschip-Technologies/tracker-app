<script setup lang="ts">
import type { DayEntry } from '~~/lib/domain/appData';
import { getJournalMetadataItems, resolveJournalStatusTint } from '~~/lib/domain/journal';
import { journalSwatchColorValue } from '~~/app/utils/journalUi';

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
  example?: boolean;
}>();

const emit = defineEmits<{
  click: [];
  addTodayEntry: [];
  clearExample: [];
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
const text = computed(() => props.entry?.text ?? '');
const mediaThumbPreviewUrl = computed(() => props.entry?.mediaThumbPreviewUrl ?? null);
const mediaThumbUrl = computed(() => props.entry?.mediaThumbUrl ?? null);
const cardMediaSrc = computed(() => mediaThumbPreviewUrl.value || mediaThumbUrl.value || null);
const hasMediaPreview = computed(() => typeof cardMediaSrc.value === 'string' && cardMediaSrc.value.length > 0);
const cardMediaLoading = computed<'eager' | 'lazy'>(() => mediaThumbPreviewUrl.value ? 'eager' : 'lazy');
const cardMediaDecoding = computed<'sync' | 'async'>(() => mediaThumbPreviewUrl.value ? 'sync' : 'async');
const hasJournalEntry = computed(() => typeof props.entry?.journalEntry === 'string' && props.entry.journalEntry.trim().length > 0);
const {
  journalCardStatusColoringMode,
  journalCardTintStatusSeriesId,
  journalStatusSeries,
  journalTags
} = useUserPreferences();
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

const showStatusDots = computed(() => journalCardStatusColoringMode.value === 'dots' || journalCardStatusColoringMode.value === 'both');
const useStatusTint = computed(() => journalCardStatusColoringMode.value === 'tint' || journalCardStatusColoringMode.value === 'both');
const tintStatus = computed(() => resolveJournalStatusTint({
  color: props.entry?.color,
  statusSeries: journalStatusSeries.value,
  statusSelections: props.entry?.statusSelections,
  preferredSeriesId: journalCardTintStatusSeriesId.value
}));
const hasTintAccent = computed(() => useStatusTint.value && tintStatus.value !== null);

const cardSurfaceClass = computed(() => {
  if (!hasTintAccent.value) {
    return 'bg-[var(--home-panel-bg)]';
  }
  return '';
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

const cardSizeStyle = computed<Record<string, string>>(() => {
  const style: Record<string, string> = {
    minHeight: `${computedMinHeight.value}px`
  };

  if (props.layout === 'fill') {
    style.minHeight = `${Math.max(80, fillMinHeight)}px`;
    return style;
  }

  style.width = `${cardWidth.value}px`;
  return style;
});

const cardStyle = computed<Record<string, string>>(() => {
  if (!hasTintAccent.value || !tintStatus.value) {
    return { ...cardSizeStyle.value };
  }

  if (hasMediaPreview.value) {
    return {
      ...cardSizeStyle.value,
      backgroundColor: 'var(--home-panel-bg)',
      backgroundImage: 'none'
    };
  }

  return {
    ...cardSizeStyle.value,
    '--journal-card-tint-color': journalSwatchColorValue(tintStatus.value.swatch),
    backgroundColor: `color-mix(in srgb, var(--journal-card-tint-color) var(--journal-card-tint-strength), var(--home-panel-bg))`,
    backgroundImage: 'none'
  };
});

const todayClasses = computed(() =>
  props.isToday ? 'ring-2 ring-primary/50' : ''
);

const cardInteractionClass = computed(() => {
  if (props.disabled) return 'cursor-default';
  if (hasMediaPreview.value) return 'cursor-pointer hover:z-20 hover:-translate-y-[3px] hover:shadow-md';
  return 'cursor-pointer hover:z-20 hover:-translate-y-[3px] hover:scale-[1.008] hover:shadow-md';
});

const cardMotionClass = computed(() => (
  hasMediaPreview.value
    ? 'transform-gpu transition-transform transition-shadow duration-300 ease-out'
    : 'transform-gpu transition-transform transition-shadow duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
));

const metadataItems = computed(() => getJournalMetadataItems({
  color: props.entry?.color,
  statusSeries: journalStatusSeries.value,
  tags: journalTags.value,
  statusSelections: props.entry?.statusSelections,
  tagIds: props.entry?.tagIds
}));
const visibleMetadataItems = computed(() => (
  showStatusDots.value
    ? metadataItems.value
    : metadataItems.value.filter((item) => item.kind !== 'status')
));

const handleClick = () => {
  if (props.disabled) return;
  emit('click');
};
</script>

<template>
  <div
    :style="cardStyle"
    :class="[
      'journal-card group relative p-3 box-border shadow-none',
      props.example ? 'journal-card--example rounded-md' : 'rounded-md',
      props.example ? 'overflow-visible' : 'overflow-hidden',
      cardSurfaceClass,
      cardInteractionClass,
      cardMotionClass,
      todayClasses
    ]"
    :aria-disabled="props.disabled ? 'true' : undefined"
    @click="handleClick"
  >
    <div
      v-if="hasMediaPreview"
      class="pointer-events-none absolute -inset-px overflow-hidden bg-neutral-100 dark:bg-neutral-900"
      :class="props.example ? 'rounded-md group-hover:rounded-b-none group-focus-within:rounded-b-none' : 'rounded-md'"
    >
      <img
        :src="cardMediaSrc!"
        alt=""
        class="absolute inset-0 block h-full w-full max-w-none object-cover opacity-[0.5] transition-opacity duration-300 ease-out group-hover:opacity-100 dark:opacity-[0.4]"
        :loading="cardMediaLoading"
        :decoding="cardMediaDecoding"
      >
      <div class="absolute -inset-px bg-gradient-to-b from-white/66 via-white/58 to-white/74 transition-opacity duration-300 ease-out group-hover:opacity-0 dark:from-black/46 dark:via-black/38 dark:to-black/56" />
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
          <JournalMetadataDots v-if="visibleMetadataItems.length > 0" :items="visibleMetadataItems" />
          <span v-if="hasJournalEntry" class="inline-flex h-4.5 min-w-4.5 items-center justify-center px-1 text-[color:var(--journal-card-entry-icon)]">
            <UIcon name="hugeicons:content-writing" class="flex h-full" />
          </span>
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

    <div
      v-if="props.example"
      class="pointer-events-none absolute left-0 top-[calc(100%-1px)] z-40 box-border w-full opacity-0 transition duration-200 ease-out group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
      @click.stop
    >
      <div class="rounded-b-md border border-t-0 border-default/70 bg-[color:var(--example-helper-bg)] px-3 py-3 shadow-lg">
        <p class="text-left text-sm leading-relaxed text-toned">
          Example journal entry. Click to explore media and long-form writing.
        </p>
        <div class="my-2.5 h-px bg-[color:var(--ui-border)]" />
        <div class="flex flex-wrap justify-center gap-2">
          <UButton
            label="Add Today's Entry"
            color="neutral"
            variant="ghost"
            size="xs"
            class="app-soft-primary-action"
            @click.stop="emit('addTodayEntry')"
          />
          <UButton
            label="Clear Example"
            color="neutral"
            variant="ghost"
            size="xs"
            class="bg-[color:var(--example-helper-button-bg)] text-default hover:bg-[color:var(--example-helper-button-hover-bg)]"
            @click.stop="emit('clearExample')"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.journal-card--example:hover,
.journal-card--example:focus-within {
  border-bottom-left-radius: 0;
  border-bottom-right-radius: 0;
}
</style>
