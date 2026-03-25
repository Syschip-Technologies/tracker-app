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
  variant: 'dots',
  interactive: false,
  showDivider: true
});

const emit = defineEmits<{
  select: [key: string];
}>();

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

const toneClassFor = (item: HabitHistoryItem) => {
  if (item.isInactive) return 'border-default/70 bg-default/35';
  if (item.isUndecided) return 'border-primary/70 bg-primary';
  if (item.tone === 'success') return 'border-transparent bg-[var(--habit-tile-success-bg)]';
  if (item.tone === 'warning') return 'border-[color:color-mix(in_srgb,var(--habit-tile-warning-bg)_86%,var(--ui-border))] bg-[var(--habit-tile-warning-bg)]';
  if (item.tone === 'error') return 'border-[color:color-mix(in_srgb,var(--habit-tile-error-bg)_86%,var(--ui-border))] bg-[var(--habit-tile-error-bg)]';
  return 'border-default/80 bg-default/45';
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

function barTrackClassFor(item: HabitHistoryItem) {
  return 'bg-transparent';
}

function barFillClassFor(item: HabitHistoryItem) {
  const tone = item.isCurrent ? item.progress.ring.tone : item.tone;
  if (tone === 'success') return 'bg-[var(--habit-tile-success-bg)]';
  if (tone === 'warning') return 'bg-[var(--habit-tile-warning-bg)]';
  if (tone === 'error') return 'bg-[var(--habit-tile-error-bg)]';
  // No neutral fill: render neutral/inactive as empty slots.
  return 'bg-transparent';
}

function neutralBarOutlineClassFor(item: HabitHistoryItem) {
  if (item.isCurrent) return '';
  if (item.isInactive) return '';
  if (item.isUndecided) return '';
  if (item.tone !== 'neutral') return '';
  // Show "exists but not reported/undecided" without introducing a neutral fill.
  return "relative after:absolute after:inset-0 after:rounded-t-[0.25rem] after:rounded-b-none after:border after:border-[color:color-mix(in_srgb,var(--ui-border)_85%,transparent)] after:content-['']";
}

function barHeightFor(item: HabitHistoryItem) {
  if (item.isInactive) return '12%';
  if (item.isUndecided) return '32%';
  const ring = item.progress.ring;
  const base = ring.isOverLimit ? 1 : Math.max(0, Math.min(ring.ratio || 0, 1));
  const visible = item.tone === 'neutral' ? Math.max(base, 0.14) : Math.max(base, 0.2);
  return `${Math.max(12, Math.round(visible * 100))}%`;
}

function barShellClassFor(item: HabitHistoryItem) {
  return '';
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
        <p class="text-[11px] font-semibold leading-none text-muted capitalize">
          {{ label }}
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
                    :class="[barFillClassFor(item), currentBarOutlineClassFor(item), neutralBarOutlineClassFor(item)]"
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
