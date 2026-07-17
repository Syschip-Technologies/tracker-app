<script setup lang="ts">
const props = withDefaults(defineProps<{
  title: string
  meta?: string
  value?: string
  progress?: number
  state?: 'unlogged' | 'progress' | 'done' | 'behind'
  tone?: 'success' | 'warning' | 'error' | 'neutral'
}>(), {
  progress: 0,
  state: 'unlogged',
  tone: 'neutral'
})

const boundedProgress = computed(() => Math.min(100, Math.max(0, props.progress)))
</script>

<template>
  <button type="button" class="mobile-habit-progress" :data-state="props.state" :data-tone="props.tone">
    <span class="mobile-habit-progress-fill" :style="{ width: `${boundedProgress}%` }" aria-hidden="true" />
    <span class="mobile-habit-copy">
      <span class="mobile-habit-title">{{ props.title }}</span>
      <span v-if="props.meta" class="mobile-habit-meta">{{ props.meta }}</span>
    </span>
    <span v-if="props.state === 'done'" class="mobile-habit-check" aria-hidden="true">
      <UIcon name="i-lucide-check" class="size-3.5" />
    </span>
    <span v-else-if="props.value" class="mobile-habit-value">{{ props.value }}</span>
  </button>
</template>
