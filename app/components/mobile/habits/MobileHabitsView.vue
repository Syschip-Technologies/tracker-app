<script setup lang="ts">
import type { HabitCardSummary, HabitSectionKey } from '~/components/habits/habitCardModels'
import { getSectionMetricCharacterCount } from './mobileHabitRowPresentation'
import type { HabitResolutionMotion } from '~/types/habitMotion'
import type { HabitEntry } from '~~/lib/domain/habits'

type HabitSection = {
  key: HabitSectionKey
  title: string
  cards: HabitCardSummary[]
}

type HabitStatusCount = {
  key: HabitSectionKey
  title: string
  count: number
}

const props = withDefaults(defineProps<{
  sections: HabitSection[]
  orderedCards?: HabitCardSummary[]
  requestedDetail?: HabitCardSummary | null
  divideIntoSections?: boolean
  statusCounts: HabitStatusCount[]
  todayActivity?: boolean[]
  loading?: boolean
  error?: string | null
  showStreakPill?: boolean
  historyLoadingByHabit?: Record<string, boolean>
  historyNavigatingByHabit?: Record<string, boolean>
  historyPreparingByHabit?: Record<string, boolean>
  historyErrorByHabit?: Record<string, string | null>
  historyVisibleCountByHabit?: Record<string, number>
  initialHistoryVisibleCount?: number
  deletedHabitId?: string | null
  archivedHabitId?: string | null
  archivedCount?: number
  resolutionMotions?: Record<string, HabitResolutionMotion>
  logOverlayVisible?: boolean
  example?: boolean
  exampleEntries?: HabitEntry[]
  selectedDateKey: string
  todayKey: string
  earliestDateKey?: string
  weekStartsOn?: 0 | 1
  dateLoading?: boolean
}>(), {
  divideIntoSections: true,
  weekStartsOn: 1,
  dateLoading: false
})

const emit = defineEmits<{
  add: []
  manage: []
  log: [payload: { habitId: string; dateKey: string }]
  prepareDetail: [payload: { habitId: string; dateKey: string }]
  previousDate: []
  nextDate: []
  goToDay: [dateKey: string]
  loadOlderHistory: [habitId: string]
  navigateOlderPeriod: [habitId: string]
  prefetchOlderPeriods: [habitId: string]
  resetHistory: [habitId: string]
  delete: [habitId: string]
  archive: [habitId: string]
  dismissExample: []
}>()

const selectedSnapshot = ref<HabitCardSummary | null>(null)
const selectedHabitId = ref<string | null>(null)
const detailOpen = ref(false)
const selectedIsExample = computed(() => selectedHabitId.value === 'example-habit')
const { openCreate: openCreateHabit, openEdit: openEditHabit } = useAddHabit()
const mobileHabitDetailRequest = useMobileHabitDetailRequest()
const expanded = reactive<Record<HabitSectionKey, boolean>>({
  'due-today': true,
  'in-progress': true,
  completed: true,
  behind: true
})

const total = computed(() => props.sections.reduce((sum, section) => sum + section.cards.length, 0))
const presentedSections = computed(() => props.sections.map(section => ({
  ...section,
  metricCharacterCount: getSectionMetricCharacterCount(section.cards)
})))
const ungroupedCards = computed(() => props.orderedCards ?? props.sections.flatMap(section => section.cards))
const ungroupedMetricCharacterCount = computed(() => getSectionMetricCharacterCount(ungroupedCards.value))
const selected = computed(() => {
  if (!selectedHabitId.value) return selectedSnapshot.value
  return props.sections
    .flatMap(section => section.cards)
    .find(card => card.habit.id === selectedHabitId.value)
    ?? selectedSnapshot.value
})
const todayActivity = computed(() => props.todayActivity ?? [])
const loggedTodayCount = computed(() => todayActivity.value.filter(Boolean).length)
const loggedTodayPercent = computed(() => todayActivity.value.length
  ? Math.round((loggedTodayCount.value / todayActivity.value.length) * 100)
  : 0)
const zeroProgressMessage = computed(() => todayActivity.value.length
  ? props.selectedDateKey === props.todayKey ? 'Start with one small win!' : 'Nothing logged on this day'
  : props.selectedDateKey === props.todayKey ? 'Nothing scheduled today' : 'Nothing scheduled on this day')
const activityAriaLabel = computed(() => props.selectedDateKey === props.todayKey
  ? 'Habits logged today'
  : 'Habits logged on selected day')
function openDetail(card: HabitCardSummary) {
  selectedSnapshot.value = card
  selectedHabitId.value = card.habit.id
  detailOpen.value = true
  if (!selectedIsExample.value) emit('prepareDetail', { habitId: card.habit.id, dateKey: props.selectedDateKey })
}

