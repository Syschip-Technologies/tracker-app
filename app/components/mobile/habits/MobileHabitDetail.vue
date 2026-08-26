<script setup lang="ts">
import type { HabitCardSummary, HabitHistoryItem } from '~/components/habits/habitCardModels'
import { formatHabitGoalTooltip } from '~~/lib/domain/habitGoalText'

const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{ summary: HabitCardSummary | null }>()

const emit = defineEmits<{
  log: [payload: { habitId: string; dateKey: string }]
  edit: [habitId: string]
  delete: [habitId: string]
}>()

const activeTab = ref<'progress' | 'chart'>('progress')
const chartMounted = ref(false)
const selectedKey = ref<string | null>(null)
const tabs = [
  { label: 'Progress', value: 'progress', icon: 'i-lucide-gauge' },
  { label: 'Chart', value: 'chart', icon: 'i-lucide-chart-no-axes-column-increasing' }
]

const historyItems = computed(() => props.summary?.historyItems ?? [])
const currentItem = computed(() => historyItems.value.find(item => item.isCurrent) ?? null)
const selectedItem = computed(() => historyItems.value.find(item => item.key === selectedKey.value) ?? currentItem.value ?? historyItems.value.at(-1) ?? null)
const selectedIndex = computed(() => selectedItem.value
  ? historyItems.value.findIndex(item => item.key === selectedItem.value?.key)
  : -1)
const selectedIsCurrent = computed(() => selectedItem.value?.isCurrent ?? true)
const canMoveOlder = computed(() => selectedIndex.value > 0)
const canMoveNewer = computed(() => selectedIndex.value >= 0 && selectedIndex.value < historyItems.value.length - 1)
const selectedProgress = computed(() => {
  const item = selectedItem.value
  if (!item || item.isCurrent) return props.summary?.progress ?? null
  return { ...item.progress, summaryLabel: item.tooltipDetail }
})
const selectedMetric = computed(() => {
  if (selectedItem.value?.tooltipDetail) return selectedItem.value.tooltipDetail
  const ring = selectedProgress.value?.ring
  return [ring?.centerText, ring?.centerHint].filter(Boolean).join('') || selectedProgress.value?.summaryLabel || ''
})
const selectedStatusCopy = computed(() => selectedIsCurrent.value
  ? props.summary?.currentPeriodStatusLabel ?? ''
  : '')
const selectedPercent = computed(() => Math.min(100, Math.max(0, (selectedProgress.value?.ring.ratio ?? 0) * 100)))
const goalText = computed(() => formatHabitGoalTooltip(props.summary?.habit.currentConfig).goal)
const selectedDateKey = computed(() => {
  if (selectedIsCurrent.value) return useTodayKeyState().value
  const key = selectedItem.value?.key
  if (!key) return useTodayKeyState().value
  return key.includes(':') ? key.split(':').at(-1) || useTodayKeyState().value : key
})
const selectedLogLabel = computed(() => selectedIsCurrent.value
  ? 'Log today'
  : `Log ${selectedItem.value?.label ?? 'period'}`)
const currentSummary = computed(() => summaryForItem(currentItem.value))
const recentRows = computed(() => historyItems.value
  .filter(item => !item.isCurrent)
  .slice()
  .reverse()
  .slice(0, 6)
  .map(item => ({ item, summary: summaryForItem(item) }))
  .filter((row): row is { item: HabitHistoryItem, summary: HabitCardSummary } => row.summary !== null))

function itemHasReports(item: HabitHistoryItem | null) {
  return Boolean(item && (item.actualValue > 0 || item.progress.ring.ratio > 0 || item.isPassed))
}

function summaryForItem(item: HabitHistoryItem | null): HabitCardSummary | null {
  const summary = props.summary
  if (!summary || !item) return null
  if (item.isCurrent) return summary

  const statusKey: HabitCardSummary['statusKey'] = item.tone === 'success'
    ? 'completed'
    : item.tone === 'error'
      ? 'behind-goal'
      : item.tone === 'warning'
        ? 'at-risk'
        : 'open-period'

  return {
    ...summary,
    statusKey,
    statusLabel: item.tooltipDetail,
    statusTone: item.tone,
    hasCurrentPeriodEntries: itemHasReports(item),
    progress: { ...item.progress, summaryLabel: item.tooltipDetail }
  }
}

function selectPeriod(item: HabitHistoryItem | null) {
  if (item) selectedKey.value = item.key
}

function movePeriod(direction: -1 | 1) {
  const item = historyItems.value[selectedIndex.value + direction]
  if (item) selectedKey.value = item.key
}

function logSelected() {
  if (props.summary) emit('log', { habitId: props.summary.habit.id, dateKey: selectedDateKey.value })
}

function editHabit() {
  if (props.summary) emit('edit', props.summary.habit.id)
}

function deleteHabit() {
  if (props.summary) emit('delete', props.summary.habit.id)
}

