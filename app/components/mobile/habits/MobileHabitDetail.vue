<script setup lang="ts">
import type { HabitCardSummary, HabitHistoryItem } from '~/components/habits/habitCardModels'
import { formatHabitGoalTooltip } from '~~/lib/domain/habitGoalText'

const open = defineModel<boolean>('open', { default: false })
const props = withDefaults(defineProps<{
  summary: HabitCardSummary | null
  historyLoading?: boolean
  historyNavigating?: boolean
  historyPreparing?: boolean
  historyError?: string | null
  historyVisibleCount?: number
}>(), {
  historyLoading: false,
  historyNavigating: false,
  historyPreparing: false,
  historyError: null,
  historyVisibleCount: 5
})

const emit = defineEmits<{
  log: [payload: { habitId: string; dateKey: string }]
  edit: [habitId: string]
  delete: [habitId: string]
  loadOlder: []
  navigateOlder: []
  prefetchOlder: []
  'after:enter': []
  'after:leave': []
}>()

const activeTab = ref<'progress' | 'chart'>('progress')
const actionMenuOpen = ref(false)
const pendingHeaderAction = ref<'edit' | 'delete' | null>(null)
const todayKey = useTodayKeyState()
const chartMounted = ref(false)
const selectedKey = ref<string | null>(null)
const pendingOlderPeriodStart = ref<string | null>(null)
const tabs = [
  { label: 'Progress', value: 'progress', icon: 'i-lucide-gauge' },
  { label: 'Chart', value: 'chart', icon: 'i-lucide-chart-no-axes-column-increasing' }
] as const
const historyItems = computed(() => props.summary?.historyItems ?? [])
const currentItem = computed(() => historyItems.value.find(item => item.isCurrent) ?? null)
const selectedItem = computed(() => historyItems.value.find(item => item.key === selectedKey.value) ?? currentItem.value ?? historyItems.value.at(-1) ?? null)
const selectedIndex = computed(() => selectedItem.value
  ? historyItems.value.findIndex(item => item.key === selectedItem.value?.key)
  : -1)
const selectedIsCurrent = computed(() => selectedItem.value?.isCurrent ?? true)
const canMoveOlder = computed(() => Boolean(
  selectedItem.value
  && props.summary
  && selectedItem.value.startDate > props.summary.habit.startDate
))
const canMoveNewer = computed(() => selectedIndex.value >= 0 && selectedIndex.value < historyItems.value.length - 1)
const selectedProgress = computed(() => {
  const item = selectedItem.value
  if (!item || item.isCurrent) return props.summary?.progress ?? null
  return item.progress
})
const selectedActualLabel = computed(() => selectedItem.value?.actualLabel ?? '—')
const selectedGoalLabel = computed(() => selectedItem.value?.goalLabel ?? null)
const selectedHasReports = computed(() => selectedItem.value?.hasReports ?? false)
const selectedPercent = computed(() => {
  const percentage = (selectedProgress.value?.ring.ratio ?? 0) * 100
  return Number.isFinite(percentage) ? Math.min(100, Math.max(0, percentage)) : 0
})
const selectedGoalMet = computed(() => selectedHasReports.value && selectedPercent.value > 0 && selectedProgress.value?.ring.tone === 'success')
const celebrateGoal = ref(false)
let celebrateGoalTimer: ReturnType<typeof setTimeout> | null = null
const currentProgressContext = computed(() => {
  if (!selectedIsCurrent.value || selectedGoalMet.value) return null
  const label = selectedProgress.value?.summaryLabel?.trim()
  return label && /\b(?:to go|left)\b/i.test(label) ? label : null
})
const currentStreakLabel = computed(() => {
  if (!selectedIsCurrent.value) return null
  const streak = props.summary?.streak ?? 0
  return streak > 0 ? String(streak) : null
})
const goalText = computed(() => formatHabitGoalTooltip(props.summary?.habit.currentConfig).goal?.replace(/^Goal:\s*/, '') ?? '')
const metricCharacterUnits = computed(() => (
  selectedActualLabel.value.length
  + ((selectedGoalLabel.value?.length ?? 0) * 0.9)
  + (selectedGoalLabel.value ? 2.5 : 0)
))
const metricSize = computed(() => (
  metricCharacterUnits.value > 28 ? 'xxs'
    : metricCharacterUnits.value > 21 ? 'xs'
      : metricCharacterUnits.value > 15 ? 'sm'
        : metricCharacterUnits.value > 10 ? 'md'
          : 'lg'
))
const tideFillStyle = computed(() => ({
  '--mobile-habit-fill-scale': selectedHasReports.value ? selectedPercent.value / 100 : 0
}))
const selectedDayKey = ref<string | null>(null)
const selectedMarkers = computed(() => selectedProgress.value?.markers ?? [])
const selectedMarker = computed(() => selectedMarkers.value.find(marker => marker.key === selectedDayKey.value) ?? null)
const selectedMarkerProgressLabel = computed(() => {
  const marker = selectedMarker.value
  if (!marker) return ''
  if (marker.goalLabel) return `${marker.actualLabel}/${marker.goalLabel}`
  if (!marker.hasReport) return 'Not done'
  return marker.actualLabel || 'Done'
})
const dateLabelFormatter = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })

function parseDateKey(dateKey: string) {
  const [year = 1970, month = 1, day = 1] = dateKey.split('-').map(value => Number.parseInt(value, 10))
  return new Date(year, month - 1, day)
}

function chooseDefaultDay() {
  const usable = selectedMarkers.value.filter(marker => !marker.isInactive && !marker.isFuture)
  selectedDayKey.value = usable.at(-1)?.key ?? null
}
const selectedDateKey = computed(() => {
  if (selectedDayKey.value) return selectedDayKey.value
  if (selectedIsCurrent.value) return todayKey.value
  return selectedItem.value?.endDate ?? todayKey.value
})
const selectedDateLabel = computed(() => selectedDateKey.value === todayKey.value
  ? 'today'
  : dateLabelFormatter.format(parseDateKey(selectedDateKey.value)))
const selectedDateHasReport = computed(() => selectedMarker.value?.hasReport
  ?? (selectedMarkers.value.length ? false : selectedItem.value?.hasReports ?? false))
const selectedLogLabel = computed(() => `${selectedDateHasReport.value ? 'Edit' : 'Log'} ${selectedDateLabel.value}`)
const selectedActionIcon = computed(() => selectedDateHasReport.value ? 'i-lucide-pencil' : 'i-lucide-plus')
const metricAriaLabel = computed(() => [
  `${selectedActualLabel.value}${selectedGoalLabel.value ? ` of ${selectedGoalLabel.value}` : ''}`,
  selectedProgress.value?.summaryLabel,
  selectedLogLabel.value
].filter(Boolean).join('. '))
const recentItems = computed(() => historyItems.value
  .slice(-Math.max(1, props.historyVisibleCount))
  .reverse())
const recentRows = computed(() => recentItems.value
  .map(item => ({ item, summary: summaryForItem(item) }))
  .filter((row): row is { item: HabitHistoryItem; summary: HabitCardSummary } => row.summary !== null))
const recentMetricCharacterCount = computed(() => recentItems.value
  .reduce((widest, item) => Math.max(widest, item.tooltipDetail.length), 3))
const hasMoreRecentPeriods = computed(() => (
  props.historyVisibleCount < historyItems.value.length
  || Boolean(props.summary?.historyHasMore)
))

function itemHasReports(item: HabitHistoryItem | null) {
  return item?.hasReports ?? false
}

function summaryForItem(item: HabitHistoryItem | null): HabitCardSummary | null {
  const summary = props.summary
  if (!summary || !item) return null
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
    progress: item.isCurrent
      ? summary.progress
      : item.progress
  }
}

function selectPeriod(item: HabitHistoryItem | null) {
  if (!item) return
  selectedKey.value = item.key
  chooseDefaultDay()
}