watch(
  [mobileHabitDetailRequest.habitId, () => props.sections, () => props.requestedDetail],
  async ([habitId]) => {
    if (!habitId) return
    const card = props.sections
      .flatMap(section => section.cards)
      .find(item => item.habit.id === habitId)
      ?? (props.requestedDetail?.habit.id === habitId ? props.requestedDetail : null)
    if (!card) return
    const dateKey = mobileHabitDetailRequest.logDate.value
    openDetail(card)
    mobileHabitDetailRequest.consume(habitId)
    await nextTick()
    if (dateKey && detailOpen.value && selectedHabitId.value === habitId) {
      emit('log', { habitId, dateKey })
    }
  },
  { immediate: true, flush: 'post' }
)

watch(mobileHabitDetailRequest.closeRevision, () => {
  detailOpen.value = false
  selectedHabitId.value = null
  selectedSnapshot.value = null
})

function editSelectedHabit(habitId: string) {
  if (selectedIsExample.value) return
  const habit = selected.value?.habit
  if (!habit || habit.id !== habitId) return
  openEditHabit(habit, { hasEntries: !!habit.hasEntries })
}

function requestDeleteHabit(habitId: string) {
  if (selectedIsExample.value) return
  emit('delete', habitId)
}

function requestArchiveHabit(habitId: string) {
  if (selectedIsExample.value) return
  emit('archive', habitId)
}

function handleDetailAfterLeave() {
  const habitId = selectedHabitId.value
  if (habitId && !selectedIsExample.value) emit('resetHistory', habitId)
}

function createFromExample() {
  void openCreateHabit({ preserveMobileDetail: true })
}

function dismissOpenExample() {
  detailOpen.value = false
  emit('dismissExample')
}

watch(() => props.example, (example, wasExample) => {
  if (!example && wasExample && selectedIsExample.value) detailOpen.value = false
})

watch(() => props.deletedHabitId, (deletedHabitId) => {
  if (!deletedHabitId || selectedHabitId.value !== deletedHabitId) return
  detailOpen.value = false
  selectedSnapshot.value = null
})
watch(() => props.archivedHabitId, (archivedHabitId) => {
  if (!archivedHabitId || selectedHabitId.value !== archivedHabitId) return
  detailOpen.value = false
  selectedSnapshot.value = null
})
</script>

