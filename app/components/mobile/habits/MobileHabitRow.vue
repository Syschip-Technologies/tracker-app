<!--
  Invariants:
  Canonical habit identity, progress indicator, cadence metric, divider alignment and semantic state color; reuse wherever the record is listed.
  Single-day binary habits show an outcome label, never the internal 1/0 fraction: unreported -> "Not logged"; recorded -> Done/Not done or Avoided/Not avoided (lib/domain/habitProgress.ts, mobileHabitRowPresentation.ts).
  The button's aria-label carries title, value and cadence while visual parts are aria-hidden. Metric column width comes from the section's shared metricCharacterCount (MobileHabitsView) to keep dividers aligned.
-->
<script setup lang="ts">
import type { HabitCardSummary } from '~/components/habits/habitCardModels'
import { getMobileHabitPieSlicePath, presentMobileHabitRow } from './mobileHabitRowPresentation'

const props = withDefaults(defineProps<{
  summary: HabitCardSummary
  title?: string
  value?: string
  showStreak?: boolean
  showCadence?: boolean
  showCompletionIcon?: boolean
  showIcon?: boolean
  metricCharacterCount?: number
  selected?: boolean
  current?: boolean
  compact?: boolean
  badge?: string
}>(), {
  showStreak: true,
  showCadence: true,
  showCompletionIcon: true,
  showIcon: true,
  selected: false,
  current: false,
  compact: false
})

const presentation = computed(() => presentMobileHabitRow(props.summary))
const displayTitle = computed(() => props.title || props.summary.title)
const displayValue = computed(() => props.value ?? presentation.value.valueLabel)
const pieSlicePath = computed(() => getMobileHabitPieSlicePath(presentation.value.progressPercent))
const rowStyle = computed(() => ({
  '--mobile-habit-metric-content-width': `${props.metricCharacterCount ?? Math.min(12, Math.max(3, displayValue.value.length))}ch`
}))
</script>

<template>
  <button
    type="button"
    class="mobile-habits-row"
    :data-tone="summary.progress.ring.tone"
    :data-selected="props.selected ? 'true' : undefined"
    :data-current="props.current ? 'true' : undefined"
    :data-compact="props.compact ? 'true' : undefined"
    :data-emphasized="summary.hasCurrentPeriodEntries || presentation.isComplete || summary.progress.ring.tone === 'error' ? 'true' : undefined"
    :data-show-icon="props.showIcon ? 'true' : 'false'"
    :style="rowStyle"
    :aria-label="`${displayTitle}. ${displayValue}${props.showCadence && presentation.cadenceLabel ? `. ${presentation.cadenceLabel}` : ''}`"
  >
    <span v-if="showStreak && summary.streak > 0" class="mobile-habits-row-streak" aria-hidden="true">
      <UIcon name="i-solar-flame-bold-duotone" class="text-orange-400 dark:text-orange-400" />{{ summary.streak }}
    </span>
    <span class="mobile-habits-row-content">
      <span v-if="props.showIcon" class="mobile-habits-row-icon" aria-hidden="true">
        <UIcon :name="summary.iconName" :class="props.compact ? 'size-[17px]' : 'size-[18px]'" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="mobile-habits-row-heading">
          <span class="mobile-habits-row-title">{{ displayTitle }}</span>
          <span v-if="props.badge" class="mobile-habits-row-badge">{{ props.badge }}</span>
        </span>
      </span>
      <span v-if="props.showCompletionIcon && presentation.isComplete" class="mobile-habits-row-check" aria-hidden="true">
        <UIcon name="i-lucide-check" />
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
        <span class="mobile-habits-row-value" :data-tone="summary.progress.ring.tone">{{ displayValue }}</span>
        <span v-if="props.showCadence && presentation.cadenceLabel" class="mobile-habits-row-cadence" aria-hidden="true">{{ presentation.cadenceLabel }}</span>
      </span>
    </span>
  </button>
</template>

<style scoped src="./mobile-habit-row.css"></style>
