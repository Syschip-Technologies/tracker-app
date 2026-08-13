<script setup lang="ts">
import type { HabitCardSummary } from '~/components/habits/habitCardModels'
import { presentMobileHabitRow } from './mobileHabitRowPresentation'

const props = withDefaults(defineProps<{
  summary: HabitCardSummary
  showStreak?: boolean
  metricCharacterCount?: number
}>(), {
  showStreak: true
})

const presentation = computed(() => presentMobileHabitRow(props.summary))
const rowStyle = computed(() => ({
  '--mobile-habit-progress': `${presentation.value.progressPercent * 3.6}deg`,
  '--mobile-habit-metric-content-width': `${props.metricCharacterCount ?? presentation.value.metricCharacterCount}ch`
}))
</script>

<template>
  <button
    type="button"
    class="mobile-habits-row"
    :data-tone="summary.progress.ring.tone"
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
      <span v-else class="mobile-habits-row-progress" :data-tone="summary.progress.ring.tone" aria-hidden="true" />
      <span class="mobile-habits-row-metric">
        <span class="mobile-habits-row-value" :data-tone="summary.progress.ring.tone">{{ presentation.valueLabel }}</span>
        <span v-if="presentation.cadenceLabel" class="mobile-habits-row-cadence" aria-hidden="true">{{ presentation.cadenceLabel }}</span>
      </span>
    </span>
  </button>
</template>
