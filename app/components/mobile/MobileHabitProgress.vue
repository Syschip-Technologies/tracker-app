<script setup lang="ts">
const props = withDefaults(defineProps<{
  title: string
  meta?: string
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
    <span class="mobile-habit-check" aria-hidden="true">
      <UIcon v-if="props.state === 'done'" name="i-lucide-check" class="size-3.5" />
    </span>
    <span class="mobile-habit-copy">
      <span class="mobile-habit-title">{{ props.title }}</span>
      <span v-if="props.meta" class="mobile-habit-meta">{{ props.meta }}</span>
    </span>
  </button>
</template>
