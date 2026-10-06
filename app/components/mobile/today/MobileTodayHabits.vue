<script setup lang="ts">
import { appIcons } from '~/utils/appIcons'
import type { HomeHabitBucket, HomeHabitSummaryItem, HomeHabitsSummary } from '~~/lib/domain/home'
import { HABIT_STATUS_LABELS } from '~~/lib/domain/homeHabits'
import { getHabitResolutionTiming, MOBILE_HABIT_PROGRESS_FILL_MS, MOBILE_HABIT_RESOLUTION_MOVE_MS, type HabitResolutionMotion } from '~/types/habitMotion'

const props = defineProps<{
  summary: HomeHabitsSummary
  emptyDismissed: boolean
  resolutionMotions: Record<string, HabitResolutionMotion>
  showStatusFilters: boolean
}>()
const route = useRoute()
const haptics = useNativeHaptics()
const habitsDestination = computed(() => route.query.mobileShell === '1'
  ? { path: '/app/habits', query: { mobileShell: '1' } }
  : '/app/habits')

const emit = defineEmits<{
  openHabit: [habitId: string]
  addHabit: []
  dismissEmpty: []
}>()

type Filter = {
  key: HomeHabitBucket
  label: string
  count: keyof Pick<HomeHabitsSummary, 'dueTodayCount' | 'inProgressCount' | 'completedCount' | 'behindCount'>
  items: keyof Pick<HomeHabitsSummary, 'dueToday' | 'inProgress' | 'completed' | 'behind'>
}

type DisplayHabitItem = HomeHabitSummaryItem & {
  transientResolution?: {
    targetBucket: HomeHabitBucket
    fromProgress: number
    animationToken: number
  }
  transientFill?: {
    fromProgress: number
    animationToken: number
  }
}

type ResolutionTransition = {
  item: HomeHabitSummaryItem
  sourceBucket: HomeHabitBucket
  sourceIndex: number
  targetBucket: HomeHabitBucket
  fromProgress: number
  animationToken: number
}

const prefersReducedMotion = () => import.meta.client && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const filters: Filter[] = [
  { key: 'due-today', label: HABIT_STATUS_LABELS['due-today'], count: 'dueTodayCount', items: 'dueToday' },
  { key: 'in-progress', label: HABIT_STATUS_LABELS['in-progress'], count: 'inProgressCount', items: 'inProgress' },
  { key: 'completed', label: HABIT_STATUS_LABELS.completed, count: 'completedCount', items: 'completed' },
  { key: 'behind', label: HABIT_STATUS_LABELS.behind, count: 'behindCount', items: 'behind' }
]

const initialFilter = () => filters.find((filter) => props.summary[filter.count] > 0)?.key ?? 'due-today'
const activeFilter = ref<HomeHabitBucket>(initialFilter())
const isSwitchingFilter = ref(false)
const habitPanel = useTemplateRef<HTMLElement>('habit-panel')
const animatedPanelHeight = ref<number | null>(null)
let filterTransitionToken = 0
let filterTransitionTimer: ReturnType<typeof setTimeout> | null = null

const activeConfig = computed(() => filters.find((filter) => filter.key === activeFilter.value) ?? filters[0]!)
const previousItemsById = ref<Record<string, { bucket: HomeHabitBucket; index: number; item: HomeHabitSummaryItem }>>({})
const resolutionTransitions = ref<Record<string, ResolutionTransition>>({})
const resolutionTimers = new Map<string, ReturnType<typeof setTimeout>>()
const inlineFillTransitions = ref<Record<string, { fromProgress: number; animationToken: number }>>({})
const inlineFillTimers = new Map<string, ReturnType<typeof setTimeout>>()
const usedCompletionTokens = new Map<string, number>()

