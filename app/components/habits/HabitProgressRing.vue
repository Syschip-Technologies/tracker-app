<script setup lang="ts">
import type { HabitProgressRing } from '~/components/habits/habitCardModels';

const props = defineProps<{
  ring: HabitProgressRing;
  large?: boolean;
}>();

const size = computed(() => props.large ? 90 : 72);
const stroke = computed(() => props.large ? 8 : 7);
const radius = computed(() => (size.value - stroke.value) / 2);
const circumference = computed(() => 2 * Math.PI * radius.value);

const baseOffset = computed(() => circumference.value * (1 - Math.max(0, Math.min(props.ring.ratio, 1))));
const excessOffset = computed(() => circumference.value * (1 - Math.max(0, Math.min(props.ring.overRatio, 1))));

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

const trackColor = computed(() => {
  if (props.ring.tone === 'success') return 'color-mix(in srgb, var(--journal-green-bg) 28%, var(--ui-border))';
  if (props.ring.tone === 'warning') return 'color-mix(in srgb, var(--journal-yellow-bg) 32%, var(--ui-border))';
  if (props.ring.tone === 'error') return 'color-mix(in srgb, var(--journal-red-bg) 32%, var(--ui-border))';
  return 'color-mix(in srgb, var(--ui-border) 38%, transparent)';
});
const textToneClass = computed(() => {
  if (props.ring.textTone === 'success') return 'text-[var(--habit-mark-success)]';
  if (props.ring.textTone === 'error') return 'text-[var(--habit-mark-danger)]';
  return 'text-highlighted';
});
</script>

<template>
  <div
    class="relative flex items-center justify-center"
    :class="large ? 'h-[90px] w-[90px]' : 'h-[72px] w-[72px]'"
  >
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
        :r="radius"
        fill="none"
        :stroke="excessColor"
        stroke-linecap="round"
        :stroke-width="stroke"
        :stroke-dasharray="circumference"
        :stroke-dashoffset="excessOffset"
      />
    </svg>

    <div class="absolute inset-0 flex flex-col items-center justify-center px-2 text-center">
      <UIcon
        v-if="ring.showCheck"
        name="i-lucide-check"
        :class="large ? 'size-8 text-[var(--habit-mark-success)]' : 'size-7 text-[var(--habit-mark-success)]'"
      />
      <template v-else>
        <div
          v-if="ring.centerText"
          class="max-w-full whitespace-pre-line font-semibold tracking-tight"
          :class="[textToneClass, large ? 'text-[15px] leading-[1.05rem]' : 'text-[13px] leading-[0.95rem]']"
        >
          {{ ring.centerText }}
        </div>
        <div
          v-if="ring.centerHint"
          class="mt-0.5 max-w-full whitespace-normal break-words tracking-[0.02em]"
          :class="[props.ring.textTone ? textToneClass : 'text-muted', large ? 'text-[11px] leading-3' : 'text-[10px] leading-3']"
        >
          {{ ring.centerHint }}
        </div>
      </template>
    </div>
  </div>
</template>
