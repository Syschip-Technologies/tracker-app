<!--
  Invariants:
  Preserves the launching page, date-window navigation (MobileHabitPeriodNavigator), progress/chart structure and return path. Logging emits `log`; the page opens the shared HabitDayModal used by Today.
  Header actions wait one frame so the menu portal releases focus before the fullscreen editor opens. Example mode blocks logging and header actions.
  Resolution-motion tokens are consumed once per habit and only for dates inside the selected period; the tide fill is held while the log overlay is open.
-->
<script setup lang="ts">
import { appIcons } from '~/utils/appIcons'
import type { HabitEntry } from '~~/lib/domain/habits'
import type { HabitCardSummary, HabitHistoryItem } from '~/components/habits/habitCardModels'
import { formatHabitGoalTooltip } from '~~/lib/domain/habitGoalText'
import {
  MOBILE_HABIT_DETAIL_FILL_MS,
  getHabitResolutionTiming,
  type HabitResolutionMotion
} from '~/types/habitMotion'

const open = defineModel<boolean>('open', { default: false })
const props = withDefaults(defineProps<{
  summary: HabitCardSummary | null
  historyLoading?: boolean
  historyNavigating?: boolean
  historyPreparing?: boolean
  historyError?: string | null
  historyVisibleCount?: number
  showStreakPill?: boolean
  resolutionMotion?: HabitResolutionMotion | null
  logOverlayVisible?: boolean
  example?: boolean
  exampleEntries?: HabitEntry[]
  initialDateKey: string
}>(), {
  historyLoading: false,
  historyNavigating: false,
  historyPreparing: false,
  historyError: null,
  historyVisibleCount: 5,
  showStreakPill: true
})

const emit = defineEmits<{
  log: [payload: { habitId: string; dateKey: string }]
  edit: [habitId: string]
  delete: [habitId: string]
  archive: [habitId: string]
  loadOlder: []
  navigateOlder: []
  prefetchOlder: []
  create: []
  dismissExample: []
  'after:enter': []
  'after:leave': []
}>()

const activeTab = ref<'progress' | 'chart'>('progress')
const actionMenuOpen = ref(false)
const pendingHeaderAction = ref<'edit' | 'archive' | 'delete' | null>(null)
const todayKey = useTodayKeyState()
const selectedKey = ref<string | null>(null)
const pendingOlderPeriodStart = ref<string | null>(null)
const tabs = [
  { label: 'Progress', value: 'progress', icon: 'i-lucide-gauge' },
  { label: 'Chart', value: 'chart', icon: 'i-lucide-bar-chart-3' }
] as const
const historyItems = computed(() => props.summary?.historyItems ?? [])
const currentItem = computed(() => historyItems.value.find(item => item.isCurrent) ?? null)
const selectedItem = computed(() => historyItems.value.find(item => item.key === selectedKey.value) ?? currentItem.value ?? historyItems.value.at(-1) ?? null)
const selectedIndex = computed(() => selectedItem.value
  ? historyItems.value.findIndex(item => item.key === selectedItem.value?.key)
  : -1)
const selectedIsCurrent = computed(() => selectedItem.value?.isCurrent ?? true)
const canMoveOlder = computed(() => props.example
  ? selectedIndex.value > 0
  : Boolean(selectedItem.value && props.summary && selectedItem.value.startDate > props.summary.habit.startDate))
const canMoveNewer = computed(() => selectedIndex.value >= 0 && selectedIndex.value < historyItems.value.length - 1)
const selectedProgress = computed(() => {
  const item = selectedItem.value
  if (!item || item.isCurrent) return props.summary?.progress ?? null
  return item.progress
})
const selectedActualLabel = computed(() => {
  const label = selectedItem.value?.actualLabel?.trim()
  return label || '—'
})
const selectedGoalLabel = computed(() => selectedItem.value?.goalLabel ?? null)
const selectedHasReports = computed(() => selectedItem.value?.hasReports ?? false)
const selectedPercent = computed(() => {
  const percentage = (selectedProgress.value?.ring.ratio ?? 0) * 100
  return Number.isFinite(percentage) ? Math.min(100, Math.max(0, percentage)) : 0
})
const selectedGoalMet = computed(() => selectedHasReports.value && selectedProgress.value?.ring.tone === 'success')
const resolutionFeedback = ref<'completed' | 'behind' | null>(null)
const fillFeedback = ref<HabitResolutionMotion | null>(null)
const heldTideScale = ref<number | null>(null)
const heldTideTone = ref<string | null>(null)
let resolutionFeedbackTimer: ReturnType<typeof setTimeout> | null = null
const haptics = useNativeHaptics()
const usedResolutionTokens = new Map<string, number>()
const currentStreakLabel = computed(() => {
  if (!props.showStreakPill || !selectedIsCurrent.value) return null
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
  '--mobile-habit-fill-scale': heldTideScale.value ?? (selectedHasReports.value ? selectedPercent.value / 100 : 0),
  '--mobile-habit-fill-from': (fillFeedback.value?.fromProgress ?? selectedPercent.value) / 100,
  '--habit-resolution-fill-duration': `${MOBILE_HABIT_DETAIL_FILL_MS}ms`
}))