const displaySections = computed<Record<HomeHabitBucket, DisplayHabitItem[]>>(() => {
  const sections: Record<HomeHabitBucket, DisplayHabitItem[]> = {
    'due-today': props.summary.dueToday.filter((item) => resolutionTransitions.value[item.habitId]?.targetBucket !== 'due-today'),
    'in-progress': props.summary.inProgress.filter((item) => resolutionTransitions.value[item.habitId]?.targetBucket !== 'in-progress'),
    completed: props.summary.completed.filter((item) => resolutionTransitions.value[item.habitId]?.targetBucket !== 'completed'),
    behind: props.summary.behind.filter((item) => resolutionTransitions.value[item.habitId]?.targetBucket !== 'behind')
  }

  for (const [habitId, transition] of Object.entries(resolutionTransitions.value)) {
    const sourceItems = sections[transition.sourceBucket]
    if (sourceItems.some((item) => item.habitId === habitId)) continue
    const insertionIndex = Math.max(0, Math.min(transition.sourceIndex, sourceItems.length))
    sourceItems.splice(insertionIndex, 0, {
      ...transition.item,
      bucket: transition.sourceBucket,
      transientResolution: {
        targetBucket: transition.targetBucket,
        fromProgress: transition.fromProgress,
        animationToken: transition.animationToken
      }
    })
  }

  for (const bucket of filters.map(filter => filter.key)) {
    sections[bucket] = sections[bucket].map((item) => {
      const transientFill = inlineFillTransitions.value[item.habitId]
      return transientFill ? { ...item, transientFill } : item
    })
  }

  return sections
})

const visibleItems = computed<DisplayHabitItem[]>(() => {
  if (props.showStatusFilters) return displaySections.value[activeFilter.value]
  return filters.flatMap((filter) => displaySections.value[filter.key])
})

const displayCount = (filter: Filter) => displaySections.value[filter.key].length
const stateFor = (item: HomeHabitSummaryItem) => {
  if (item.bucket === 'completed') return 'done'
  if (item.bucket === 'behind') return 'behind'
  if (item.bucket === 'in-progress') return 'progress'
  return 'unlogged'
}
const resolutionFor = (item: DisplayHabitItem) => {
  const targetBucket = item.transientResolution?.targetBucket
  return targetBucket === 'completed' || targetBucket === 'behind' ? targetBucket : undefined
}
const previousProgressFor = (item: DisplayHabitItem) => {
  const from = item.transientResolution?.fromProgress ?? item.transientFill?.fromProgress
  if (from === undefined) return undefined
  // Terminal indicators are visually full even for a zero-count avoidance goal.
  const before = props.resolutionMotions[item.habitId]?.before.section
  return before === 'completed' || before === 'behind' ? 100 : from
}
const animationTokenFor = (item: DisplayHabitItem) => item.transientResolution?.animationToken ?? item.transientFill?.animationToken

const clearResolutionTransition = (habitId: string) => {
  const timer = resolutionTimers.get(habitId)
  if (timer) {
    clearTimeout(timer)
    resolutionTimers.delete(habitId)
  }
  if (!resolutionTransitions.value[habitId]) return
  const { [habitId]: _removed, ...next } = resolutionTransitions.value
  resolutionTransitions.value = next
}

const clearInlineFillTransition = (habitId: string) => {
  const timer = inlineFillTimers.get(habitId)
  if (timer) {
    clearTimeout(timer)
    inlineFillTimers.delete(habitId)
  }
  if (!inlineFillTransitions.value[habitId]) return
  const { [habitId]: _removed, ...next } = inlineFillTransitions.value
  inlineFillTransitions.value = next
}

const chooseFilter = async (filter: Filter) => {
  if (activeFilter.value === filter.key) return

  const panel = habitPanel.value
  const currentHeight = panel ? Math.ceil(panel.getBoundingClientRect().height) : null
  if (filterTransitionTimer) {
    clearTimeout(filterTransitionTimer)
    filterTransitionTimer = null
  }
  const transitionToken = ++filterTransitionToken
  isSwitchingFilter.value = true
  if (currentHeight !== null) animatedPanelHeight.value = currentHeight
  activeFilter.value = filter.key
  await nextTick()

  const nextPanel = habitPanel.value
  if (!nextPanel || currentHeight === null) {
    animatedPanelHeight.value = null
    isSwitchingFilter.value = false
    void haptics.selection()
    return
  }

  const emptyState = nextPanel.querySelector<HTMLElement>('.mobile-today-habits-empty-state')
  const content = nextPanel.firstElementChild as HTMLElement | null
  const targetHeight = emptyState
    ? Math.ceil(emptyState.getBoundingClientRect().bottom - nextPanel.getBoundingClientRect().top)
    : Math.ceil(content?.getBoundingClientRect().height ?? nextPanel.scrollHeight)
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  if (transitionToken !== filterTransitionToken) return
  animatedPanelHeight.value = targetHeight
  filterTransitionTimer = setTimeout(() => {
    if (transitionToken !== filterTransitionToken) return
    animatedPanelHeight.value = null
    isSwitchingFilter.value = false
    filterTransitionTimer = null
  }, 240)
  void haptics.selection()
}

