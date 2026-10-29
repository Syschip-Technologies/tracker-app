<script setup lang="ts">
import { getMobileHabitPieSlicePath } from '~/components/mobile/habits/mobileHabitRowPresentation'
import { MOBILE_HABIT_RESOLUTION_FILL_MS, MOBILE_HABIT_PROGRESS_FILL_MS, habitResolutionFillEase, type HabitResolutionMotion } from '~/types/habitMotion'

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
  motion?: HabitResolutionMotion
  density?: 'default' | 'today'
}>(), {
  progress: 0,
  state: 'unlogged',
  tone: 'neutral',
  density: 'default'
})
const emit = defineEmits<{ resolutionFinished: [token: number] }>()

const boundedProgress = computed(() => Math.min(100, Math.max(0, props.progress)))
const terminalProgress = computed(() => (
  props.state === 'done' || props.state === 'behind' || Boolean(props.resolution)
))
const targetProgress = computed(() => terminalProgress.value ? 100 : boundedProgress.value)
const renderedProgress = ref(targetProgress.value)
let progressAnimationFrame: number | null = null
const pieSlicePath = computed(() => getMobileHabitPieSlicePath(renderedProgress.value))
const showCompletedCheck = computed(() => props.state === 'done' && (!props.animationToken || renderedProgress.value >= 100))


watch(
  () => [props.animationToken, props.resolution, props.previousProgress, targetProgress.value] as const,
  async ([animationToken, _resolution, previousProgress, target], _previous, onCleanup) => {
    let cancelled = false
    onCleanup(() => {
      cancelled = true
      if (progressAnimationFrame != null) cancelAnimationFrame(progressAnimationFrame)
      progressAnimationFrame = null
    })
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
    renderedProgress.value = from
    await nextTick()
    if (cancelled) return
    const startedAt = performance.now()
    const duration = props.resolution ? MOBILE_HABIT_RESOLUTION_FILL_MS : MOBILE_HABIT_PROGRESS_FILL_MS
    const animate = (now: number) => {
      if (cancelled) return
      const elapsed = Math.min(1, (now - startedAt) / duration)
      const eased = habitResolutionFillEase(elapsed)
      renderedProgress.value = from + ((target - from) * eased)
      if (elapsed < 1) progressAnimationFrame = requestAnimationFrame(animate)
      else {
        progressAnimationFrame = null
        if (!props.resolution) emit('resolutionFinished', animationToken)
      }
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
    <HabitResolutionOutline v-if="props.motion && props.resolution" :motion="props.motion" mobile @finished="emit('resolutionFinished', $event)" />
    <span v-if="showCompletedCheck" class="mobile-habit-check" aria-hidden="true">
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
    <span class="mobile-habit-copy">
      <span class="mobile-habit-title">{{ props.title }}</span>
      <span v-if="props.meta" class="mobile-habit-meta">{{ props.meta }}</span>
    </span>
    <span v-if="props.value" class="mobile-habit-value">{{ props.value }}</span>
  </button>
</template>

<style scoped src="./mobile-habit-progress.css"></style>