watch(() => props.logOverlayVisible, (visible) => {
  heldTideTone.value = visible ? selectedProgress.value?.ring.tone ?? null : null
  heldTideScale.value = visible
    ? (selectedHasReports.value ? selectedPercent.value / 100 : 0)
    : null
}, { flush: 'sync' })
const selectedDayKey = ref<string | null>(null)
const anchoredDateKey = ref<string | null>(null)
const appliedInitialSelection = ref<string | null>(null)
const selectedMarkers = computed(() => selectedProgress.value?.markers ?? [])
const selectedMarker = computed(() => selectedMarkers.value.find(marker => marker.key === selectedDayKey.value) ?? null)
const selectedMarkerProgressLabel = computed(() => {
  const marker = selectedMarker.value
  if (!marker) return ''
  if (marker.goalLabel) return `${marker.actualLabel}/${marker.goalLabel}`
  if (!marker.hasReport) return '-'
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
  if (anchoredDateKey.value && selectedItem.value
    && anchoredDateKey.value >= selectedItem.value.startDate
    && anchoredDateKey.value <= selectedItem.value.endDate) return anchoredDateKey.value
  if (selectedIsCurrent.value) return todayKey.value
  return selectedItem.value?.endDate ?? todayKey.value
})
const selectedDateLabel = computed(() => selectedDateKey.value === todayKey.value
  ? 'today'
  : dateLabelFormatter.format(parseDateKey(selectedDateKey.value)))
const selectedDateHasReport = computed(() => selectedMarker.value?.hasReport
  ?? (selectedMarkers.value.length ? false : selectedItem.value?.hasReports ?? false))
const selectedLogLabel = computed(() => `${selectedDateHasReport.value ? 'Edit' : 'Log'} ${selectedDateLabel.value}`)
const selectedActionIcon = computed(() => selectedDateHasReport.value ? 'i-lucide-square-pen' : 'i-lucide-plus')
const metricAriaLabel = computed(() => [
  `${selectedActualLabel.value}${selectedGoalLabel.value ? ` of ${selectedGoalLabel.value}` : ''}`,
  props.example ? '' : selectedLogLabel.value
].filter(Boolean).join('. '))
const recentItems = computed(() => {
  const recent = historyItems.value
    .slice(-Math.max(1, props.historyVisibleCount))
    .reverse()
  const selected = selectedItem.value
  return selected && !recent.some(item => item.key === selected.key)
    ? [selected, ...recent]
    : recent
})
const recentRows = computed(() => recentItems.value
  .map(item => ({ item, summary: summaryForItem(item) }))
  .filter((row): row is { item: HabitHistoryItem; summary: HabitCardSummary } => row.summary !== null))
const recentMetricCharacterCount = computed(() => recentItems.value
  .reduce((widest, item) => Math.max(widest, item.tooltipDetail.length), 3))
const hasMoreRecentPeriods = computed(() => (
  !props.example && (
    props.historyVisibleCount < historyItems.value.length
    || Boolean(props.summary?.historyHasMore)
  )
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
  anchoredDateKey.value = null
  selectedKey.value = item.key
  chooseDefaultDay()
}

function applyInitialDateSelection() {
  const habitId = props.summary?.habit.id
  const target = props.initialDateKey
  if (!open.value || !habitId || !target) return
  const requestKey = `${habitId}:${target}`
  if (appliedInitialSelection.value === requestKey) return
  const item = historyItems.value.find(candidate => target >= candidate.startDate && target <= candidate.endDate)
  if (!item) return

  selectedKey.value = item.key
  anchoredDateKey.value = target
  const marker = item.progress.markers.find(candidate => candidate.key === target && !candidate.isInactive && !candidate.isFuture)
  selectedDayKey.value = marker?.key ?? null
  appliedInitialSelection.value = requestKey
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
  if (props.example) return
  if (props.summary) emit('log', { habitId: props.summary.habit.id, dateKey: selectedDateKey.value })
}

async function dispatchHeaderAction(action: 'edit' | 'archive' | 'delete') {
  if (props.example || pendingHeaderAction.value || !props.summary) return

  pendingHeaderAction.value = action
  actionMenuOpen.value = false

  // Let the menu portal release focus before raising the fullscreen editor.
  await nextTick()
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))

  const habitId = props.summary?.habit.id
  const pendingAction = pendingHeaderAction.value
  pendingHeaderAction.value = null
  if (!habitId || !pendingAction) return
  if (pendingAction === 'edit') emit('edit', habitId)
  else if (pendingAction === 'archive') emit('archive', habitId)
  else emit('delete', habitId)
}