watch(
  () => [props.summary, props.resolutionMotions] as const,
  ([summary, resolutionMotions]) => {
    const nextItemsById: Record<string, { bucket: HomeHabitBucket; index: number; item: HomeHabitSummaryItem }> = {}
    const sectionEntries = filters.map((filter) => ({ key: filter.key, items: summary[filter.items] }))

    for (const section of sectionEntries) {
      section.items.forEach((item, index) => {
        nextItemsById[item.habitId] = { bucket: section.key, index, item }
      })
    }

    const previousMap = previousItemsById.value
    for (const [habitId, transition] of Object.entries({ ...resolutionTransitions.value })) {
      const latest = nextItemsById[habitId]
      const latestMotion = resolutionMotions[habitId]
      if (!latest || (latestMotion && latestMotion.token > transition.animationToken)) {
        clearResolutionTransition(habitId)
      }
    }
    for (const section of sectionEntries) {
      for (const item of section.items) {
        const previous = previousMap[item.habitId]
        const motion = resolutionMotions[item.habitId]
        const animationToken = motion?.token ?? 0
        if (!previous || previous.bucket === section.key || resolutionTransitions.value[item.habitId] || !animationToken || animationToken <= (usedCompletionTokens.get(item.habitId) ?? 0)) continue

        resolutionTransitions.value = {
          ...resolutionTransitions.value,
          [item.habitId]: {
            item,
            sourceBucket: previous.bucket,
            sourceIndex: previous.index,
            targetBucket: section.key,
            fromProgress: motion?.fromProgress ?? previous.item.progressFill * 100,
            animationToken
          }
        }
        usedCompletionTokens.set(item.habitId, animationToken)
        if (motion?.outcome === 'completed') void haptics.success()
        resolutionTimers.set(item.habitId, setTimeout(() => {
          clearResolutionTransition(item.habitId)
        }, prefersReducedMotion() ? 0 : getHabitResolutionTiming(true).timeoutMs))
      }
    }

    for (const [habitId, latest] of Object.entries(nextItemsById)) {
      const previous = previousMap[habitId]
      const motion = resolutionMotions[habitId]
      const animationToken = motion?.token ?? 0
      const progressChanged = previous && Math.abs(previous.item.progressFill - latest.item.progressFill) > 0.001
      if (!previous || previous.bucket !== latest.bucket || !progressChanged || !animationToken || animationToken <= (usedCompletionTokens.get(habitId) ?? 0)) continue
      clearInlineFillTransition(habitId)
      inlineFillTransitions.value = {
        ...inlineFillTransitions.value,
        [habitId]: { fromProgress: motion?.fromProgress ?? previous.item.progressFill * 100, animationToken }
      }
      usedCompletionTokens.set(habitId, animationToken)
      inlineFillTimers.set(habitId, setTimeout(() => clearInlineFillTransition(habitId), prefersReducedMotion() ? 0 : MOBILE_HABIT_PROGRESS_FILL_MS + 250))
    }

    for (const [habitId, transition] of Object.entries({ ...resolutionTransitions.value })) {
      const latest = nextItemsById[habitId]
      if (!latest || latest.bucket !== transition.targetBucket) continue
      resolutionTransitions.value = {
        ...resolutionTransitions.value,
        [habitId]: { ...transition, item: latest.item }
      }
    }
    previousItemsById.value = nextItemsById
  },
  { immediate: true, deep: true }
)

onBeforeUnmount(() => {
  if (filterTransitionTimer) clearTimeout(filterTransitionTimer)
  for (const timer of resolutionTimers.values()) clearTimeout(timer)
  resolutionTimers.clear()
  for (const timer of inlineFillTimers.values()) clearTimeout(timer)
  inlineFillTimers.clear()
})

function finishResolution(habitId: string, token: number) {
  if (resolutionTransitions.value[habitId]?.animationToken === token) clearResolutionTransition(habitId)
  if (inlineFillTransitions.value[habitId]?.animationToken === token) clearInlineFillTransition(habitId)
}

const openHabit = (habitId: string) => {
  void haptics.selection()
  emit('openHabit', habitId)
}
</script>

