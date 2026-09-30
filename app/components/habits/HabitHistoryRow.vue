<script setup lang="ts">
import type { HabitHistoryItem, HabitHistoryVisual } from '~/components/habits/habitCardModels';
import { habitHistoryWindow } from '~/utils/habitHistoryNavigation';
import { formatHabitPeriodLabel } from '~/utils/habitPeriodDateDisplay';

const props = withDefaults(defineProps<{
  items: HabitHistoryItem[];
  label: string;
  countLabel: string;
  periodLabel: string;
  selectedKey?: string;
  variant?: HabitHistoryVisual;
  interactive?: boolean;
  showDivider?: boolean;
  navigation?: boolean;
  canMoveOlder?: boolean;
  canMoveNewer?: boolean;
  loading?: boolean;
  error?: string | null;
}>(), {
  selectedKey: undefined,
  variant: 'dots',
  interactive: false,
  showDivider: true
});

const emit = defineEmits<{
  select: [key: string];
  previous: [];
  next: [];
}>();

const displayLabel = computed(() => {
  const value = String(props.label || '').trim();
  return value ? value.toLocaleUpperCase() : value;
});

const MAX_BARS = 7;
const visibleItems = computed(() => habitHistoryWindow(props.items, props.selectedKey, MAX_BARS));
const compactHistory = computed(() => visibleItems.value.length < MAX_BARS);
const visibleRangeLabel = computed(() => {
  const first = visibleItems.value[0];
  const last = visibleItems.value.at(-1);
  return first && last ? formatHabitPeriodLabel(first.startDate, last.endDate) : '';
});

const barItems = computed(() => {
  if (props.variant !== 'bars') return [];
  return visibleItems.value;
});

const barSlots = computed<(HabitHistoryItem | null)[]>(() => {
  if (props.variant !== 'bars') return [];
  const items = barItems.value;
  const pad = Math.max(0, MAX_BARS - items.length);
  return [
    ...Array.from({ length: pad }, () => null),
    ...items
  ];
});

const maxVisibleActualValue = computed(() => {
  const values = barItems.value
    .filter((item) => !item.isInactive)
    .map((item) => item.actualValue)
    .filter((value) => Number.isFinite(value) && value > 0);

  return values.length ? Math.max(...values) : 0;
});

const mostRecentHistoryKey = computed(() => {
  for (let index = props.items.length - 1; index >= 0; index -= 1) {
    const item = props.items[index];
    if (!item || item.isInactive) continue;
    return item.key;
  }
  return null;
});

const toneClassFor = (item: HabitHistoryItem) => {
  if (item.isInactive) {
    return 'border-[color:var(--habit-tile-idle-border)] bg-[color:var(--habit-tile-idle-bg)]';
  }
  if (item.isUndecided) return 'border-primary/70 bg-primary';
  if (item.tone === 'success') return 'border-[color:var(--habit-state-success-border)] bg-[color:var(--habit-state-success-surface)]';
  if (item.tone === 'warning') return 'border-[color:var(--habit-state-warning-border)] bg-[color:var(--habit-state-warning-surface)]';
  if (item.tone === 'error') return 'border-[color:var(--habit-state-error-border)] bg-[color:var(--habit-state-error-surface)]';
  return 'border-[color:var(--habit-tile-muted-border)] bg-[color:var(--habit-tile-muted-bg)]';
};

const selectionClassFor = (item: HabitHistoryItem) => (
  props.selectedKey === item.key
    ? (props.variant === 'bars' ? '' : 'border-primary/80')
    : ''
);

const tooltipUi = {
  content: 'h-auto w-fit min-w-0 max-w-[calc(100vw-2rem)] overflow-visible whitespace-normal break-words rounded-lg px-3 py-2 sm:max-w-[24rem]',
  text: 'block whitespace-normal break-words leading-4'
} as const;

function barTrackClassFor(_item: HabitHistoryItem) {
  return 'bg-transparent';
}

function barFillClassFor(item: HabitHistoryItem) {
  const tone = item.isCurrent ? item.progress.ring.tone : item.tone;
  if (tone === 'success') return 'bg-[color:var(--habit-history-fill-success)]';
  if (tone === 'warning') return 'bg-[color:var(--habit-history-fill-warning)]';
  if (tone === 'error') return 'bg-[color:var(--habit-history-fill-error)]';
  // No neutral fill: render neutral/inactive as empty slots.
  return 'bg-transparent';
}

function neutralBarOutlineClassFor(item: HabitHistoryItem) {
  if (item.isCurrent) return '';
  if (item.isInactive) return '';
  if (item.isUndecided) return '';
  if (item.tone !== 'neutral') return '';
  // Show "exists but not reported/undecided" without introducing a neutral fill.
  return "relative after:absolute after:inset-0 after:rounded-t-[0.25rem] after:rounded-b-none after:border after:border-[color:var(--habit-tile-muted-border)] after:bg-[color:var(--habit-tile-muted-bg)] after:content-['']";
}

function isMostRecentHistoryItem(item: HabitHistoryItem) {
  return !!mostRecentHistoryKey.value && item.key === mostRecentHistoryKey.value;
}

function barHeightFor(item: HabitHistoryItem) {
  if (item.isInactive) return '0%';

  const maxActual = maxVisibleActualValue.value;
  if (item.actualValue > 0 && maxActual > 0) {
    const scaled = Math.max(0.14, Math.min(1, item.actualValue / maxActual));
    return `${Math.round(scaled * 100)}%`;
  }

  if (item.isUndecided) return '25%';
  if (!item.isCurrent && item.tone === 'neutral') return '25%';
  if (item.tone === 'success') return '25%';
  if (item.tone === 'warning' || item.tone === 'error') return '25%';
  if (isMostRecentHistoryItem(item)) return '25%';
  return '0%';
}

