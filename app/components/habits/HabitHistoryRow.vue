<script setup lang="ts">
import type { HabitHistoryItem } from '~/components/habits/habitCardModels';

const props = defineProps<{
  items: HabitHistoryItem[];
  label: string;
  countLabel: string;
  periodLabel: string;
  selectedKey?: string;
}>();

const emit = defineEmits<{
  select: [key: string];
}>();

const historyEmpty = computed(() => props.countLabel === 'No history');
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
</script>

<template>
  <div class="border-t border-default/60 pt-4">
    <div class="grid grid-cols-[5rem_1fr] items-center gap-6">
      <div class="shrink-0 self-center space-y-0.5">
        <p class="text-[12px] text-center font-semibold tracking-tight text-highlighted">
          {{ countLabel }}
        </p>
        <p
          v-if="!historyEmpty"
          class="whitespace-nowrap text-center text-[9px] uppercase tracking-[0.16em] text-muted"
        >
          {{ periodLabel }}
        </p>
      </div>

      <div
        class="flex min-w-0 flex-1 items-center gap-2 pl-1"
        :class="compactHistory ? 'justify-end' : 'justify-between'"
      >
        <UTooltip
          v-for="item in items"
          :key="item.key"
          :delay-duration="0"
          :content="{ side: 'top', align: 'center', sideOffset: 8 }"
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
            :aria-label="item.label"
            @click.stop="emit('select', item.key)"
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