<template>
  <MobileLedgerCard label="Habits" context="today" class="home-dashboard-card mobile-today-habits-card">
    <template #action>
      <NuxtLink
        :to="habitsDestination"
        class="inline-flex size-10 items-center justify-center rounded-lg text-[var(--mobile-today-accent)] focus-visible:shadow-[inset_0_0_0_2px_color-mix(in_srgb,var(--ui-primary)_45%,transparent)]"
        aria-label="View all habits"
        title="View all habits"
      >
        <UIcon name="i-lucide-arrow-up-right" class="size-5" aria-hidden="true" />
      </NuxtLink>
    </template>

    <template v-if="props.summary.totalCount > 0">
      <div v-if="props.showStatusFilters" class="mx-2.5 mt-2.5 grid grid-cols-4 gap-0.5 overflow-hidden rounded-[9px] bg-[var(--mobile-today-field)]" role="tablist" aria-label="Habit status">
        <button
          v-for="filter in filters"
          :key="filter.key"
          type="button"
          class="mobile-today-filter-button flex min-h-12 min-w-0 items-center justify-center rounded-[7px] px-1 text-[9.5px] font-bold text-[var(--mobile-today-muted)] transition-[background-color,color] duration-150"
          role="tab"
          :id="`mobile-today-habit-filter-${filter.key}`"
          :data-bucket="filter.key"
          :data-active="activeFilter === filter.key"
          :aria-selected="activeFilter === filter.key"
          :aria-label="`${filter.label}, ${displayCount(filter)}`"
          @click="chooseFilter(filter)"
        >
          <span class="mobile-today-filter-button__stack flex w-full min-w-0 flex-col items-center">
            <span class="w-full min-w-0 text-balance text-center text-[inherit] font-[inherit] uppercase leading-[1.05] tracking-[0.01em]">{{ filter.label }}</span>
            <span class="inline-flex w-full items-center justify-center text-center text-[inherit] font-[inherit] leading-none tabular-nums opacity-80">{{ displayCount(filter) }}</span>
          </span>
        </button>
      </div>

      <div
        ref="habit-panel"
        class="[overflow-anchor:none]"
        :class="animatedPanelHeight === null ? '' : 'overflow-hidden transition-[height] duration-200 ease-out motion-reduce:transition-none'"
        :style="animatedPanelHeight === null ? undefined : { height: `${animatedPanelHeight}px` }"
        :role="props.showStatusFilters ? 'tabpanel' : undefined"
        :data-filtered="props.showStatusFilters"
        :aria-labelledby="props.showStatusFilters ? `mobile-today-habit-filter-${activeFilter}` : undefined"
      >
        <TransitionGroup
          name="mobile-habit-list"
          :css="!isSwitchingFilter"
          tag="div"
          class="mobile-today-habits-grid grid grid-cols-2 gap-1.5"
          :class="visibleItems.length ? 'px-2 pb-2 pt-2.5' : undefined"
          :style="{ '--habit-resolution-move-duration': `${MOBILE_HABIT_RESOLUTION_MOVE_MS}ms` }"
          :data-direct="!props.showStatusFilters"
        >
          <MobileHabitProgress
            v-for="item in visibleItems"
            :key="item.habitId"
            :title="item.title"
            :value="item.progressLabel"
            :progress="item.progressFill * 100"
            :state="stateFor(item)"
            :tone="item.progressTone"
            :resolution="resolutionFor(item)"
            :motion="props.resolutionMotions[item.habitId]"
            :previous-progress="previousProgressFor(item)"
            :animation-token="animationTokenFor(item)"
            density="today"
            @click="openHabit(item.habitId)"
            @resolution-finished="finishResolution(item.habitId, $event)"
          />
        </TransitionGroup>

        <div v-if="!visibleItems.length" class="mobile-today-habits-empty-state flex min-h-[70px] items-center justify-center gap-2 text-[13px] text-[var(--mobile-ledger-muted)]">
          <UIcon name="i-lucide-circle-dashed" class="size-5" aria-hidden="true" />
          <span>No habits in {{ activeConfig.label.toLowerCase() }}.</span>
        </div>
      </div>
    </template>

    <div v-else-if="!props.emptyDismissed" class="flex min-h-[58px] items-center justify-between gap-3 px-3.5 py-3 text-[var(--mobile-ledger-muted)]">
      <div class="min-w-0 flex-1 space-y-0.5">
        <strong class="block text-sm font-semibold leading-snug text-[var(--mobile-ledger-heading)]">No habits added yet</strong>
        <p class="text-xs leading-relaxed text-[var(--mobile-ledger-muted)]">Add a habit to start tracking today.</p>
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <AppButton
          size="xs"
          class="h-8 px-3 text-xs font-semibold"
          @click="emit('addHabit')"
        >
          Add Habit
        </AppButton>
        <UButton
          color="error"
          variant="soft"
          size="xs"
          square
          icon="i-lucide-x"
          class="mobile-icon-button mobile-icon-button--close shrink-0"
          aria-label="Dismiss habits prompt"
          @click="emit('dismissEmpty')"
        />
      </div>
    </div>
  </MobileLedgerCard>
