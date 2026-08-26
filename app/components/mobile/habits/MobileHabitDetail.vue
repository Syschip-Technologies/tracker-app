<script setup lang="ts">
import type { HabitCardSummary, HabitHistoryItem } from '~/components/habits/habitCardModels'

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
const currentItem = computed(() => historyItems.value.find(item => item.isCurrent) ?? historyItems.value.at(-1) ?? null)
const selectedItem = computed(() => historyItems.value.find(item => item.key === selectedKey.value) ?? currentItem.value)
const selectedIsCurrent = computed(() => selectedItem.value?.isCurrent ?? true)
const selectedProgress = computed(() => {
  const item = selectedItem.value
  if (!item || selectedIsCurrent.value) return props.summary?.progress ?? null
  return { ...item.progress, summaryLabel: item.tooltipDetail }
})
const selectedSummary = computed<HabitCardSummary | null>(() => {
  const summary = props.summary
  const progress = selectedProgress.value
  if (!summary || !progress) return null
  return { ...summary, progress, hasCurrentPeriodEntries: selectedIsCurrent.value ? summary.hasCurrentPeriodEntries : itemHasReports(selectedItem.value) }
})
const selectedMetric = computed(() => selectedItem.value?.tooltipDetail || selectedProgress.value?.summaryLabel || '')
const selectedStatusCopy = computed(() => selectedIsCurrent.value ? props.summary?.progress.summaryLabel ?? '' : '')
const selectedPercent = computed(() => Math.min(100, Math.max(0, (selectedProgress.value?.ring.ratio ?? 0) * 100)))
const selectedDateKey = computed(() => {
  const key = selectedItem.value?.key
  if (!key) return useTodayKeyState().value
  if (key.startsWith('current:')) return key.split(':')[2] || useTodayKeyState().value
  if (key.includes(':')) return key.split(':').at(-1) || useTodayKeyState().value
  return key
})
const selectedDateLabel = computed(() => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${selectedDateKey.value}T12:00:00Z`)))

function itemHasReports(item: HabitHistoryItem | null) {
  return Boolean(item && (item.actualValue > 0 || item.progress.ring.ratio > 0 || item.isPassed))
}

watch(() => props.summary?.habit.id, () => { selectedKey.value = null; activeTab.value = 'progress'; chartMounted.value = false })
watch(activeTab, tab => { if (tab === 'chart') chartMounted.value = true })
watch(open, value => { if (!value) { activeTab.value = 'progress'; chartMounted.value = false; selectedKey.value = null } })

function selectHistory(item: HabitHistoryItem) { selectedKey.value = item.key }
function logSelected() {
  if (props.summary) emit('log', { habitId: props.summary.habit.id, dateKey: selectedDateKey.value })
}
function editHabit() { if (props.summary) emit('edit', props.summary.habit.id) }
function deleteHabit() { if (props.summary) emit('delete', props.summary.habit.id) }
</script>

<template>
  <MobileFullscreenModal v-if="summary" v-model:open="open" :title="summary.title">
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
        <p class="mobile-habit-detail-range">{{ selectedProgress.rangeLabel }}</p>
        <div class="mobile-habit-detail-metric"><strong>{{ selectedMetric }}</strong><span v-if="selectedIsCurrent">This period</span></div>
        <div class="mobile-habit-detail-progress" :data-tone="selectedProgress.ring.tone" role="progressbar" :aria-valuenow="selectedPercent" aria-valuemin="0" aria-valuemax="100" :aria-label="`${selectedMetric} progress`"><span :style="{ width: `${selectedPercent}%` }" /></div>
        <p v-if="selectedStatusCopy" class="mobile-habit-detail-status">{{ selectedStatusCopy }}</p>
        <span v-if="summary.streak > 0 && selectedIsCurrent" class="mobile-habit-detail-streak"><UIcon name="i-lucide-flame" class="size-3.5" />{{ summary.streak }} {{ summary.streak === 1 ? 'day' : 'days' }}</span>
      </section>

      <section class="mobile-habit-detail-section">
        <h3>{{ selectedIsCurrent ? 'This period' : 'Selected period' }}</h3>
        <MobileHabitRow v-if="selectedSummary" :summary="selectedSummary" :show-streak="false" :selected="selectedIsCurrent" @click="logSelected" />
      </section>

      <section class="mobile-habit-detail-section">
        <h3>Recent entries</h3>
        <div v-if="historyItems.length" class="mobile-habit-recent-list">
          <MobileHabitRow v-for="item in historyItems.slice().reverse().slice(0, 6)" :key="item.key" :summary="{ ...summary, progress: item.isCurrent ? summary.progress : { ...item.progress, summaryLabel: item.tooltipDetail } }" :show-streak="false" :selected="item.key === selectedItem?.key" @click="selectHistory(item)" />
        </div>
        <MobileEmptyState v-else icon="i-lucide-calendar-days" title="No recent entries" description="Your logged periods will appear here." />
      </section>
    </div>

    <div v-else class="mobile-habit-detail-chart"><HabitChartModal v-if="chartMounted" :open="true" :habit="summary.habit" embedded /></div>

    <template #footer>
      <div v-if="activeTab === 'progress'" class="grid grid-cols-[minmax(0,1fr)_44px] gap-2">
        <UButton block color="primary" variant="solid" icon="i-lucide-check" :label="`Log ${selectedDateLabel}`" class="min-h-11" @click="logSelected" />
        <UButton color="neutral" variant="outline" square icon="i-lucide-pencil" aria-label="Edit habit" class="min-h-11" @click="editHabit" />
      </div>
    </template>
  </MobileFullscreenModal>
</template>
