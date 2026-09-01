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
  metricCharacterCount?: number
  selected?: boolean
  current?: boolean
  compact?: boolean
  badge?: string
  appearance?: 'list' | 'period'
}>(), {
  showStreak: true,
  showCadence: true,
  showCompletionIcon: true,
  selected: false,
  current: false,
  compact: false,
  appearance: 'list'
})

const presentation = computed(() => presentMobileHabitRow(props.summary))
const displayTitle = computed(() => props.title || props.summary.title)
const displayValue = computed(() => props.value ?? presentation.value.valueLabel)
const metricLength = computed(() => displayValue.value.length > 12 ? 'wide' : displayValue.value.length > 8 ? 'medium' : 'normal')
const pieSlicePath = computed(() => getMobileHabitPieSlicePath(presentation.value.progressPercent))
const isPeriodAppearance = computed(() => props.appearance === 'period')
const rowTone = computed(() => (isPeriodAppearance.value ? props.summary.progress.ring.tone : 'neutral'))
const isEmphasized = computed(() => (
  isPeriodAppearance.value
  && (props.summary.hasCurrentPeriodEntries || presentation.value.isComplete || props.summary.progress.ring.tone === 'error')
))
const rowStyle = computed(() => ({
  '--mobile-habit-metric-content-width': `${props.metricCharacterCount ?? Math.min(16, Math.max(3, displayValue.value.length))}ch`
}))
</script>

<template>
  <button
    type="button"
    class="mobile-habits-row"
    :data-tone="rowTone"
    :data-selected="props.selected ? 'true' : undefined"
    :data-current="props.current ? 'true' : undefined"
    :data-compact="props.compact ? 'true' : undefined"
    :data-emphasized="isEmphasized ? 'true' : undefined"
    :style="rowStyle"
    :aria-label="`${displayTitle}. ${displayValue}${props.showCadence && presentation.cadenceLabel ? `. ${presentation.cadenceLabel}` : ''}`"
  >
    <span class="mobile-habits-row-content">
      <span class="mobile-habits-row-icon" aria-hidden="true">
        <UIcon :name="summary.iconName" class="size-3.5" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="mobile-habits-row-heading">
          <span class="mobile-habits-row-title">{{ displayTitle }}</span>
          <span v-if="props.badge" class="mobile-habits-row-badge">{{ props.badge }}</span>
          <span v-if="showStreak && summary.streak > 0" class="mobile-habits-row-streak">
            <UIcon name="i-solar-flame-bold-duotone" class="size-3.5 text-orange-400 dark:text-orange-400" />{{ summary.streak }}
          </span>
        </span>
      </span>
      <span v-if="isPeriodAppearance && props.showCompletionIcon && presentation.isComplete" class="mobile-habits-row-check" aria-hidden="true">
        <UIcon name="i-lucide-check" class="size-3.5" />
      </span>
      <span v-else-if="isPeriodAppearance" class="mobile-habits-row-progress" aria-hidden="true">
        <svg viewBox="0 0 20 20" focusable="false">
          <circle class="mobile-habits-row-progress-track" cx="10" cy="10" r="6.25" />
          <circle v-if="presentation.progressPercent >= 100" class="mobile-habits-row-progress-slice" cx="10" cy="10" r="6.25" />
          <path v-else-if="pieSlicePath" class="mobile-habits-row-progress-slice" :d="pieSlicePath" />
          <circle class="mobile-habits-row-progress-outline" cx="10" cy="10" r="8.5" />
        </svg>
      </span>
      <span class="mobile-habits-row-metric" :data-length="metricLength">
        <span class="mobile-habits-row-value" :data-tone="rowTone">{{ displayValue }}</span>
        <span v-if="props.showCadence && presentation.cadenceLabel" class="mobile-habits-row-cadence" aria-hidden="true">{{ presentation.cadenceLabel }}</span>
      </span>
    </span>
  </button>
</template>

<style scoped src="./mobile-habit-row.css"></style>