function barShellClassFor(_item: HabitHistoryItem) {
  return '';
}

function recentHistoryOutlineClassFor(item: HabitHistoryItem) {
  if (!isMostRecentHistoryItem(item)) return '';
  if (props.selectedKey === item.key) return '';
  return 'border border-dotted border-[color:var(--habit-current-marker-border)]';
}

function currentBarOutlineClassFor(item: HabitHistoryItem) {
  const markerKey = props.selectedKey || props.items.find((candidate) => candidate.isCurrent)?.key || null;
  if (!markerKey || item.key !== markerKey) return '';
  // Marker should match the filled bar height (this class is applied to the fill element).
  return 'border-[2px] border-[color:var(--habit-current-marker-border)]';
}

function selectItem(key: string) {
  if (!props.interactive) return;
  emit('select', key);
}
</script>

<template>
  <div
    class="pt-2"
    :class="showDivider ? 'border-t border-[color:var(--habit-history-divider)]' : ''"
  >
    <div v-if="navigation" class="mb-1 flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <span class="text-[10px] text-muted">{{ visibleRangeLabel }}</span>
      <div class="flex shrink-0 items-center gap-1">
        <UButton
          :icon="loading ? 'i-lucide-circle-dashed' : 'i-lucide-chevron-left'"
          :ui="{ leadingIcon: loading ? 'animate-[spin_0.8s_linear_infinite]' : '' }"
          color="neutral" variant="ghost" size="xs"
          :disabled="!canMoveOlder || loading"
          :aria-label="error ? 'Retry loading earlier periods' : 'Earlier period'"
          @click.stop="emit('previous')"
        />
        <UButton icon="i-lucide-chevron-right" color="neutral" variant="ghost" size="xs"
          :disabled="!canMoveNewer" aria-label="Later period" @click.stop="emit('next')"
        />
      </div>
    </div>
    <p v-if="error" role="status" class="mb-2 text-xs text-error">Could not load earlier periods. Try again.</p>
    <div class="grid grid-cols-[3.6rem_minmax(0,1fr)] items-center gap-3">
      <div class="shrink-0 self-center text-center">
        <p class="text-[10px] font-semibold leading-none tracking-[0.08em] text-muted normal-case">
          {{ displayLabel }}
        </p>
      </div>

      <div
        v-if="variant === 'bars'"
        class="grid min-w-0 grid-cols-7 items-end gap-px"
      >
        <template v-for="(item, idx) in barSlots" :key="item?.key ?? `empty-${idx}`">
          <div v-if="!item" aria-hidden="true" class="h-8 w-full" />

          <UTooltip
            v-else
            :disabled="item.isInactive"
            :delay-duration="0"
            :content="{ side: 'bottom', align: 'center', sideOffset: 8 }"
            :ui="tooltipUi"
          >
            <template #content>
              <div class="flex flex-col gap-1 text-xs">
                <p class="font-medium text-highlighted">
                  {{ item.tooltipTitle }}
                </p>
                <p class="text-muted">
                  {{ item.tooltipDetail }}
                </p>
              </div>
            </template>

            <button
              type="button"
              class="flex h-8 w-full min-w-0 items-end transition duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              :class="props.interactive ? 'cursor-pointer' : 'cursor-default'"
              :aria-label="item.label"
              :aria-pressed="selectedKey === item.key"
              :disabled="item.isInactive"
              @click.stop="selectItem(item.key)"
            >
              <div class="relative flex h-full w-full items-end overflow-visible">
                <div
                  class="relative flex h-full w-full items-end overflow-hidden rounded-t-[0.25rem] rounded-b-none border border-transparent"
                  :class="[barTrackClassFor(item), barShellClassFor(item), selectionClassFor(item)]"
                >
                  <div
                    class="w-full rounded-t-[0.25rem] rounded-b-none transition-[height] duration-200"
                    :class="[
                      barFillClassFor(item),
                      currentBarOutlineClassFor(item),
                      recentHistoryOutlineClassFor(item),
                      neutralBarOutlineClassFor(item)
                    ]"
                    :style="{ height: barHeightFor(item) }"
                  />
                </div>
              </div>
            </button>
          </UTooltip>
        </template>
      </div>

      <div
        v-else
        class="flex min-w-0 items-center gap-2 pl-1"
        :class="compactHistory ? 'justify-end' : 'justify-between'"
      >
        <UTooltip
          v-for="item in visibleItems"
          :key="item.key"
          :delay-duration="0"
          :content="{ side: 'bottom', align: 'center', sideOffset: 8 }"
          :ui="tooltipUi"
        >
          <template #content>
            <div class="flex flex-col gap-1 text-xs">
              <p class="font-medium text-highlighted">
                {{ item.tooltipTitle }}
              </p>
              <p class="text-muted">
                {{ item.tooltipDetail }}
              </p>
            </div>
          </template>

          <button
            type="button"
            class="transition duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            :class="props.interactive ? 'cursor-pointer' : 'cursor-default'"
            :aria-label="item.label"
            :aria-pressed="selectedKey === item.key"
            :disabled="item.isInactive"
            @click.stop="selectItem(item.key)"
          >
            <div
              class="flex h-2.5 w-2.5 items-center justify-center border"
              :class="[toneClassFor(item), selectionClassFor(item)]"
            />
          </button>
        </UTooltip>
      </div>
    </div>
  </div>
</template>
