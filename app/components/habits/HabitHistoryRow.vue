<script setup lang="ts">
import type { HabitHistoryItem } from '~/components/habits/habitCardModels';

const props = defineProps<{
  items: HabitHistoryItem[];
  label: string;
}>();

const gridStyle = computed(() => ({
  gridTemplateColumns: `repeat(${Math.max(props.items.length, 1)}, minmax(0, 1fr))`
}));

const itemShellClass = (item: HabitHistoryItem) => {
  if (item.isInactive) {
    return 'border-dashed border-default/70 bg-default/35 text-muted';
  }
  if (item.tone === 'success') {
    return 'border-transparent bg-[color-mix(in_srgb,var(--journal-green-bg)_22%,transparent)] text-[var(--journal-green-text)]';
  }
  if (item.tone === 'warning') {
    return 'border-dashed border-[color:color-mix(in_srgb,var(--journal-yellow-bg)_90%,var(--ui-border))] bg-[color-mix(in_srgb,var(--journal-yellow-bg)_16%,transparent)] text-[var(--journal-yellow-text)]';
  }
  if (item.tone === 'error') {
    return 'border-[color:color-mix(in_srgb,var(--journal-red-bg)_88%,var(--ui-border))] bg-[color-mix(in_srgb,var(--journal-red-bg)_14%,transparent)] text-[var(--journal-red-text)]';
  }
  return 'border-default/80 bg-default/55 text-muted';
};

const itemFillClass = (item: HabitHistoryItem) => {
  if (item.isInactive) return 'bg-transparent';
  if (item.tone === 'success') return 'bg-[var(--journal-green-bg)]/85';
  if (item.tone === 'warning') return 'bg-[var(--journal-yellow-bg)]/85';
  if (item.tone === 'error') return 'bg-[var(--journal-red-bg)]/75';
  return 'bg-[color-mix(in_srgb,var(--ui-border)_55%,transparent)]';
};

const iconNameFor = (item: HabitHistoryItem) => {
  if (item.glyph === 'check') return 'i-lucide-check';
  if (item.glyph === 'cross') return 'i-lucide-x';
  if (item.glyph === 'progress') return 'i-lucide-minus';
  if (item.glyph === 'inactive') return 'i-lucide-dot';
  return 'i-lucide-dot';
};

const iconClassFor = (item: HabitHistoryItem) => {
  if (item.isInactive) return 'text-muted/70';
  if (item.tone === 'success') return 'text-[var(--habit-mark-success)]';
  if (item.tone === 'warning') return 'text-[var(--habit-mark-warning)]';
  if (item.tone === 'error') return 'text-[var(--habit-mark-error)]';
  return 'text-muted';
};

const shellStyleFor = (item: HabitHistoryItem) => {
  if (item.tone !== 'error' || item.isInactive) return undefined;
  return {
    backgroundImage:
      'repeating-linear-gradient(135deg, transparent 0 6px, color-mix(in srgb, var(--journal-red-bg) 18%, transparent) 6px 12px)'
  };
};
</script>

<template>
  <div class="space-y-2">
    <p class="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">
      {{ label }}
    </p>

    <div class="grid gap-2" :style="gridStyle">
      <UTooltip
        v-for="item in items"
        :key="item.key"
        :text="item.tooltip"
        :delay-duration="0"
      >
        <div
          class="relative h-11 overflow-hidden rounded-lg border"
          :class="itemShellClass(item)"
          :style="shellStyleFor(item)"
        >
          <div
            v-if="item.fill > 0 && !item.isInactive"
            class="absolute inset-y-0 left-0 rounded-[inherit] transition-all"
            :class="itemFillClass(item)"
            :style="{ width: `${Math.max(8, Math.min(item.fill, 1) * 100)}%` }"
          />

          <div
            v-if="item.isAnchor"
            class="absolute inset-x-2 top-1 h-0.5 rounded-full bg-primary"
          />

          <div
            class="relative flex h-full items-center justify-center"
            :class="item.isCurrent ? 'ring-1 ring-inset ring-primary/60' : ''"
          >
            <UIcon
              :name="iconNameFor(item)"
              class="size-4"
              :class="iconClassFor(item)"
            />
          </div>
        </div>
      </UTooltip>
    </div>
  </div>
</template>