function movePeriod(direction: -1 | 1) {
  const item = historyItems.value[selectedIndex.value + direction]
  if (item) {
    selectPeriod(item)
    return
  }
  if (direction < 0 && canMoveOlder.value && !props.historyNavigating && selectedItem.value) {
    pendingOlderPeriodStart.value = selectedItem.value.startDate
    emit('navigateOlder')
  }
}

function logSelected() {
  if (props.summary) emit('log', { habitId: props.summary.habit.id, dateKey: selectedDateKey.value })
}

async function dispatchHeaderAction(action: 'edit' | 'delete') {
  if (pendingHeaderAction.value || !props.summary) return

  pendingHeaderAction.value = action
  actionMenuOpen.value = false

  // UDropdownMenu and the full-screen editor are both modal overlays. Give
  // the menu one render and animation frame to release its portal and focus
  // scope before opening the next overlay.
  await nextTick()
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))

  const habitId = props.summary?.habit.id
  const pendingAction = pendingHeaderAction.value
  pendingHeaderAction.value = null
  if (!habitId || !pendingAction) return
  if (pendingAction === 'edit') emit('edit', habitId)
  else emit('delete', habitId)
}

const headerActionItems = computed(() => [[
  {
    label: 'Edit habit',
    icon: 'i-lucide-pencil',
    onSelect: () => { void dispatchHeaderAction('edit') }
  },
  {
    label: 'Delete habit',
    icon: 'i-lucide-trash-2',
    color: 'error' as const,
    onSelect: () => { void dispatchHeaderAction('delete') }
  }
]])

watch(() => props.summary?.habit.id, () => {
  selectedKey.value = null
  activeTab.value = 'progress'
  chartMounted.value = false
  selectedDayKey.value = null
  void nextTick(chooseDefaultDay)
})
watch([() => selectedItem.value?.key, selectedMarkers], () => {
  if (!selectedDayKey.value || !selectedMarkers.value.some(marker => marker.key === selectedDayKey.value)) {
    chooseDefaultDay()
  }
}, { flush: 'post' })
watch(historyItems, (items) => {
  const before = pendingOlderPeriodStart.value
  if (!before) return
  const next = items.filter(item => item.endDate < before).at(-1)
  if (!next) return
  pendingOlderPeriodStart.value = null
  selectPeriod(next)
}, { flush: 'post' })
watch([open, selectedIndex, canMoveOlder], ([isOpen, index, hasOlder]) => {
  if (isOpen && hasOlder && index >= 0 && index <= 2) emit('prefetchOlder')
})
watch(() => props.historyError, error => {
  if (error) pendingOlderPeriodStart.value = null
})
watch(
  [open, () => selectedItem.value?.key, selectedGoalMet],
  ([isOpen, key, goalMet], [wasOpen, previousKey, wasGoalMet]) => {
    if (!isOpen || !goalMet || (wasOpen && key === previousKey && wasGoalMet)) return
    celebrateGoal.value = false
    void nextTick(() => {
      celebrateGoal.value = true
      if (celebrateGoalTimer) clearTimeout(celebrateGoalTimer)
      celebrateGoalTimer = setTimeout(() => { celebrateGoal.value = false }, 700)
    })
  },
  { flush: 'post' }
)
watch(activeTab, tab => {
  if (tab === 'chart') chartMounted.value = true
})
watch(open, value => {
  if (!value) {
    activeTab.value = 'progress'
    chartMounted.value = false
    selectedKey.value = null
    selectedDayKey.value = null
    pendingOlderPeriodStart.value = null
    celebrateGoal.value = false
  }
})
onBeforeUnmount(() => {
  if (celebrateGoalTimer) clearTimeout(celebrateGoalTimer)
})
</script>