</template>

<style scoped>
.mobile-today-habits-card { container-type: inline-size; }
@container (max-width: 19rem) {
  .mobile-today-habits-grid { grid-template-columns: minmax(0, 1fr); }
}
.mobile-today-filter-button__stack {
  --mobile-today-filter-stack-gap: 0.375rem;
  gap: var(--mobile-today-filter-stack-gap);
  padding-block: var(--mobile-today-filter-stack-gap);
}
.mobile-today-filter-button[data-bucket="due-today"] {
  --mobile-habit-filter-bg: var(--mobile-ledger-due-bg);
  --mobile-habit-filter-border: var(--home-habit-accent-due);
  --mobile-habit-filter-text: var(--mobile-ledger-due-text);
}
.mobile-today-filter-button[data-bucket="in-progress"] {
  --mobile-habit-filter-bg: var(--mobile-ledger-progress-bg);
  --mobile-habit-filter-border: var(--mobile-ledger-progress-border);
  --mobile-habit-filter-text: var(--mobile-ledger-progress-text);
}
.mobile-today-filter-button[data-bucket="completed"] {
  --mobile-habit-filter-bg: var(--mobile-ledger-done-bg);
  --mobile-habit-filter-border: var(--home-habit-accent-done);
  --mobile-habit-filter-text: var(--mobile-ledger-done-text);
}
.mobile-today-filter-button[data-bucket="behind"] {
  --mobile-habit-filter-bg: var(--mobile-ledger-behind-bg);
  --mobile-habit-filter-border: var(--mobile-ledger-behind-border);
  --mobile-habit-filter-text: var(--mobile-ledger-behind-text);
}
.mobile-today-filter-button[data-active="true"] {
  border-radius: 0;
  background: var(--mobile-habit-filter-bg);
  color: var(--mobile-habit-filter-text);
}
.mobile-today-filter-button:focus-visible { box-shadow: 0 0 0 2px var(--mobile-habit-filter-border); }
:global(html:not(.dark)) .mobile-today-filter-button[data-bucket="completed"] {
  --mobile-habit-filter-border: color-mix(in srgb, var(--home-habit-accent-done) 52%, var(--color-green-700));
}
:global(html:not(.dark)) .mobile-today-filter-button[data-bucket="behind"] {
  --mobile-habit-filter-border: color-mix(in srgb, var(--home-habit-accent-behind) 52%, var(--color-red-700));
}
:global(.dark) .mobile-today-filter-button[data-bucket="due-today"] {
  --mobile-habit-filter-border: color-mix(in srgb, var(--home-habit-accent-due) 72%, white);
}
:global(.dark) .mobile-today-filter-button[data-bucket="completed"] {
  --mobile-habit-filter-border: color-mix(in srgb, var(--home-habit-accent-done) 72%, white);
}
.mobile-habit-list-enter-active,
.mobile-habit-list-leave-active { transition: opacity 150ms ease, transform 150ms ease; }
.mobile-habit-list-move { transition: transform var(--habit-resolution-move-duration) cubic-bezier(.2,.8,.2,1); }
.mobile-habit-list-enter-from,
.mobile-habit-list-leave-to { opacity: 0; transform: translateY(4px); }
@media (prefers-reduced-motion: reduce) {
  .mobile-habit-list-enter-active,
  .mobile-habit-list-leave-active,
  .mobile-habit-list-move { transition: none; }
  .mobile-habit-list-enter-from,
  .mobile-habit-list-leave-to { transform: none; }
}
</style>
