<script setup lang="ts">
import type { HomeHabitBucket, HomeHabitSummaryItem, HomeHabitsSummary } from '~~/lib/domain/home'

const props = defineProps<{
  summary: HomeHabitsSummary
  emptyDismissed: boolean
  completionAnimationTokens: Record<string, number>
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

const RESOLUTION_HANDOFF_MS = 1680

const filters: Filter[] = [
  { key: 'due-today', label: 'Due today', count: 'dueTodayCount', items: 'dueToday' },
  { key: 'in-progress', label: 'In progress', count: 'inProgressCount', items: 'inProgress' },
  { key: 'completed', label: 'Done', count: 'completedCount', items: 'completed' },
  { key: 'behind', label: 'Behind', count: 'behindCount', items: 'behind' }
]

const initialFilter = () => filters.find((filter) => props.summary[filter.count] > 0)?.key ?? 'due-today'
const activeFilter = ref<HomeHabitBucket>(initialFilter())
const isSwitchingFilter = ref(false)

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
const previousProgressFor = (item: DisplayHabitItem) => item.transientResolution?.fromProgress ?? item.transientFill?.fromProgress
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
  isSwitchingFilter.value = true
  activeFilter.value = filter.key
  await nextTick()
  isSwitchingFilter.value = false
  void haptics.selection()
}

watch(
  () => [props.summary, props.completionAnimationTokens] as const,
  ([summary, completionAnimationTokens]) => {
    const nextItemsById: Record<string, { bucket: HomeHabitBucket; index: number; item: HomeHabitSummaryItem }> = {}
    const sectionEntries = filters.map((filter) => ({ key: filter.key, items: summary[filter.items] }))

    for (const section of sectionEntries) {
      section.items.forEach((item, index) => {
        nextItemsById[item.habitId] = { bucket: section.key, index, item }
      })
    }

    const previousMap = previousItemsById.value
    for (const section of sectionEntries) {
      for (const item of section.items) {
        const previous = previousMap[item.habitId]
        const animationToken = completionAnimationTokens[item.habitId] ?? 0
        if (!previous || previous.bucket === section.key || resolutionTransitions.value[item.habitId] || !animationToken || animationToken <= (usedCompletionTokens.get(item.habitId) ?? 0)) continue

        resolutionTransitions.value = {
          ...resolutionTransitions.value,
          [item.habitId]: {
            item,
            sourceBucket: previous.bucket,
            sourceIndex: previous.index,
            targetBucket: section.key,
            fromProgress: previous.item.progressFill * 100,
            animationToken
          }
        }
        usedCompletionTokens.set(item.habitId, animationToken)
        resolutionTimers.set(item.habitId, setTimeout(() => {
          clearResolutionTransition(item.habitId)
        }, RESOLUTION_HANDOFF_MS))
      }
    }

    for (const [habitId, latest] of Object.entries(nextItemsById)) {
      const previous = previousMap[habitId]
      const animationToken = completionAnimationTokens[habitId] ?? 0
      const progressChanged = previous && Math.abs(previous.item.progressFill - latest.item.progressFill) > 0.001
      if (!previous || previous.bucket !== latest.bucket || !progressChanged || !animationToken || animationToken <= (usedCompletionTokens.get(habitId) ?? 0)) continue
      clearInlineFillTransition(habitId)
      inlineFillTransitions.value = {
        ...inlineFillTransitions.value,
        [habitId]: { fromProgress: previous.item.progressFill * 100, animationToken }
      }
      usedCompletionTokens.set(habitId, animationToken)
      inlineFillTimers.set(habitId, setTimeout(() => clearInlineFillTransition(habitId), 720))
    }

    for (const [habitId, transition] of Object.entries({ ...resolutionTransitions.value })) {
      const latest = nextItemsById[habitId]
      if (!latest || latest.bucket !== transition.targetBucket) {
        clearResolutionTransition(habitId)
        continue
      }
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
  for (const timer of resolutionTimers.values()) clearTimeout(timer)
  resolutionTimers.clear()
  for (const timer of inlineFillTimers.values()) clearTimeout(timer)
  inlineFillTimers.clear()
})

const openHabit = (habitId: string) => {
  void haptics.selection()
  emit('openHabit', habitId)
}
</script>

<template>
  <MobileLedgerCard label="Habits" icon="i-lucide-check-circle-2" class="mobile-today-habits home-dashboard-card">
    <template #action>
      <NuxtLink
        :to="habitsDestination"
        class="mobile-today-card-action"
        aria-label="View all habits"
        title="View all habits"
      >
        <UIcon name="i-lucide-arrow-up-right" class="size-5" aria-hidden="true" />
      </NuxtLink>
    </template>

    <template v-if="props.summary.totalCount > 0">
      <div v-if="props.showStatusFilters" class="mobile-today-habit-filters" role="tablist" aria-label="Habit status">
        <button
          v-for="filter in filters"
          :key="filter.key"
          type="button"
          role="tab"
          :id="`mobile-today-habit-filter-${filter.key}`"
          :data-bucket="filter.key"
          :data-active="activeFilter === filter.key"
          :aria-selected="activeFilter === filter.key"
          :aria-label="`${filter.label}, ${displayCount(filter)}`"
          @click="chooseFilter(filter)"
        >
          <span class="mobile-today-filter-label">{{ filter.label }}</span>
          <span class="mobile-today-filter-count">{{ displayCount(filter) }}</span>
        </button>
      </div>

      <div
        class="mobile-today-habit-panel"
        :role="props.showStatusFilters ? 'tabpanel' : undefined"
        :data-filtered="props.showStatusFilters"
        :aria-labelledby="props.showStatusFilters ? `mobile-today-habit-filter-${activeFilter}` : undefined"
      >
        <TransitionGroup
          v-if="visibleItems.length"
          name="mobile-habit-list"
          :css="!isSwitchingFilter"
          tag="div"
          class="mobile-today-habit-grid"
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
            :previous-progress="previousProgressFor(item)"
            :animation-token="animationTokenFor(item)"
            @click="openHabit(item.habitId)"
          />
        </TransitionGroup>

        <div v-else class="mobile-today-habit-empty">
          <UIcon name="i-lucide-circle-dashed" class="size-5" aria-hidden="true" />
          <span>No habits in {{ activeConfig.label.toLowerCase() }}.</span>
        </div>
      </div>
    </template>

    <div v-else-if="!props.emptyDismissed" class="mobile-today-empty-prompt">
      <UIcon name="i-lucide-list-checks" class="size-6" aria-hidden="true" />
      <div class="min-w-0 flex-1">
        <strong>Build your first daily rhythm</strong>
        <p>Add a habit to start tracking it here.</p>
      </div>
      <button type="button" class="mobile-today-empty-action" @click="emit('addHabit')">Add habit</button>
      <button type="button" class="mobile-flat-icon-button" aria-label="Dismiss" @click="emit('dismissEmpty')">
        <UIcon name="i-lucide-x" class="size-4" />
      </button>
    </div>
  </MobileLedgerCard>
</template>
