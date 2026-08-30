<script setup lang="ts">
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
const hasPositiveTargetAnimation = computed(() => (
  targetProgress.value > 0
  && props.previousProgress !== undefined
  && Boolean(props.animationToken)
))
const shouldRenderFill = computed(() => renderedProgress.value > 0 || hasPositiveTargetAnimation.value)
const fillWidth = computed(() => renderedProgress.value > 0
  ? `max(14px, ${renderedProgress.value}%)`
  : '0px')


watch(
  () => [props.animationToken, props.resolution, props.previousProgress, targetProgress.value] as const,
  async ([animationToken, _resolution, previousProgress, target]) => {
    if (!import.meta.client || !animationToken || previousProgress === undefined) {
      renderedProgress.value = target
      return
    }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      renderedProgress.value = target
      return
    }
    renderedProgress.value = Math.min(100, Math.max(0, previousProgress))
    await nextTick()
    requestAnimationFrame(() => { renderedProgress.value = target })
  },
  { immediate: true }
)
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
    <span
      v-if="shouldRenderFill"
      class="mobile-habit-progress-fill"
      :style="{ width: fillWidth }"
      aria-hidden="true"
    />
    <span class="mobile-habit-copy">
      <span class="mobile-habit-title">{{ props.title }}</span>
      <span v-if="props.meta" class="mobile-habit-meta">{{ props.meta }}</span>
    </span>
    <span class="mobile-habit-trailing">
      <span v-if="props.value" class="mobile-habit-value">{{ props.value }}</span>
      <span v-if="props.state === 'done'" class="mobile-habit-check" aria-hidden="true">
        <UIcon name="i-lucide-check" class="size-3.5" />
      </span>
    </span>
    <span v-if="props.resolution" class="mobile-habit-resolution" aria-hidden="true" />
  </button>
</template>

<style scoped src="./mobile-habit-progress.css"></style>