<template>
  <MobileFullscreenSurface
    v-if="summary"
    v-model:open="open"
    :title="summary.title"
    :description="goalText"
    :footer-visible="activeTab === 'progress'"
    @after:enter="emit('after:enter')"
    @after:leave="emit('after:leave')"
  >
    <template #header>
      <header class="shrink-0 border-b border-[color:var(--mobile-ledger-header-border)] bg-[var(--mobile-ledger-header)] text-[var(--mobile-ledger-header-text)] shadow-[var(--mobile-ledger-header-shadow)]">
        <div class="grid min-h-[calc(var(--mobile-page-header-height)+var(--native-safe-area-top))] grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-x-1 px-[var(--mobile-page-x)] pb-[13px] pt-[calc(var(--native-safe-area-top)+9px)]">
          <UButton
            class="mobile-icon-button mobile-icon-button--header directional-chevron-button justify-self-start"
            color="neutral"
            variant="soft"
            size="xs"
            square
            icon="i-lucide-chevron-left"
            aria-label="Back to habits"
            @click="open = false"
          />
          <div class="min-w-0 text-center">
            <h2 class="truncate font-display text-[15px] font-extrabold leading-tight text-[color:var(--mobile-ledger-header-text)]">{{ summary.title }}</h2>
            <p v-if="goalText" class="mt-1 truncate text-[10.5px] font-semibold leading-tight text-[color:var(--mobile-ledger-header-muted)]">{{ goalText }}</p>
          </div>
          <UDropdownMenu v-model:open="actionMenuOpen" :items="headerActionItems">
            <UButton
              class="mobile-icon-button mobile-icon-button--header justify-self-end"
              color="neutral"
              variant="soft"
              size="xs"
              square
              icon="i-lucide-ellipsis-vertical"
              aria-label="Habit actions"
            />
          </UDropdownMenu>
        </div>
      </header>
    </template>
    <template #content-header>
      <div class="mobile-habit-detail-head">
        <div class="mobile-habit-detail-tabs" role="tablist" aria-label="Habit detail view">
          <UButton
            v-for="tab in tabs"
            :key="tab.value"
            :icon="tab.icon"
            :label="tab.label"
            size="xs"
            color="neutral"
            variant="ghost"
            class="min-h-9 w-full justify-center gap-1.5 rounded-none px-3 !py-2 text-xs font-semibold transition-[background-color,color] duration-150"
            :class="activeTab === tab.value
              ? '!bg-[var(--mobile-segmented-selected-bg)] !text-[var(--mobile-segmented-selected-text)] hover:!bg-[var(--mobile-segmented-selected-bg)] active:!bg-[var(--mobile-segmented-selected-bg)]'
              : '!bg-transparent text-[color:var(--mobile-ledger-header-muted)] hover:!bg-[color-mix(in_srgb,var(--ui-primary)_8%,transparent)] hover:text-[color:var(--mobile-ledger-header-text)]'"
            role="tab"
            :aria-selected="activeTab === tab.value"
            @click="activeTab = tab.value"
          />
        </div>
      </div>
    </template>

    <div v-if="activeTab === 'progress'" class="mobile-habit-detail-scroll">
      <MobileHabitPeriodNavigator
        :label="selectedProgress?.rangeLabel ?? ''"
        :previous-disabled="!canMoveOlder"
        :previous-loading="historyNavigating"
        :next-disabled="!canMoveNewer"
        @previous="movePeriod(-1)"
        @next="movePeriod(1)"
      />
      <section
        v-if="selectedProgress"
        class="mobile-habit-detail-overview"
        :data-tone="selectedProgress.ring.tone"
        :data-celebrate="celebrateGoal ? 'true' : undefined"
      >
        <div class="mobile-habit-detail-tide" :style="tideFillStyle" aria-hidden="true" />
        <button type="button" class="mobile-habit-detail-metric" :data-size="metricSize" :aria-label="metricAriaLabel" @click="logSelected">
          <span class="mobile-habit-detail-metric-line">
            <strong class="mobile-habit-detail-metric-actual">{{ selectedActualLabel }}</strong>
            <span v-if="selectedGoalLabel" class="mobile-habit-detail-metric-separator" aria-hidden="true">/</span>
            <span v-if="selectedGoalLabel" class="mobile-habit-detail-metric-goal">{{ selectedGoalLabel }}</span>
          </span>
        </button>
      </section>
      <div v-if="currentProgressContext || currentStreakLabel" class="mobile-habit-detail-context">
        <span v-if="currentProgressContext" class="mobile-habit-detail-context-progress">{{ currentProgressContext }}</span>
        <span v-if="currentStreakLabel" class="mobile-habit-detail-context-streak">
          <UIcon name="i-solar-flame-bold-duotone" class="size-[1.05rem] text-orange-400 dark:text-orange-400" />
          {{ currentStreakLabel }}
        </span>
      </div>

      <section v-if="selectedMarkers.length" class="mobile-habit-day-detail" aria-labelledby="mobile-habit-day-detail-title">
        <div class="mobile-habit-day-detail-heading">
          <h3 id="mobile-habit-day-detail-title">Period entries</h3>
          <div v-if="selectedMarker" class="mobile-habit-day-heading-selection" aria-live="polite">
            <strong>{{ selectedMarkerProgressLabel }}</strong>
          </div>
        </div>
        <div class="mobile-habit-day-grid">
          <button
            v-for="marker in selectedMarkers"
            :key="marker.key"
            type="button"
            class="mobile-habit-day-cell"
            :data-tone="marker.tone"
            :data-selected="marker.key === selectedDateKey ? 'true' : undefined"
            :data-reported="marker.hasReport ? 'true' : undefined"
            :disabled="marker.isInactive || marker.isFuture"
            :aria-label="`${dateLabelFormatter.format(parseDateKey(marker.key))}. ${marker.hasReport ? marker.tooltip : 'No entry'}`"
            @click="selectedDayKey = marker.key"
          >
            <small>{{ marker.label.slice(0, 2) }}</small>
            <strong>{{ marker.dateLabel }}</strong>
          </button>
        </div>
      </section>

      <section class="mobile-habit-detail-section">
        <h3>Recent periods</h3>
        <div v-if="historyPreparing" class="mobile-habit-recent-list" aria-label="Loading period history">
          <USkeleton v-for="index in 5" :key="index" class="h-[43px] w-full rounded-[var(--mobile-surface-radius)]" />
        </div>
        <div v-else-if="recentRows.length" class="mobile-habit-recent-list">
          <MobileHabitRow
            v-for="row in recentRows"
            :key="row.item.key"
            appearance="period"
            :summary="row.summary"
            :title="row.item.label"
            :value="row.item.tooltipDetail"
            :show-streak="false"
            :show-cadence="false"
            :show-completion-icon="false"
            :metric-character-count="recentMetricCharacterCount"
            :selected="row.item.key === selectedItem?.key"
            :current="row.item.isCurrent"
            compact
            @click="selectPeriod(row.item)"
          />
        </div>
        <MobileEmptyState v-else icon="i-lucide-calendar-days" title="No recent periods" description="Logged periods will appear here." />
        <p v-if="historyError" class="mobile-habit-history-error">{{ historyError }}</p>
        <UButton
          block
          color="neutral"
          variant="soft"
          size="sm"
          icon="i-lucide-arrow-down"
          :loading="historyLoading"
          :disabled="!hasMoreRecentPeriods"
          label="Load More"
          class="mt-2 min-h-11"
          @click="emit('loadOlder')"
        />
      </section>
    </div>

    <div v-else class="mobile-habit-detail-chart">
      <HabitChartModal v-if="chartMounted" :open="true" :habit="summary.habit" embedded />
    </div>

    <template #footer>
      <UButton block color="primary" variant="solid" :icon="selectedActionIcon" :label="selectedLogLabel" class="min-h-11" @click="logSelected" />
    </template>
  </MobileFullscreenSurface>
</template>

<style scoped src="./mobile-habit-detail.css"></style>
