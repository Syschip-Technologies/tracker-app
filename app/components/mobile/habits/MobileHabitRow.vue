<script setup lang="ts">
import type { HabitCardSummary } from '~/components/habits/habitCardModels'

const props = withDefaults(defineProps<{
  summary: HabitCardSummary
  showStreak?: boolean
}>(), {
  showStreak: true
})

const progress = computed(() => Math.min(100, Math.max(0, props.summary.progress.ring.ratio * 100)))
const isComplete = computed(() => props.summary.progress.ring.showCheck || props.summary.statusKey === 'completed')
const valueLabel = computed(() => {
  if (isComplete.value) return null
  if (!props.summary.habit.hasEntries || props.summary.historyEmpty) return 'No history'
  const ring = props.summary.progress.ring
  return [ring.centerText, ring.centerHint].filter(Boolean).join('') || props.summary.statusLabel
})
</script>

<template>
  <button
    type="button"
    class="mobile-habits-row"
    :data-tone="summary.progress.ring.tone"
    :aria-label="`${summary.title}. ${summary.statusLabel}. ${summary.progress.summaryLabel}`"
  >
    <span class="mobile-habits-row-fill" :style="{ width: `${progress}%` }" aria-hidden="true" />
    <span class="mobile-habits-row-content">
      <span class="mobile-habits-row-icon" aria-hidden="true">
        <UIcon :name="summary.iconName" class="size-3.5" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="mobile-habits-row-heading">
          <span class="mobile-habits-row-title">{{ summary.title }}</span>
          <span v-if="showStreak && summary.streak > 0" class="mobile-habits-row-streak">
            <UIcon name="i-lucide-flame" class="size-3" />{{ summary.streak }}
          </span>
        </span>
      </span>
      <span v-if="isComplete" class="mobile-habits-row-check" aria-label="Completed">
        <UIcon name="i-lucide-check" class="size-3.5" />
      </span>
      <span v-else class="mobile-habits-row-value">{{ valueLabel }}</span>
    </span>
  </button>
</template>
