<script setup lang="ts">
import { getMobileHabitPieSlicePath } from '~/components/mobile/habits/mobileHabitRowPresentation'

const props = withDefaults(defineProps<{
  title: string
  meta?: string
  value?: string
  progress?: number
  state?: 'unlogged' | 'progress' | 'done' | 'behind'
  tone?: 'success' | 'warning' | 'error' | 'neutral'
  resolution?: 'completed' | 'behind'
  previousProgress?: number
  animationToken?: number
  density?: 'default' | 'today'
}>(), {
  progress: 0,
  state: 'unlogged',
  tone: 'neutral',
  density: 'default'
})

const boundedProgress = computed(() => Math.min(100, Math.max(0, props.progress)))
const terminalProgress = computed(() => (
  props.state === 'done' || props.state === 'behind' || Boolean(props.resolution)
))
const targetProgress = computed(() => terminalProgress.value ? 100 : boundedProgress.value)
const renderedProgress = ref(targetProgress.value)
let progressAnimationFrame: number | null = null
const pieSlicePath = computed(() => getMobileHabitPieSlicePath(renderedProgress.value))


watch(
  () => [props.animationToken, props.resolution, props.previousProgress, targetProgress.value] as const,
  async ([animationToken, _resolution, previousProgress, target]) => {
    if (progressAnimationFrame != null) {
      cancelAnimationFrame(progressAnimationFrame)
      progressAnimationFrame = null
    }
    if (!import.meta.client || !animationToken || previousProgress === undefined) {
      renderedProgress.value = target
      return
    }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      renderedProgress.value = target
      return
    }
    const from = Math.min(100, Math.max(0, previousProgress))
    const startedAt = performance.now()
    const duration = props.resolution ? 620 : 320
    renderedProgress.value = from
    await nextTick()
    const animate = (now: number) => {
      const elapsed = Math.min(1, (now - startedAt) / duration)
      const eased = 1 - Math.pow(1 - elapsed, 3)
      renderedProgress.value = from + ((target - from) * eased)
      if (elapsed < 1) progressAnimationFrame = requestAnimationFrame(animate)
      else progressAnimationFrame = null
    }
    progressAnimationFrame = requestAnimationFrame(animate)
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  if (progressAnimationFrame != null) cancelAnimationFrame(progressAnimationFrame)
})
</script>

<template>
  <button
    type="button"
    class="mobile-habit-progress"
    :class="{ 'mobile-habit-progress--today': props.density === 'today' }"
    :data-state="props.state"
    :data-tone="props.tone"
    :data-resolution="props.resolution"
  >
    <span class="mobile-habit-copy">
      <span class="mobile-habit-title">{{ props.title }}</span>
      <span v-if="props.meta" class="mobile-habit-meta">{{ props.meta }}</span>
    </span>
    <span class="mobile-habit-trailing">
      <span v-if="props.state === 'done'" class="mobile-habit-check" aria-hidden="true">
        <UIcon name="i-lucide-check" class="size-3.5" />
      </span>
      <span v-else class="mobile-habit-pie" :data-resolution="props.resolution" aria-hidden="true">
        <svg viewBox="0 0 20 20" focusable="false">
          <circle class="mobile-habit-pie-track" cx="10" cy="10" r="6.25" />
          <circle v-if="renderedProgress >= 100" class="mobile-habit-pie-slice" cx="10" cy="10" r="6.25" />
          <path v-else-if="pieSlicePath" class="mobile-habit-pie-slice" :d="pieSlicePath" />
          <circle class="mobile-habit-pie-outline" cx="10" cy="10" r="8.5" />
        </svg>
      </span>
      <span v-if="props.value" class="mobile-habit-value">{{ props.value }}</span>
    </span>
  </button>
</template>

<style scoped src="./mobile-habit-progress.css"></style>
