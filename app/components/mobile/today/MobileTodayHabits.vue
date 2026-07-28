<script setup lang="ts">
import type { HomeHabitBucket, HomeHabitSummaryItem, HomeHabitsSummary } from '~~/lib/domain/home'

const props = defineProps<{
  summary: HomeHabitsSummary
  emptyDismissed: boolean
  completionAnimationTokens: Record<string, number>
  showStatusFilters: boolean
}>()
const route = useRoute()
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
  shortLabel: string
  count: keyof Pick<HomeHabitsSummary, 'dueTodayCount' | 'inProgressCount' | 'completedCount' | 'behindCount'>
  items: keyof Pick<HomeHabitsSummary, 'dueToday' | 'inProgress' | 'completed' | 'behind'>
}

const filters: Filter[] = [
  { key: 'due-today', label: 'Due today', shortLabel: 'Due', count: 'dueTodayCount', items: 'dueToday' },
  { key: 'in-progress', label: 'In progress', shortLabel: 'Active', count: 'inProgressCount', items: 'inProgress' },
  { key: 'completed', label: 'Completed', shortLabel: 'Done', count: 'completedCount', items: 'completed' },
  { key: 'behind', label: 'Behind', shortLabel: 'Behind', count: 'behindCount', items: 'behind' }
]

const initialFilter = () => filters.find((filter) => props.summary[filter.count] > 0)?.key ?? 'due-today'
const activeFilter = ref<HomeHabitBucket>(initialFilter())
const habitPanel = useTemplateRef<HTMLElement>('habit-panel')
const reservedPanelHeight = ref(0)
const isSwitchingFilter = ref(false)

const activeConfig = computed(() => filters.find((filter) => filter.key === activeFilter.value) ?? filters[0]!)
const completionGhosts = ref<HomeHabitSummaryItem[]>([])
const completionGhostTimers = new Map<string, ReturnType<typeof setTimeout>>()
const allItems = computed<HomeHabitSummaryItem[]>(() => [
  ...props.summary.dueToday,
  ...props.summary.inProgress,
  ...props.summary.completed,
  ...props.summary.behind
])
const visibleItems = computed<HomeHabitSummaryItem[]>(() => {
  if (!props.showStatusFilters) return allItems.value
  const items = props.summary[activeConfig.value.items]
  if (activeFilter.value === 'completed') return items
  return [...items, ...completionGhosts.value.filter((ghost) => !items.some((item) => item.habitId === ghost.habitId))]
})
const stateFor = (item: HomeHabitSummaryItem) => {
  if (item.bucket === 'completed') return 'done'
  if (item.bucket === 'behind') return 'behind'
  if (item.bucket === 'in-progress') return 'progress'
  return 'unlogged'
}

const reserveCurrentPanelHeight = () => {
  const panel = habitPanel.value
  if (!panel) return
  reservedPanelHeight.value = Math.max(reservedPanelHeight.value, Math.ceil(panel.scrollHeight))
}

const chooseFilter = async (filter: Filter) => {
  if (activeFilter.value === filter.key) return
  reserveCurrentPanelHeight()
  isSwitchingFilter.value = true
  completionGhosts.value = []
  activeFilter.value = filter.key
  await nextTick()
  reserveCurrentPanelHeight()
  isSwitchingFilter.value = false
  void useNativeHaptics().selection()
}

watch(
  () => ({ ...props.completionAnimationTokens }),
  (tokens, previous = {}) => {
    for (const [habitId, token] of Object.entries(tokens)) {
      if (token === previous[habitId] || activeFilter.value === 'completed') continue
      const completed = props.summary.completed.find((item) => item.habitId === habitId)
      if (!completed) continue
      completionGhosts.value = [...completionGhosts.value.filter((item) => item.habitId !== habitId), completed]
      const previousTimer = completionGhostTimers.get(habitId)
      if (previousTimer) clearTimeout(previousTimer)
      completionGhostTimers.set(habitId, setTimeout(() => {
        completionGhosts.value = completionGhosts.value.filter((item) => item.habitId !== habitId)
        completionGhostTimers.delete(habitId)
      }, 520))
    }
  },
  { deep: true }
)

watch(
  () => visibleItems.value.length,
  async () => {
    await nextTick()
    reserveCurrentPanelHeight()
  }
)

onMounted(async () => {
  await nextTick()
  reserveCurrentPanelHeight()
})

onBeforeUnmount(() => {
  for (const timer of completionGhostTimers.values()) clearTimeout(timer)
  completionGhostTimers.clear()
})
</script>

<template>
  <MobileLedgerCard label="Habits" class="mobile-today-habits home-dashboard-card">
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
          :aria-label="`${filter.label}, ${props.summary[filter.count]}`"
          @click="chooseFilter(filter)"
        >
          <span class="mobile-today-filter-label"><span class="mobile-today-filter-long">{{ filter.label }}</span><span class="mobile-today-filter-short">{{ filter.shortLabel }}</span></span>
          <span class="mobile-today-filter-count">{{ props.summary[filter.count] }}</span>
        </button>
      </div>

      <div
        ref="habit-panel"
        class="mobile-today-habit-panel"
        :role="props.showStatusFilters ? 'tabpanel' : undefined"
        :data-filtered="props.showStatusFilters"
        :aria-labelledby="props.showStatusFilters ? `mobile-today-habit-filter-${activeFilter}` : undefined"
        :style="props.showStatusFilters && reservedPanelHeight > 0 ? { minHeight: `${reservedPanelHeight}px` } : undefined"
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
            @click="emit('openHabit', item.habitId)"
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
