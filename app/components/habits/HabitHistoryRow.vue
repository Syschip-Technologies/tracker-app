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

const toneClassFor = (item: HabitHistoryItem) => {
  if (item.isInactive) return 'border-default/70 bg-default/35';
  if (item.isUndecided) return 'border-primary/70 bg-primary';
  if (item.tone === 'success') return 'border-transparent bg-[var(--journal-green-bg)]';
  if (item.tone === 'warning') return 'border-[color:color-mix(in_srgb,var(--journal-yellow-bg)_86%,var(--ui-border))] bg-[var(--journal-yellow-bg)]';
  if (item.tone === 'error') return 'border-[color:color-mix(in_srgb,var(--journal-red-bg)_86%,var(--ui-border))] bg-[var(--journal-red-bg)]';
  return 'border-default/80 bg-default/45';
};

const selectionClassFor = (item: HabitHistoryItem) => (
  props.selectedKey === item.key
    ? 'ring-1 ring-primary/80 ring-offset-2 ring-offset-[var(--ui-bg)]'
    : ''
);

const tooltipUi = {
  content: 'h-auto w-fit min-w-0 max-w-[calc(100vw-2rem)] overflow-visible whitespace-normal break-words rounded-lg px-3 py-2 sm:max-w-[24rem]',
  text: 'block whitespace-normal break-words leading-4'
} as const;

function barTrackClassFor(item: HabitHistoryItem) {
  if (item.isInactive) return 'bg-default/35';
  if (item.tone === 'success') return 'bg-[color-mix(in_srgb,var(--journal-green-bg)_14%,var(--ui-bg))]';
  if (item.tone === 'warning') return 'bg-[color-mix(in_srgb,var(--journal-yellow-bg)_16%,var(--ui-bg))]';
  if (item.tone === 'error') return 'bg-[color-mix(in_srgb,var(--journal-red-bg)_16%,var(--ui-bg))]';
  return 'bg-[color-mix(in_srgb,var(--ui-border)_32%,transparent)]';
}

function barFillClassFor(item: HabitHistoryItem) {
  if (item.isUndecided) return 'bg-primary';
  if (item.tone === 'success') return 'bg-[var(--journal-green-bg)]';
  if (item.tone === 'warning') return 'bg-[var(--journal-yellow-bg)]';
  if (item.tone === 'error') return 'bg-[var(--journal-red-bg)]';
  return 'bg-[color-mix(in_srgb,var(--ui-border)_68%,transparent)]';
}

function barHeightFor(item: HabitHistoryItem) {
  if (item.isInactive) return '12%';
  if (item.isUndecided) return '32%';
  const ring = item.progress.ring;
  const base = ring.isOverLimit ? 1 : Math.max(0, Math.min(ring.ratio || 0, 1));
  const visible = item.tone === 'neutral' ? Math.max(base, 0.14) : Math.max(base, 0.2);
  return `${Math.max(12, Math.round(visible * 100))}%`;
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
    <div class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
      <div class="shrink-0 self-center">
        <p class="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
          {{ label }}
        </p>
      </div>

      <div
        v-if="variant === 'bars'"
        class="flex min-w-0 items-end gap-1.5 pl-1"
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
            class="flex h-8 w-3 items-end rounded-full transition duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            :class="props.interactive ? 'cursor-pointer' : 'cursor-default'"
            :aria-label="item.label"
            @click.stop="selectItem(item.key)"
          >
            <div
              class="relative flex h-full w-full items-end overflow-hidden rounded-full border border-transparent"
              :class="[barTrackClassFor(item), selectionClassFor(item)]"
            >
              <div
                class="w-full rounded-full transition-[height] duration-200"
                :class="barFillClassFor(item)"
                :style="{ height: barHeightFor(item) }"
              />
            </div>
          </button>
        </UTooltip>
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
            class="rounded-full transition duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            :class="props.interactive ? 'cursor-pointer' : 'cursor-default'"
            :aria-label="item.label"
            @click.stop="selectItem(item.key)"
          >
            <div
              class="flex size-3 items-center justify-center rounded-full border"
              :class="[toneClassFor(item), selectionClassFor(item)]"
            />
          </button>
        </UTooltip>
      </div>
    </div>
  </div>
</template>
