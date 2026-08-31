<script setup lang="ts">
import type { HabitCardSummary, HabitHistoryItem } from '~/components/habits/habitCardModels'
import { formatHabitGoalTooltip } from '~~/lib/domain/habitGoalText'

const open = defineModel<boolean>('open', { default: false })
const props = withDefaults(defineProps<{
  summary: HabitCardSummary | null
  preserveStateOnClose?: boolean
}>(), {
  preserveStateOnClose: false
})

const emit = defineEmits<{
  log: [payload: { habitId: string; dateKey: string }]
  edit: [habitId: string]
  delete: [habitId: string]
  'after:enter': []
  'after:leave': []
}>()

const activeTab = ref<'progress' | 'chart'>('progress')
const actionMenuOpen = ref(false)
const pendingHeaderAction = ref<'edit' | 'delete' | null>(null)
const todayKey = useTodayKeyState()
const chartMounted = ref(false)
const selectedKey = ref<string | null>(null)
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
const canMoveOlder = computed(() => selectedIndex.value > 0)
const canMoveNewer = computed(() => selectedIndex.value >= 0 && selectedIndex.value < historyItems.value.length - 1)
const selectedProgress = computed(() => {
  const item = selectedItem.value
  if (!item || item.isCurrent) return props.summary?.progress ?? null
  return item.progress
})
const currentSummary = computed(() => summaryForItem(currentItem.value))
const selectedActualLabel = computed(() => selectedItem.value?.actualLabel ?? '—')
const selectedGoalLabel = computed(() => selectedItem.value?.goalLabel ?? null)
const selectedHasReports = computed(() => selectedItem.value?.hasReports ?? false)
const selectedPercent = computed(() => {
  const percentage = (selectedProgress.value?.ring.ratio ?? 0) * 100
  return Number.isFinite(percentage) ? Math.min(100, Math.max(0, percentage)) : 0
})
const selectedGoalMet = computed(() => selectedHasReports.value && selectedPercent.value > 0 && selectedProgress.value?.ring.tone === 'success')
const ringContext = computed(() => {
  const streak = props.summary?.streak ?? 0
  if (streak > 0) return { kind: 'streak' as const, label: `${streak} ${streak === 1 ? 'day' : 'days'}` }
  const label = selectedProgress.value?.summaryLabel?.trim()
  return label ? { kind: 'progress' as const, label } : null
})
const goalText = computed(() => formatHabitGoalTooltip(props.summary?.habit.currentConfig).goal?.replace(/^Goal:\s*/, '') ?? '')
const ringRadius = 64
const ringCircumference = 2 * Math.PI * ringRadius
const ringOffset = computed(() => ringCircumference * (1 - (selectedPercent.value / 100)))
const ringActualElement = ref<HTMLElement | null>(null)
const ringGoalElement = ref<HTMLElement | null>(null)
const ringActualFontSize = ref(28)
const ringGoalFontSize = ref(20)
const ringLabelStyle = computed(() => ({
  '--mobile-habit-ring-actual-size': `${ringActualFontSize.value}px`,
  '--mobile-habit-ring-goal-size': `${ringGoalFontSize.value}px`
}))

function fittedMetricFontSize(
  context: CanvasRenderingContext2D,
  element: HTMLElement,
  text: string,
  availableWidth: number,
  maximumSize: number,
  minimumSize: number
) {
  const style = getComputedStyle(element)
  context.font = `${style.fontStyle} ${style.fontWeight} ${maximumSize}px ${style.fontFamily}`
  const measuredWidth = context.measureText(text).width
  if (!Number.isFinite(measuredWidth) || measuredWidth <= 0) return maximumSize

  const safeScale = Math.min(1, availableWidth / measuredWidth)
  return Math.max(minimumSize, Math.floor(maximumSize * safeScale * 10) / 10)
}