const headerActionItems = computed(() => [[
  {
    label: 'Edit habit',
    icon: 'i-lucide-square-pen',
    onSelect: () => { void dispatchHeaderAction('edit') }
  },
  {
    label: 'Archive habit',
    icon: 'i-lucide-archive',
    onSelect: () => { void dispatchHeaderAction('archive') }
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
  selectedDayKey.value = null
  anchoredDateKey.value = null
  appliedInitialSelection.value = null
})
watch(
  [open, () => props.initialDateKey, () => props.summary?.habit.id, () => historyItems.value.map(item => item.key).join('|')],
  () => applyInitialDateSelection(),
  { immediate: true, flush: 'post' }
)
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
  if (!props.example && isOpen && hasOlder && index >= 0 && index <= 2) emit('prefetchOlder')
})
watch(() => props.historyError, error => {
  if (error) pendingOlderPeriodStart.value = null
})
watch(() => props.summary?.habit.id, habitId => {
  const token = props.resolutionMotion?.token ?? 0
  if (habitId && token) usedResolutionTokens.set(habitId, token)
}, { flush: 'sync' })
watch(
  () => [
    props.resolutionMotion,
    open.value,
    props.summary?.habit.id,
    selectedItem.value?.startDate,
    selectedItem.value?.endDate,
    selectedHasReports.value,
    selectedProgress.value?.ring.tone
  ] as const,
  ([motion, isOpen, habitId, periodStart, periodEnd]) => {
    if (!isOpen || !habitId || !motion || !periodStart || !periodEnd) return
    if (motion.token <= (usedResolutionTokens.get(habitId) ?? 0)) return
    if (motion.habitId !== habitId) return
    if (motion.dateKey < periodStart || motion.dateKey > periodEnd) {
      usedResolutionTokens.set(habitId, motion.token)
      return
    }
    if (motion.outcome === 'completed' && !selectedGoalMet.value) return
    if (motion.outcome === 'behind' && selectedProgress.value?.ring.tone !== 'error') return
    usedResolutionTokens.set(habitId, motion.token)
    fillFeedback.value = motion
    resolutionFeedback.value = null
    void nextTick(() => {
      if (!open.value || props.summary?.habit.id !== habitId || fillFeedback.value?.token !== motion.token) return
      resolutionFeedback.value = motion.outcome === 'progress' ? null : motion.outcome
      if (motion.outcome === 'completed') void haptics.success()
      if (resolutionFeedbackTimer) clearTimeout(resolutionFeedbackTimer)
      resolutionFeedbackTimer = setTimeout(() => {
        resolutionFeedback.value = null
        fillFeedback.value = null
      }, window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : getHabitResolutionTiming(true, MOBILE_HABIT_DETAIL_FILL_MS).timeoutMs)
    })
  },
  { flush: 'pre' }
)
watch(open, value => {
  if (!value) {
    activeTab.value = 'progress'
    selectedKey.value = null
    selectedDayKey.value = null
    anchoredDateKey.value = null
    appliedInitialSelection.value = null
    pendingOlderPeriodStart.value = null
    resolutionFeedback.value = null
    fillFeedback.value = null
  }
})
onBeforeUnmount(() => {
  if (resolutionFeedbackTimer) clearTimeout(resolutionFeedbackTimer)
})

function finishResolutionFeedback(token: number) {
  if (fillFeedback.value?.token !== token) return
  if (resolutionFeedbackTimer) clearTimeout(resolutionFeedbackTimer)
  resolutionFeedbackTimer = null
  resolutionFeedback.value = null
  fillFeedback.value = null
}
</script>

