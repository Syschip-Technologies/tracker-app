<script setup lang="ts">
import type { HabitHistoryItem } from '~/components/habits/habitCardModels';

const props = defineProps<{
  items: HabitHistoryItem[];
  label: string;
  countLabel: string;
  periodLabel: string;
}>();

const toneClassFor = (item: HabitHistoryItem) => {
  if (item.isInactive) return 'border-default/70 bg-default/35';
  if (item.tone === 'success') return 'border-transparent bg-[var(--journal-green-bg)]';
  if (item.tone === 'warning') return 'border-[color:color-mix(in_srgb,var(--journal-yellow-bg)_86%,var(--ui-border))] bg-[var(--journal-yellow-bg)]';
  if (item.tone === 'error') return 'border-[color:color-mix(in_srgb,var(--journal-red-bg)_86%,var(--ui-border))] bg-[var(--journal-red-bg)]';
  return 'border-default/80 bg-default/45';
};
</script>

<template>
  <div class="space-y-1 border-t border-default/60 pt-2">
    <div class="flex items-end justify-between gap-3">
      <div class="space-y-0.5">
        <p class="text-[12px] font-semibold tracking-tight text-highlighted">
          {{ countLabel }}
        </p>
        <p class="text-[9px] uppercase tracking-[0.16em] text-muted">
          {{ periodLabel }}
        </p>
      </div>

      <p class="text-[9px] font-semibold uppercase tracking-[0.16em] text-muted">
        {{ label }}
      </p>
    </div>

    <div class="flex items-center gap-1.5">
      <UTooltip
        v-for="item in items"
        :key="item.key"
        :text="item.tooltip"
        :delay-duration="0"
      >
        <div
          class="flex size-2 items-center justify-center rounded-full border transition-transform"
          :class="[
            toneClassFor(item),
            item.isCurrent ? 'ring-2 ring-primary/70 ring-offset-1 ring-offset-[var(--ui-bg)]' : ''
          ]"
        >
          <div
            v-if="item.isCurrent"
            class="size-[3px] rounded-full bg-primary"
          />
        </div>
      </UTooltip>
    </div>
  </div>
</template>
