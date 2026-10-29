<script setup lang="ts">
import type { CSSProperties } from 'vue'
import {
  getHabitResolutionTiming,
  type HabitResolutionMotion
} from '~/types/habitMotion'

const props = defineProps<{ motion: HabitResolutionMotion; mobile?: boolean; fillDuration?: number }>()
const emit = defineEmits<{ finished: [token: number] }>()

const timingStyle = computed<CSSProperties>(() => {
  const timing = getHabitResolutionTiming(props.mobile, props.fillDuration)
  return {
    '--habit-resolution-lifetime': `${timing.handoffMs}ms`,
    '--habit-resolution-outline-delay': `${timing.outlineDelayMs}ms`,
    '--habit-resolution-outline-duration': `${timing.outlineMs}ms`
  }
})

function finish(event: AnimationEvent) {
  // Scoped CSS suffixes keyframe names; the pseudo-element also bubbles events.
  if (event.target === event.currentTarget && event.animationName.startsWith('habitResolutionLifetime')) {
    emit('finished', props.motion.token)
  }
}
</script>

<template>
  <span
    :key="motion.token"
    class="habit-resolution-outline"
    :data-outcome="motion.outcome"
    :data-tone="motion.after.tone"
    :data-mobile="mobile || undefined"
    :style="timingStyle"
    aria-hidden="true"
    @animationend="finish"
  />
</template>

<style scoped>
.habit-resolution-outline {
  --habit-resolution-color: transparent;
  position: absolute;
  inset: 0;
  z-index: 4;
  border-radius: inherit;
  pointer-events: none;
  animation: habitResolutionLifetime var(--habit-resolution-lifetime) linear both;
}

.habit-resolution-outline[data-outcome="completed"] { --habit-resolution-color: var(--home-habit-accent-done); }
.habit-resolution-outline[data-outcome="behind"] { --habit-resolution-color: var(--home-habit-accent-behind); }
.habit-resolution-outline[data-outcome="progress"][data-tone="success"] { --habit-resolution-color: var(--home-habit-accent-done); }
.habit-resolution-outline[data-outcome="progress"][data-tone="warning"] { --habit-resolution-color: var(--home-habit-accent-progress); }
.habit-resolution-outline[data-outcome="progress"][data-tone="error"] { --habit-resolution-color: var(--home-habit-accent-behind); }
.habit-resolution-outline[data-outcome="progress"][data-tone="neutral"] { --habit-resolution-color: var(--ui-border-accented); }

.habit-resolution-outline::before {
  content: "";
  position: absolute;
  inset: 0;
  box-sizing: border-box;
  border: 1px solid var(--habit-resolution-color);
  border-radius: inherit;
  opacity: 0;
  animation: habitResolutionOutline var(--habit-resolution-outline-duration) linear var(--habit-resolution-outline-delay) both;
}

@keyframes habitResolutionLifetime {
  from, to { opacity: 1; }
}

@keyframes habitResolutionOutline {
  0%, 100% { opacity: 0; box-shadow: inset 0 0 0 0 transparent; }
  18%, 72% { opacity: 1; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--habit-resolution-color) 24%, transparent); }
}

@media (prefers-reduced-motion: reduce) {
  .habit-resolution-outline[data-mobile="true"] { display: none; animation: none; }
  .habit-resolution-outline[data-mobile="true"]::before { animation: none; }
}
</style>