<template>
  <div class="min-h-full bg-[color:var(--mobile-ledger-page)] text-[color:var(--mobile-ledger-text)]">
    <MobileHabitsHeader
      :loading="loading"
      :date-key="props.selectedDateKey"
      :today="props.todayKey"
      :min-date="props.earliestDateKey"
      :week-starts-on="props.weekStartsOn"
      @previous="emit('previousDate')"
      @next="emit('nextDate')"
      @go-to-day="emit('goToDay', $event)"
      @manage="emit('manage')"
      @add="emit('add')"
    />

    <div v-if="props.dateLoading" class="h-0.5 overflow-hidden bg-primary/15" role="status" aria-label="Loading habits for selected date">
      <div class="h-full w-1/2 animate-pulse rounded-full bg-primary" />
    </div>

    <main class="min-h-[calc(100dvh-var(--mobile-page-header-height)-14px-var(--mobile-tabbar-height))] px-[10px] pb-[34px] pt-2" :aria-busy="props.dateLoading">
      <template v-if="loading">
        <div class="grid gap-1.5">
          <div v-for="index in 7" :key="index" class="flex min-h-[47px] items-center gap-2.5 rounded-xl border border-[var(--mobile-ledger-border)] bg-[var(--mobile-ledger-card)] px-2.5 py-2">
            <USkeleton class="size-7 rounded-md" />
            <USkeleton class="h-3.5 flex-1" />
            <USkeleton class="h-3.5 w-10" />
          </div>
        </div>
      </template>

      <MobileErrorState
        v-else-if="error && (!total || example)"
        title="Habits could not be loaded"
        description="Check your connection and try again."
      />

      <div v-else-if="example && ungroupedCards[0]" class="mt-2 overflow-hidden rounded-[var(--mobile-surface-radius)] border border-[color:var(--mobile-ledger-border)]">
        <MobileExampleGuide label="Example habit" action-label="Create habit" description="Open it to explore progress and history." placement="internal-header" dismissible @create="emit('add')" @dismiss="emit('dismissExample')" />
        <MobileHabitRow
          :summary="ungroupedCards[0]"
          :show-streak="props.showStreakPill"
          class="!rounded-t-none !border-0"
          @click="openDetail(ungroupedCards[0])"
        />
      </div>

      <MobileEmptyState
        v-else-if="!total"
        icon="i-lucide-list-checks"
        :title="archivedCount ? 'All your habits are archived' : 'Build your first daily rhythm'"
        :description="archivedCount ? 'Your history is safe. Restore a habit from Manage habits, or start a new one.' : 'Add one repeatable action and start tracking it today.'"
      >
        <UButton v-if="archivedCount" color="primary" variant="solid" icon="i-lucide-list" label="Manage habits" @click="emit('manage')" />
        <UButton :color="archivedCount ? 'neutral' : 'primary'" :variant="archivedCount ? 'outline' : 'solid'" icon="i-lucide-plus" label="Add habit" @click="emit('add')" />
      </MobileEmptyState>

      <template v-else>
        <div
          class="mt-[3px] rounded-[var(--mobile-surface-radius)] border border-[var(--mobile-ledger-border)] bg-[var(--mobile-ledger-card)] px-3 py-[9px] shadow-[var(--mobile-ledger-shadow)]"
          :class="props.divideIntoSections ? 'mb-[7px]' : 'mb-0'"
        >
          <div
            v-if="loggedTodayCount"
            class="mobile-habits-summary-progress relative h-7 overflow-hidden rounded-full border border-[var(--mobile-ledger-border)] bg-[var(--mobile-ledger-habit-track)]"
            role="progressbar"
            :aria-label="activityAriaLabel"
            :aria-valuemin="0"
            :aria-valuemax="todayActivity.length"
            :aria-valuenow="loggedTodayCount"
            :style="{ '--mobile-habits-progress': `${loggedTodayPercent}%` }"
          >
            <span class="absolute inset-y-0 left-0 w-[var(--mobile-habits-progress)] rounded-[inherit] bg-[color-mix(in_srgb,var(--home-habit-accent-done)_72%,var(--mobile-ledger-card))] transition-[width] duration-200" aria-hidden="true" />
            <strong class="absolute inset-0 grid place-items-center font-display text-[13.5px] font-extrabold leading-none text-[var(--mobile-ledger-heading)]">{{ loggedTodayCount }}/{{ todayActivity.length }}</strong>
            <span class="mobile-habits-summary-progress-filled absolute inset-0 grid place-items-center font-display text-[13.5px] font-extrabold leading-none text-[var(--habit-center-success)]" aria-hidden="true">{{ loggedTodayCount }}/{{ todayActivity.length }}</span>
          </div>
          <div v-else class="flex min-h-7 items-center justify-center text-[13.5px] font-bold text-[var(--mobile-ledger-muted)]">
            <span>{{ zeroProgressMessage }}</span>
          </div>
          <div class="grid grid-cols-4 border-t border-[var(--habit-banner-divider)] pt-2" :class="todayActivity.length ? 'mt-2' : 'mt-0 !border-t-0 !pt-px'">
            <div v-for="status in props.statusCounts" :key="status.key" class="mobile-habits-summary-status flex min-w-0 flex-col items-center justify-center gap-1.5 border-l border-[var(--habit-banner-divider)] px-0.5 py-px first:border-l-0" :data-section="status.key">
              <span class="min-w-0 text-balance text-center text-[9.5px] font-bold leading-[1.1] text-[var(--mobile-ledger-muted)]">{{ status.title }}</span>
              <strong class="shrink-0 font-display text-sm font-extrabold leading-none text-[var(--mobile-habits-summary-accent)]">{{ status.count }}</strong>
            </div>
          </div>
        </div>

        <div v-if="!props.divideIntoSections" class="pb-1">
          <div class="my-3 border-t border-[var(--mobile-surface-boundary)]" aria-hidden="true" />
          <div class="grid gap-1.5">
            <MobileHabitRow
              v-for="card in ungroupedCards"
              :key="card.habit.id"
              :summary="card"
              :show-streak="props.showStreakPill"
              :metric-character-count="ungroupedMetricCharacterCount"
              @click="openDetail(card)"
            />
          </div>
        </div>

        <section v-for="section in props.divideIntoSections ? presentedSections : []" :key="section.key" class="mt-[3px] pb-0 data-[expanded=true]:mt-[9px] data-[expanded=true]:pb-1" :data-expanded="expanded[section.key]">
          <div class="grid min-h-[39px] w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center px-8 pb-[5px] pt-0.5 text-center text-[11px] font-extrabold uppercase tracking-[0.09em] text-[var(--mobile-ledger-muted)]" :class="expanded[section.key] ? 'mb-1' : 'mb-0'">
            <span class="col-start-2 inline-flex items-center justify-center gap-[7px]">
              <span>{{ section.title }}</span>
              <span class="mobile-habits-section-count inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full border-0 bg-[var(--habit-count-neutral-bg)] px-[5px] text-[10px] tracking-normal text-[var(--habit-count-neutral-text)]" :data-section="section.key">{{ section.cards.length }}</span>
            </span>
            <UButton
              :icon="expanded[section.key] ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
              size="xs"
              color="neutral"
              variant="soft"
              class="mobile-habits-section-toggle mobile-icon-button mobile-icon-button--small mobile-vertical-chevron-button col-start-3 ml-[7px] !size-[22px] !min-h-[22px] !min-w-[22px] justify-self-start !border-transparent !bg-[var(--habit-count-neutral-bg)] !text-[var(--habit-count-neutral-text)] [&_svg]:!size-[11px]"
              :aria-label="expanded[section.key] ? `Collapse ${section.title}` : `Expand ${section.title}`"
              :aria-expanded="expanded[section.key]"
              @click="expanded[section.key] = !expanded[section.key]"
            />
          </div>
          <Transition name="mobile-habits-collapse">
            <div v-if="expanded[section.key]" class="grid gap-1.5">
              <MobileHabitRow
                v-for="card in section.cards"
                :key="card.habit.id"
                :summary="card"
                :show-streak="props.showStreakPill"
                :metric-character-count="section.metricCharacterCount"
                @click="openDetail(card)"
              />
            </div>
          </Transition>
        </section>
      </template>
    </main>

    <MobileHabitDetail
      v-model:open="detailOpen"
      :summary="selected"
      :example="selectedIsExample"
      :example-entries="exampleEntries"
      :history-loading="selected ? Boolean(props.historyLoadingByHabit?.[selected.habit.id]) : false"
      :history-navigating="selected ? Boolean(props.historyNavigatingByHabit?.[selected.habit.id]) : false"
      :history-preparing="selected ? Boolean(props.historyPreparingByHabit?.[selected.habit.id]) : false"
      :history-error="selected ? props.historyErrorByHabit?.[selected.habit.id] ?? null : null"
      :history-visible-count="selectedIsExample ? selected?.historyItems.length ?? 0 : selected
        ? props.historyVisibleCountByHabit?.[selected.habit.id] ?? props.initialHistoryVisibleCount ?? 5
        : props.initialHistoryVisibleCount ?? 5"
      :show-streak-pill="props.showStreakPill"
      :resolution-motion="selected ? props.resolutionMotions?.[selected.habit.id] ?? null : null"
      :log-overlay-visible="props.logOverlayVisible"
      :initial-date-key="props.selectedDateKey"
      @log="emit('log', $event)"
      @load-older="selected && emit('loadOlderHistory', selected.habit.id)"
      @navigate-older="selected && emit('navigateOlderPeriod', selected.habit.id)"
      @prefetch-older="selected && emit('prefetchOlderPeriods', selected.habit.id)"
      @edit="editSelectedHabit"
      @delete="requestDeleteHabit"
      @archive="requestArchiveHabit"
      @after:leave="handleDetailAfterLeave"
      @create="createFromExample"
      @dismiss-example="dismissOpenExample"
    />
  </div>