async function fitRingMetric() {
  if (!import.meta.client) return
  await nextTick()

  const actualElement = ringActualElement.value
  if (!actualElement) return
  const context = document.createElement('canvas').getContext('2d')
  if (!context) return

  const hasGoal = Boolean(selectedGoalLabel.value)
  ringActualFontSize.value = fittedMetricFontSize(
    context,
    actualElement,
    selectedActualLabel.value,
    hasGoal ? 40 : 88,
    36,
    hasGoal ? 8 : 10
  )

  const goalElement = ringGoalElement.value
  if (hasGoal && goalElement && selectedGoalLabel.value) {
    const goalMaximumSize = Math.min(24, Math.max(7, ringActualFontSize.value * 0.78))
    ringGoalFontSize.value = fittedMetricFontSize(
      context,
      goalElement,
      selectedGoalLabel.value,
      28,
      goalMaximumSize,
      7
    )
  }
}

watch([selectedActualLabel, selectedGoalLabel], () => {
  void fitRingMetric()
}, { flush: 'post' })

onMounted(() => {
  void fitRingMetric()
  void document.fonts?.ready.then(() => fitRingMetric())
})
const selectedDateKey = computed(() => {
  if (selectedIsCurrent.value) return todayKey.value
  const key = selectedItem.value?.key
  if (!key) return todayKey.value
  return key.includes(':') ? key.split(':').at(-1) || todayKey.value : key
})
const selectedLogLabel = computed(() => selectedIsCurrent.value
  ? 'Log today'
  : `Log ${selectedItem.value?.label ?? 'period'}`)
const recentItems = computed(() => historyItems.value
  .filter(item => !item.isCurrent)
  .slice()
  .reverse()
  .slice(0, 6))
const recentRows = computed(() => recentItems.value
  .map(item => ({ item, summary: summaryForItem(item) }))
  .filter((row): row is { item: HabitHistoryItem; summary: HabitCardSummary } => row.summary !== null))
const recentMetricCharacterCount = computed(() => recentItems.value
  .reduce((widest, item) => Math.max(widest, item.tooltipDetail.length), 3))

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
  if (item) selectedKey.value = item.key
}

function movePeriod(direction: -1 | 1) {
  const item = historyItems.value[selectedIndex.value + direction]
  if (item) selectedKey.value = item.key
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
})
watch(activeTab, tab => {
  if (tab === 'chart') chartMounted.value = true
})
watch(open, value => {
  if (!value) {
    if (props.preserveStateOnClose) return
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
    :dismissible="false"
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
        :next-disabled="!canMoveNewer"
        @previous="movePeriod(-1)"
        @next="movePeriod(1)"
      />
      <section v-if="selectedProgress" class="mobile-habit-detail-overview">
        <div
          class="mobile-habit-detail-ring"
          :data-tone="selectedProgress.ring.tone"
          :data-has-entry="selectedHasReports ? 'true' : undefined"
          :data-goal-met="selectedGoalMet ? 'true' : undefined"
        >
          <svg
            viewBox="0 0 150 150"
            role="progressbar"
            :aria-valuenow="selectedPercent"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-label="`${selectedActualLabel}${selectedGoalLabel ? ` of ${selectedGoalLabel}` : ''} progress`"
          >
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
          <button
            type="button"
            class="mobile-habit-detail-ring-label"
            :style="ringLabelStyle"
            :data-split="selectedGoalLabel ? 'true' : undefined"
            :aria-label="selectedLogLabel"
            @click="logSelected"
          >
            <strong ref="ringActualElement" class="mobile-habit-detail-ring-actual">{{ selectedActualLabel }}</strong>
            <i v-if="selectedGoalLabel" class="mobile-habit-detail-ring-divider" aria-hidden="true">/</i>
            <span v-if="selectedGoalLabel" ref="ringGoalElement" class="mobile-habit-detail-ring-goal">{{ selectedGoalLabel }}</span>
          </button>
        </div>
        <span v-if="ringContext" class="mobile-habit-detail-streak" :data-kind="ringContext.kind">
          <UIcon v-if="ringContext.kind === 'streak'" name="i-lucide-flame" class="size-3.5" />
          {{ ringContext.label }}
        </span>
      </section>

      <section class="mobile-habit-detail-section">
        <h3>This period</h3>
        <MobileHabitRow
          v-if="currentItem && currentSummary"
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
            :metric-character-count="recentMetricCharacterCount"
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
      <UButton block color="primary" variant="solid" icon="i-lucide-plus" :label="selectedLogLabel" class="min-h-11" @click="logSelected" />
    </template>
  </MobileFullscreenModal>
</template>

<style scoped src="./mobile-habit-detail.css"></style>
