<script setup lang="ts">
import type { HabitHistoryItem, HabitHistoryVisual } from '~/components/habits/habitCardModels';

const props = withDefaults(defineProps<{
  items: HabitHistoryItem[];
  label: string;
  countLabel: string;
  periodLabel: string;
  selectedKey?: string;
  variant?: HabitHistoryVisual;
  interactive?: boolean;
  showDivider?: boolean;
}>(), {
  selectedKey: undefined,
  variant: 'dots',
  interactive: false,
  showDivider: true
});

const emit = defineEmits<{
  select: [key: string];
}>();

const displayLabel = computed(() => {
  const value = String(props.label || '').trim();
  return value ? value.toLocaleUpperCase() : value;
});

const compactHistory = computed(() => props.items.length < 10);
const MAX_BARS = 10;

const barItems = computed(() => {
  if (props.variant !== 'bars') return [];
  const items = props.items || [];
  return items.length > MAX_BARS ? items.slice(items.length - MAX_BARS) : items;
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
  for (let index = barItems.value.length - 1; index >= 0; index -= 1) {
    const item = barItems.value[index];
    if (!item || item.isInactive || item.isCurrent) continue;
    return item.key;
  }
  return null;
});

const toneClassFor = (item: HabitHistoryItem) => {
  if (item.isInactive) {
    return 'border-[color:color-mix(in_srgb,var(--ui-text-muted)_30%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--ui-bg-elevated)_78%,var(--ui-bg))]';
  }
  if (item.isUndecided) return 'border-primary/70 bg-primary';
  if (item.tone === 'success') return 'border-transparent bg-[var(--habit-tile-success-bg)]';
  if (item.tone === 'warning') return 'border-[color:color-mix(in_srgb,var(--habit-tile-warning-bg)_86%,var(--ui-border))] bg-[var(--habit-tile-warning-bg)]';
  if (item.tone === 'error') return 'border-[color:color-mix(in_srgb,var(--habit-tile-error-bg)_86%,var(--ui-border))] bg-[var(--habit-tile-error-bg)]';
  return 'border-[color:color-mix(in_srgb,var(--ui-text-muted)_26%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--ui-bg-elevated)_74%,var(--ui-bg))]';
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
  if (tone === 'success') return 'bg-[color:color-mix(in_srgb,var(--habit-tile-success-bg)_92%,var(--ui-bg))]';
  if (tone === 'warning') return 'bg-[color:color-mix(in_srgb,var(--habit-tile-warning-bg)_90%,var(--ui-bg))]';
  if (tone === 'error') return 'bg-[color:color-mix(in_srgb,var(--habit-tile-error-bg)_88%,var(--ui-bg))]';
  // No neutral fill: render neutral/inactive as empty slots.
  return 'bg-transparent';
}

function neutralBarOutlineClassFor(item: HabitHistoryItem) {
  if (item.isCurrent) return '';
  if (item.isInactive) return '';
  if (item.isUndecided) return '';
  if (item.tone !== 'neutral') return '';
  // Show "exists but not reported/undecided" without introducing a neutral fill.
  return "relative after:absolute after:inset-0 after:rounded-t-[0.25rem] after:rounded-b-none after:border after:border-[color:color-mix(in_srgb,var(--ui-text-muted)_28%,var(--ui-border))] after:bg-[color:color-mix(in_srgb,var(--ui-bg-elevated)_72%,transparent)] after:content-['']";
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

  if (item.isUndecided) return '30%';
  if (isMostRecentHistoryItem(item)) return '16%';
  if (!item.isCurrent && item.tone === 'neutral') return '16%';
  if (item.tone === 'success') return '20%';
  if (item.tone === 'warning' || item.tone === 'error') return '18%';
  return '0%';
}

function barShellClassFor(_item: HabitHistoryItem) {
  return '';
}

function recentHistoryOutlineClassFor(item: HabitHistoryItem) {
  if (!isMostRecentHistoryItem(item)) return '';
  if (props.selectedKey === item.key) return '';
  return 'border border-dotted border-[2px] border-primary/70 dark:border-primary';
}

function currentBarOutlineClassFor(item: HabitHistoryItem) {
  const markerKey = props.selectedKey || props.items.find((candidate) => candidate.isCurrent)?.key || null;
  if (!markerKey || item.key !== markerKey) return '';
  // Marker should match the filled bar height (this class is applied to the fill element).
  return 'border border-[2px] border-primary/70 dark:border-primary';
}

function selectItem(key: string) {
  if (!props.interactive) return;
  emit('select', key);
}
</script>

<template>
  <div
    class="pt-2"
    :class="showDivider ? 'border-t border-[color:color-mix(in_srgb,var(--ui-border)_72%,transparent)]' : ''"
  >
    <div class="grid grid-cols-[3.6rem_minmax(0,1fr)] items-center gap-3">
      <div class="shrink-0 self-center text-center">
        <p class="text-[10px] font-semibold leading-none tracking-[0.08em] text-muted normal-case">
          {{ displayLabel }}
        </p>
      </div>

      <div
        v-if="variant === 'bars'"
        class="grid min-w-0 grid-cols-10 items-end gap-px"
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
          v-for="item in items"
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
