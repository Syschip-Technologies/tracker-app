<script setup lang="ts">
import type { HabitProgressRing } from '~/components/habits/habitCardModels';

const props = defineProps<{
  ring: HabitProgressRing;
}>();

const size = 80;
const stroke = 8;
const radius = (size - stroke) / 2;
const circumference = 2 * Math.PI * radius;

const baseOffset = computed(() => circumference * (1 - Math.max(0, Math.min(props.ring.ratio, 1))));
const excessOffset = computed(() => circumference * (1 - Math.max(0, Math.min(props.ring.overRatio, 1))));

const progressColor = computed(() => {
  if (props.ring.tone === 'success') return 'var(--journal-green-bg)';
  if (props.ring.tone === 'warning') return 'var(--journal-yellow-bg)';
  if (props.ring.tone === 'error') return 'var(--journal-red-bg)';
  return 'var(--ui-border)';
});

const excessColor = computed(() => {
  if (props.ring.excessTone === 'success') return 'color-mix(in srgb, var(--journal-green-bg) 82%, var(--journal-green-fg))';
  if (props.ring.excessTone === 'error') return 'var(--journal-red-bg)';
  if (props.ring.excessTone === 'warning') return 'var(--journal-yellow-bg)';
  return 'var(--ui-border)';
});

const trackColor = computed(() => 'color-mix(in srgb, var(--ui-border) 38%, transparent)');
</script>

<template>
  <div class="relative flex h-[80px] w-[80px] items-center justify-center">
    <svg
      class="-rotate-90"
      :width="size"
      :height="size"
      :viewBox="`0 0 ${size} ${size}`"
      aria-hidden="true"
    >
      <circle
        :cx="size / 2"
        :cy="size / 2"
        :r="radius"
        fill="none"
        :stroke="trackColor"
        :stroke-width="stroke"
      />
      <circle
        :cx="size / 2"
        :cy="size / 2"
        :r="radius"
        fill="none"
        :stroke="progressColor"
        stroke-linecap="round"
        :stroke-width="stroke"
        :stroke-dasharray="circumference"
        :stroke-dashoffset="baseOffset"
      />
      <circle
        v-if="ring.overRatio > 0"
        :cx="size / 2"
        :cy="size / 2"
        :r="radius - 2"
        fill="none"
        :stroke="excessColor"
        stroke-linecap="round"
        :stroke-width="3"
        :stroke-dasharray="circumference"
        :stroke-dashoffset="excessOffset"
      />
    </svg>

    <div class="absolute inset-0 flex flex-col items-center justify-center px-2 text-center">
      <UIcon
        v-if="ring.showCheck"
        name="i-lucide-check"
        class="size-[30px] text-[var(--habit-mark-success)]"
      />
      <template v-else>
        <div
          v-if="ring.centerText"
          class="max-w-full truncate text-[12px] font-semibold tracking-tight text-highlighted"
        >
          {{ ring.centerText }}
        </div>
        <div
          v-if="ring.centerHint"
          class="mt-0.5 text-[9px] uppercase tracking-[0.16em] text-muted"
        >
          {{ ring.centerHint }}
        </div>
      </template>
    </div>
  </div>
</template>
