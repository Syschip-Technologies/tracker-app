<script setup lang="ts">
import type { HabitCardSummary } from '~/components/habits/habitCardModels'
import { getMobileHabitPieSlicePath, presentMobileHabitRow } from './mobileHabitRowPresentation'

const props = withDefaults(defineProps<{
  summary: HabitCardSummary
  showStreak?: boolean
  metricCharacterCount?: number
  selected?: boolean
}>(), {
  showStreak: true,
  selected: false
})

const presentation = computed(() => presentMobileHabitRow(props.summary))
const pieSlicePath = computed(() => getMobileHabitPieSlicePath(presentation.value.progressPercent))
const rowStyle = computed(() => ({
  '--mobile-habit-metric-content-width': `${props.metricCharacterCount ?? presentation.value.metricCharacterCount}ch`
}))
</script>

<template>
  <button
    type="button"
    class="mobile-habits-row"
    :data-tone="summary.progress.ring.tone"
    :data-selected="props.selected ? 'true' : undefined"
    :data-emphasized="summary.hasCurrentPeriodEntries || presentation.isComplete || summary.progress.ring.tone === 'error' ? 'true' : undefined"
    :style="rowStyle"
    :aria-label="`${summary.title}. ${summary.statusLabel}. ${summary.progress.summaryLabel}. ${summary.cadenceLabel}`"
  >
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
      <span v-if="presentation.isComplete" class="mobile-habits-row-check" aria-hidden="true">
        <UIcon name="i-lucide-check" class="size-3.5" />
      </span>
      <span v-else class="mobile-habits-row-progress" aria-hidden="true">
        <svg viewBox="0 0 20 20" focusable="false">
          <circle class="mobile-habits-row-progress-track" cx="10" cy="10" r="6.25" />
          <circle v-if="presentation.progressPercent >= 100" class="mobile-habits-row-progress-slice" cx="10" cy="10" r="6.25" />
          <path v-else-if="pieSlicePath" class="mobile-habits-row-progress-slice" :d="pieSlicePath" />
          <circle class="mobile-habits-row-progress-outline" cx="10" cy="10" r="8.5" />
        </svg>
      </span>
      <span class="mobile-habits-row-metric">
        <span class="mobile-habits-row-value" :data-tone="summary.progress.ring.tone">{{ presentation.valueLabel }}</span>
        <span v-if="presentation.cadenceLabel" class="mobile-habits-row-cadence" aria-hidden="true">{{ presentation.cadenceLabel }}</span>
      </span>
    </span>
  </button>
</template>
