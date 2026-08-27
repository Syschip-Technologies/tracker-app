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
const selectedActualLabel = computed(() => selectedItem.value?.actualLabel ?? '—')
const selectedGoalLabel = computed(() => selectedItem.value?.goalLabel ?? null)
const selectedPercent = computed(() => {
  const percentage = (selectedProgress.value?.ring.ratio ?? 0) * 100
  return Number.isFinite(percentage) ? Math.min(100, Math.max(0, percentage)) : 0
})
const goalText = computed(() => formatHabitGoalTooltip(props.summary?.habit.currentConfig).goal?.replace(/^Goal:\s*/, '') ?? '')
const ringRadius = 58
const ringCircumference = 2 * Math.PI * ringRadius
const ringOffset = computed(() => ringCircumference * (1 - (selectedPercent.value / 100)))
const ringLabelSize = computed(() => {
  const longestLabel = Math.max(selectedActualLabel.value.length, selectedGoalLabel.value?.length ?? 0)
  return Math.max(11, Math.min(31, Math.floor(102 / (Math.max(1, longestLabel) * 0.6))))
})
const ringLabelStyle = computed(() => ({ '--mobile-habit-ring-label-size': `${ringLabelSize.value}px` }))
const selectedDateKey = computed(() => {
  if (selectedIsCurrent.value) return useTodayKeyState().value
  const key = selectedItem.value?.key
  if (!key) return useTodayKeyState().value
  return key.includes(':') ? key.split(':').at(-1) || useTodayKeyState().value : key
})
const selectedLogLabel = computed(() => selectedIsCurrent.value
  ? 'Log today'
  : `Log ${selectedItem.value?.label ?? 'period'}`)
const recentItems = computed(() => historyItems.value
  .filter(item => !item.isCurrent)
  .slice()
  .reverse()
  .slice(0, 6))
const periodMetricCharacterCount = computed(() => [currentItem.value, ...recentItems.value]
  .filter(Boolean)
  .reduce((widest, item) => Math.max(widest, item?.tooltipDetail.length ?? 0), 3))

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
    :description="goalText"
    :footer-visible="activeTab === 'progress'"
    roomy-header
  >
    <template #close>
      <UButton class="mobile-habit-detail-header-button size-9 justify-center rounded-lg" color="neutral" variant="soft" size="xs" square icon="i-lucide-chevron-left" aria-label="Back to habits" @click="open = false" />
    </template>
    <template #done>
      <UDropdownMenu :items="[ [{ label: 'Edit habit', icon: 'i-lucide-pencil', onSelect: editHabit }, { label: 'Delete habit', icon: 'i-lucide-trash-2', color: 'error', onSelect: deleteHabit }] ]">
        <UButton class="mobile-habit-detail-header-button size-9 justify-center rounded-lg" color="neutral" variant="soft" size="xs" square icon="i-lucide-ellipsis-vertical" aria-label="Habit actions" />
      </UDropdownMenu>
    </template>
    <template #content-header>
      <div class="mobile-habit-detail-head">
        <UTabs v-model="activeTab" :items="tabs" value-key="value" size="sm" :content="false" class="w-full" :ui="{ list: 'mobile-habit-detail-tabs', trigger: 'min-h-10' }" />
      </div>
    </template>

    <div v-if="activeTab === 'progress'" class="mobile-habit-detail-scroll">
      <MobileHabitPeriodNavigator
        :label="selectedProgress?.rangeLabel ?? ''"
        :previous-disabled="!canMoveOlder"
        :next-disabled="!canMoveNewer"
        @previous="movePeriod(-1)"
        @next="movePeriod(1)"
      />
      <section v-if="selectedProgress" class="mobile-habit-detail-overview">
        <div
          class="mobile-habit-detail-ring"
          :data-tone="selectedProgress.ring.tone"
          role="progressbar"
          :aria-valuenow="selectedPercent"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-label="`${selectedActualLabel}${selectedGoalLabel ? ` of ${selectedGoalLabel}` : ''} progress`"
        >
          <svg viewBox="0 0 150 150" aria-hidden="true">
            <circle class="mobile-habit-detail-ring-outline" cx="75" cy="75" r="68" />
            <circle class="mobile-habit-detail-ring-track" cx="75" cy="75" :r="ringRadius" />
            <circle
              class="mobile-habit-detail-ring-value"
              cx="75"
              cy="75"
              :r="ringRadius"
              :style="{
                strokeDasharray: ringCircumference,
                strokeDashoffset: ringOffset,
                opacity: selectedPercent > 0 ? 1 : 0
              }"
            />
          </svg>
          <div class="mobile-habit-detail-ring-label" :style="ringLabelStyle">
            <strong>{{ selectedActualLabel }}</strong>
            <span v-if="selectedGoalLabel">/ {{ selectedGoalLabel }}</span>
          </div>
        </div>
        <span v-if="selectedIsCurrent && summary.streak > 0" class="mobile-habit-detail-streak">
          <UIcon name="i-lucide-flame" class="size-3.5" />
          {{ summary.streak }} {{ summary.streak === 1 ? 'day' : 'days' }}
        </span>
      </section>

      <section class="mobile-habit-detail-section">
        <h3>This period</h3>
        <div class="mobile-habit-period-list">
          <MobileHabitPeriodRow
            v-if="currentItem"
            :item="currentItem"
            :metric-character-count="periodMetricCharacterCount"
            :selected="selectedIsCurrent"
            @click="selectPeriod(currentItem)"
          />
        </div>
      </section>

      <section class="mobile-habit-detail-section">
        <h3>Recent periods</h3>
        <div v-if="recentItems.length" class="mobile-habit-period-list">
          <MobileHabitPeriodRow
            v-for="item in recentItems"
            :key="item.key"
            :item="item"
            :metric-character-count="periodMetricCharacterCount"
            :selected="item.key === selectedItem?.key"
            @click="selectPeriod(item)"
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