</template>

<style scoped>
.mobile-habits-summary-progress-filled {
  clip-path: inset(0 calc(100% - var(--mobile-habits-progress)) 0 0);
}
.mobile-habits-summary-status { --mobile-habits-summary-accent: var(--habit-section-neutral-accent); }
.mobile-habits-summary-status[data-section="due-today"] { --mobile-habits-summary-accent: var(--home-habit-accent-due); }
.mobile-habits-summary-status[data-section="in-progress"] { --mobile-habits-summary-accent: var(--home-habit-accent-progress); }
.mobile-habits-summary-status[data-section="completed"] { --mobile-habits-summary-accent: var(--home-habit-accent-done); }
.mobile-habits-summary-status[data-section="behind"] { --mobile-habits-summary-accent: var(--home-habit-accent-behind); }
.mobile-habits-section-count[data-section="due-today"] { background: var(--mobile-ledger-due-bg); color: var(--mobile-ledger-due-text); }
.mobile-habits-section-count[data-section="in-progress"] { background: var(--mobile-ledger-progress-bg); color: var(--mobile-ledger-progress-text); }
.mobile-habits-section-count[data-section="completed"] { background: var(--mobile-ledger-done-bg); color: var(--mobile-ledger-done-text); }
.mobile-habits-section-count[data-section="behind"] { background: var(--mobile-ledger-behind-bg); color: var(--mobile-ledger-behind-text); }
.mobile-habits-collapse-enter-active,
.mobile-habits-collapse-leave-active { transition: opacity 140ms ease, transform 140ms ease; transform-origin: top; }
.mobile-habits-collapse-enter-from,
.mobile-habits-collapse-leave-to { opacity: 0; transform: scaleY(.96); }
@media (prefers-reduced-motion: reduce) {
  .mobile-habits-summary-progress,
  .mobile-habits-collapse-enter-active,
  .mobile-habits-collapse-leave-active { transition-duration: .01ms; }
}
</style>