<template>
  <MobileFullscreenSurface
    v-if="summary"
    v-model:open="open"
    :title="summary.title"
    :title-icon="summary.iconName"
    :description="goalText"
    header-tone="ledger"
    :footer-visible="!example && activeTab === 'progress'"
    @after:enter="emit('after:enter')"
    @after:leave="emit('after:leave')"
  >
    <template #leading>
      <UButton
        class="mobile-icon-button mobile-icon-button--header directional-chevron-button"
        color="neutral"
        variant="soft"
        size="xs"
        square
        icon="i-lucide-chevron-left"
        aria-label="Back to habits"
        @click="open = false"
      />
    </template>
    <template #done>
      <UDropdownMenu v-if="!example" v-model:open="actionMenuOpen" :items="headerActionItems">
        <UButton
          class="mobile-icon-button mobile-icon-button--header"
          color="neutral"
          variant="soft"
          size="xs"
          square
          :icon="appIcons.more"
          aria-label="Habit actions"
        />
      </UDropdownMenu>
    </template>
    <template #content-header>
      <MobileExampleGuide v-if="example" label="Example habit" action-label="Create habit" description="Explore progress and history without changing your data." placement="standalone" dismissible @create="emit('create')" @dismiss="emit('dismissExample')" />
      <div class="mobile-habit-detail-head">
        <MobileSegmentedControl
          v-model="activeTab"
          :items="tabs"
          aria-label="Habit detail view"
          kind="tabs"
          block
          class="mx-auto w-full max-w-[17rem]"
        />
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
        :data-tone="heldTideTone ?? selectedProgress.ring.tone"
      >
        <div :key="fillFeedback?.token ?? 0" class="mobile-habit-detail-tide" :class="{ 'mobile-habit-detail-tide--feedback': fillFeedback }" :style="tideFillStyle" aria-hidden="true" />
        <HabitResolutionOutline v-if="fillFeedback && resolutionFeedback" :motion="fillFeedback" mobile :fill-duration="MOBILE_HABIT_DETAIL_FILL_MS" @finished="finishResolutionFeedback" />
        <component :is="example ? 'div' : 'button'" :type="example ? undefined : 'button'" class="mobile-habit-detail-metric" :class="example ? 'pointer-events-none' : undefined" :data-size="metricSize" :role="example ? 'img' : undefined" :aria-label="metricAriaLabel" @click="logSelected">
          <span class="mobile-habit-detail-metric-line">
            <strong class="mobile-habit-detail-metric-actual">{{ selectedActualLabel }}</strong>
            <span v-if="selectedGoalLabel" class="mobile-habit-detail-metric-separator" aria-hidden="true">/</span>
            <span v-if="selectedGoalLabel" class="mobile-habit-detail-metric-goal">{{ selectedGoalLabel }}</span>
          </span>
        </component>
        <div v-if="currentStreakLabel" class="mobile-habit-detail-context">
          <span class="mobile-habit-detail-context-streak">
            <UIcon name="i-solar-flame-bold-duotone" class="size-[1.05rem] text-orange-400 dark:text-orange-400" />
            {{ currentStreakLabel }}
          </span>
        </div>
      </section>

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
          <USkeleton v-for="index in 5" :key="index" class="h-[43px] w-full rounded-card" />
        </div>
        <div v-else-if="recentRows.length" class="mobile-habit-recent-list">
          <MobileHabitRow
            v-for="row in recentRows"
            :key="row.item.key"
            :summary="row.summary"
            :title="row.item.label"
            :value="row.item.tooltipDetail"
            :show-streak="false"
            :show-icon="false"
            :show-cadence="false"
            :show-completion-icon="true"
            :metric-character-count="recentMetricCharacterCount"
            :selected="row.item.key === selectedItem?.key"
            :current="row.item.isCurrent"
            compact
            @click="selectPeriod(row.item)"
          />
        </div>
        <MobileEmptyState v-else icon="i-lucide-calendar-days" title="No recent periods" description="Logged periods will appear here." />
        <MobileErrorState v-if="historyError" class="mt-2" title="History could not load" :message="historyError" />
        <UButton
          v-if="hasMoreRecentPeriods || historyLoading"
          block
          color="neutral"
          variant="soft"
          size="sm"
          icon="i-lucide-arrow-down"
          :loading="historyLoading"
          label="Load more"
          class="mt-2 min-h-11 rounded-full font-bold"
          @click="emit('loadOlder')"
        />
      </section>
    </div>

    <div v-else class="mobile-habit-detail-chart">
      <HabitChartModal :open="true" :habit="summary.habit" :preview-entries="example ? exampleEntries ?? [] : undefined" embedded />
    </div>

    <template #footer>
      <UButton block color="primary" variant="solid" :icon="selectedActionIcon" :label="selectedLogLabel" class="min-h-11 rounded-full font-bold" @click="logSelected" />
    </template>
  </MobileFullscreenSurface>
</template>

<style scoped src="./mobile-habit-detail.css"></style>