watch(() => props.summary?.habit.id, () => {
  selectedKey.value = null
  activeTab.value = 'progress'
  chartMounted.value = false
})
watch(activeTab, tab => {
  if (tab === 'chart') chartMounted.value = true
})
watch(open, value => {
  if (!value) {
    activeTab.value = 'progress'
    chartMounted.value = false
    selectedKey.value = null
  }
})
</script>

<template>
  <MobileFullscreenModal
    v-if="summary"
    v-model:open="open"
    :title="summary.title"
    :footer-visible="activeTab === 'progress'"
  >
    <template #close>
      <UButton class="size-11 justify-center" color="neutral" variant="ghost" size="sm" square icon="i-lucide-chevron-left" aria-label="Back to habits" @click="open = false" />
    </template>
    <template #done>
      <UDropdownMenu :items="[ [{ label: 'Edit habit', icon: 'i-lucide-pencil', onSelect: editHabit }, { label: 'Delete habit', icon: 'i-lucide-trash-2', color: 'error', onSelect: deleteHabit }] ]">
        <UButton class="size-11 justify-center" color="neutral" variant="ghost" size="sm" square icon="i-lucide-ellipsis-vertical" aria-label="Habit actions" />
      </UDropdownMenu>
    </template>

    <div class="mobile-habit-detail-head">
      <UTabs v-model="activeTab" :items="tabs" value-key="value" size="sm" :content="false" class="w-full" :ui="{ list: 'mobile-habit-detail-tabs', trigger: 'min-h-10' }" />
    </div>

    <div v-if="activeTab === 'progress'" class="mobile-habit-detail-scroll">
      <section v-if="selectedProgress" class="mobile-habit-detail-hero">
        <div class="mobile-habit-detail-period-nav">
          <UButton
            icon="i-lucide-chevron-left"
            color="neutral"
            variant="ghost"
            size="sm"
            square
            class="size-9 justify-center p-0"
            :disabled="!canMoveOlder"
            aria-label="Previous period"
            @click="movePeriod(-1)"
          />
          <p>{{ selectedProgress.rangeLabel }}</p>
          <UButton
            icon="i-lucide-chevron-right"
            color="neutral"
            variant="ghost"
            size="sm"
            square
            class="size-9 justify-center p-0"
            :disabled="!canMoveNewer"
            aria-label="Next period"
            @click="movePeriod(1)"
          />
        </div>
        <p v-if="goalText" class="mobile-habit-detail-goal">{{ goalText }}</p>
        <div class="mobile-habit-detail-metric"><strong>{{ selectedMetric }}</strong></div>
        <div
          class="mobile-habit-detail-progress"
          :data-tone="selectedProgress.ring.tone"
          role="progressbar"
          :aria-valuenow="selectedPercent"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-label="`${selectedMetric} progress`"
        >
          <span :style="{ width: `${selectedPercent}%` }" />
        </div>
        <div v-if="selectedIsCurrent && (selectedStatusCopy || summary.streak > 0)" class="mobile-habit-detail-context">
          <p v-if="selectedStatusCopy" class="mobile-habit-detail-status">{{ selectedStatusCopy }}</p>
          <span v-if="summary.streak > 0" class="mobile-habit-detail-streak">
            <UIcon name="i-lucide-flame" class="size-3.5" />
            {{ summary.streak }} {{ summary.streak === 1 ? 'day' : 'days' }}
          </span>
        </div>
      </section>

      <section class="mobile-habit-detail-section">
        <h3>This period</h3>
        <MobileHabitRow
          v-if="currentSummary && currentItem"
          :summary="currentSummary"
          :title="currentItem.label"
          :value="currentItem.tooltipDetail"
          :show-streak="false"
          :show-cadence="false"
          :show-completion-icon="false"
          :selected="selectedIsCurrent"
          @click="selectPeriod(currentItem)"
        />
      </section>

      <section class="mobile-habit-detail-section">
        <h3>Recent periods</h3>
        <div v-if="recentRows.length" class="mobile-habit-recent-list">
          <MobileHabitRow
            v-for="row in recentRows"
            :key="row.item.key"
            :summary="row.summary"
            :title="row.item.label"
            :value="row.item.tooltipDetail"
            :show-streak="false"
            :show-cadence="false"
            :show-completion-icon="false"
            :selected="row.item.key === selectedItem?.key"
            @click="selectPeriod(row.item)"
          />
        </div>
        <MobileEmptyState v-else icon="i-lucide-calendar-days" title="No recent periods" description="Logged periods will appear here." />
      </section>
    </div>

    <div v-else class="mobile-habit-detail-chart">
      <HabitChartModal v-if="chartMounted" :open="true" :habit="summary.habit" embedded />
    </div>

    <template #footer>
      <div class="grid grid-cols-[minmax(0,1fr)_44px] gap-2">
        <UButton block color="primary" variant="solid" icon="i-lucide-plus" :label="selectedLogLabel" class="min-h-11" @click="logSelected" />
        <UButton color="neutral" variant="outline" square icon="i-lucide-pencil" aria-label="Edit habit" class="size-11 justify-center p-0" @click="editHabit" />
      </div>
    </template>
  </MobileFullscreenModal>
</template>
