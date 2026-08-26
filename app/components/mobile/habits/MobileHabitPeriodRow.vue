<script setup lang="ts">
import type { HabitHistoryItem } from '~/components/habits/habitCardModels'

const props = withDefaults(defineProps<{
  item: HabitHistoryItem
  metricCharacterCount?: number
  selected?: boolean
}>(), {
  selected: false
})

const progressPercent = computed(() => Math.min(100, Math.max(0, props.item.progress.ring.ratio * 100)))
const rowStyle = computed(() => ({
  '--mobile-habit-metric-content-width': `${props.metricCharacterCount ?? Math.min(12, Math.max(3, props.item.tooltipDetail.length))}ch`
}))
</script>

<template>
  <button
    type="button"
    class="mobile-habit-period-row"
    :data-tone="item.progress.ring.tone"
    :data-selected="props.selected ? 'true' : undefined"
    :data-emphasized="item.actualValue > 0 || item.isPassed || item.progress.ring.tone === 'error' ? 'true' : undefined"
    :style="rowStyle"
    :aria-label="`${item.label}. ${item.tooltipDetail}`"
  >
    <span class="mobile-habit-period-row-content">
      <span class="mobile-habit-period-row-label">{{ item.label }}</span>
      <span
        class="mobile-habits-row-progress"
        role="progressbar"
        :aria-valuenow="progressPercent"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-label="`${item.label} progress`"
      >
        <span :style="{ width: `${progressPercent}%` }" />
      </span>
      <span class="mobile-habits-row-metric">
        <span class="mobile-habits-row-value" :data-tone="item.progress.ring.tone">{{ item.tooltipDetail }}</span>
      </span>
    </span>
  </button>
</template>
