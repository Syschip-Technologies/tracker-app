<script setup lang="ts">
import type { HabitCardSummary, HabitSectionKey } from '~/components/habits/habitCardModels'
import { getSectionMetricCharacterCount } from './mobileHabitRowPresentation'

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

const props = defineProps<{
  sections: HabitSection[]
  statusCounts: HabitStatusCount[]
  todayActivity?: boolean[]
  loading?: boolean
  error?: string | null
  showStreakPill?: boolean
  historyLoadingByHabit?: Record<string, boolean>
  historyPreparingByHabit?: Record<string, boolean>
  historyErrorByHabit?: Record<string, string | null>
  logDrawerOpen?: boolean
}>()

const emit = defineEmits<{
  add: []
  manage: []
  log: [payload: { habitId: string; dateKey: string }]
  prepareDetail: [habitId: string]
  loadOlderHistory: [habitId: string]
  resetHistory: [habitId: string]
  delete: [habitId: string]
}>()

const selectedSnapshot = ref<HabitCardSummary | null>(null)
const selectedHabitId = ref<string | null>(null)
const detailOpen = ref(false)
type PendingDetailAction =
  | { type: 'edit'; habit: HabitCardSummary['habit'] }
  | { type: 'delete'; habitId: string }
const pendingDetailAction = ref<PendingDetailAction | null>(null)
const editReturnPending = ref(false)
const pageSuppressedForHandoff = ref(false)
const { isOpen: habitFlowOpen, openEdit: openEditHabit } = useAddHabit()
let handoffSequence = 0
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
  ? 'Start with one small win!'
  : 'Nothing scheduled today')
function openDetail(card: HabitCardSummary) {
  selectedSnapshot.value = card
  selectedHabitId.value = card.habit.id
  detailOpen.value = true
  emit('prepareDetail', card.habit.id)
}

async function waitForOverlayPaint() {
  await nextTick()
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
}

function editSelectedHabit(habitId: string) {
  const habit = selected.value?.habit
  if (!habit || habit.id !== habitId || pendingDetailAction.value) return

  const sequence = ++handoffSequence
  pendingDetailAction.value = { type: 'edit', habit }
  editReturnPending.value = true
  pageSuppressedForHandoff.value = true
  openEditHabit(habit, { hasEntries: !!habit.hasEntries })

  // Paint the destination behind the current fullscreen surface, then remove
  // the source. At least one complete surface remains present throughout.
  void waitForOverlayPaint().then(() => {
    if (sequence !== handoffSequence || !habitFlowOpen.value || pendingDetailAction.value?.type !== 'edit') return
    detailOpen.value = false
  })
}

function requestDeleteHabit(habitId: string) {
  if (pendingDetailAction.value) return
  pendingDetailAction.value = { type: 'delete', habitId }
  detailOpen.value = false
}

function handleDetailAfterLeave() {
  const action = pendingDetailAction.value
  if (!action) {
    if (selectedHabitId.value) emit('resetHistory', selectedHabitId.value)
    return
  }
  if (action.type === 'edit') {
    if (habitFlowOpen.value) pageSuppressedForHandoff.value = false
    return
  }
  if (action.type === 'delete') {
    pendingDetailAction.value = null
    emit('resetHistory', action.habitId)
    emit('delete', action.habitId)
  }
}

function handleDetailAfterEnter() {
  if (!editReturnPending.value && !habitFlowOpen.value) pageSuppressedForHandoff.value = false
}

watch(habitFlowOpen, (isOpen, wasOpen) => {
  if (isOpen || !wasOpen || !editReturnPending.value) return

  ++handoffSequence
  pageSuppressedForHandoff.value = true
  editReturnPending.value = false
  pendingDetailAction.value = null
  if (selectedHabitId.value) detailOpen.value = true
})
</script>

<template>
  <div
    class="min-h-full bg-[color:var(--mobile-ledger-page)] text-[color:var(--mobile-ledger-text)]"
    :class="pageSuppressedForHandoff ? 'pointer-events-none opacity-0' : ''"
  >
    <header class="mobile-root-tab-header mobile-root-tab-header--edge relative z-20 text-[color:var(--mobile-ledger-header-text)] shadow-[var(--mobile-ledger-header-shadow)]" style="background: var(--mobile-ledger-header)">
      <div class="mobile-root-tab-header-inner flex items-center gap-2 px-[var(--mobile-page-x)]">
        <h1 class="min-w-0 flex-1 font-display text-xl font-black tracking-tight">Habits</h1>
        <UButton class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header" color="neutral" variant="soft" size="sm" square icon="i-lucide-list-restart" aria-label="Manage habits" @click="emit('manage')" />
        <UButton class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header" color="neutral" variant="soft" size="sm" square icon="i-lucide-plus" aria-label="Add habit" @click="emit('add')" />
      </div>
    </header>

    <main class="min-h-[calc(100dvh-var(--mobile-page-header-height)-14px-var(--mobile-tabbar-height))] px-[10px] pb-[34px] pt-2">
      <template v-if="loading">
        <div v-for="index in 7" :key="index" class="mt-2 flex min-h-[47px] items-center gap-2.5 rounded-xl border border-[var(--mobile-ledger-border)] bg-[var(--mobile-ledger-card)] px-2.5 py-2">
          <USkeleton class="size-7 rounded-md" />
          <USkeleton class="h-3.5 flex-1" />
          <USkeleton class="h-3.5 w-10" />
        </div>
      </template>

      <MobileErrorState
        v-else-if="error && !total"
        title="Habits could not be loaded"
        description="Check your connection and try again."
      />

      <MobileEmptyState
        v-else-if="!total"
        icon="i-lucide-list-checks"
        title="Build your first daily rhythm"
        description="Add one repeatable action and start tracking it today."
      >
        <UButton color="primary" variant="solid" icon="i-lucide-plus" label="Add habit" @click="emit('add')" />
      </MobileEmptyState>

      <template v-else>
        <div
          class="mb-[7px] mt-[3px] rounded-[var(--mobile-surface-radius)] border border-[var(--mobile-ledger-border)] bg-[var(--mobile-ledger-card)] px-3 py-[9px] shadow-[var(--mobile-ledger-shadow)]"
        >
          <div
            v-if="loggedTodayCount"
            class="mobile-habits-summary-progress relative h-7 overflow-hidden rounded-full border border-[var(--mobile-ledger-border)] bg-[var(--mobile-ledger-habit-track)]"
            role="progressbar"
            aria-label="Habits logged today"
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
              <span class="min-w-0 whitespace-nowrap text-[9.5px] font-bold leading-[1.1] text-[var(--mobile-ledger-muted)]">{{ status.title }}</span>
              <strong class="shrink-0 font-display text-sm font-extrabold leading-none text-[var(--mobile-habits-summary-accent)]">{{ status.count }}</strong>
            </div>
          </div>
        </div>

        <section v-for="section in presentedSections" :key="section.key" class="mt-[3px] pb-0 data-[expanded=true]:mt-[9px] data-[expanded=true]:pb-1" :data-expanded="expanded[section.key]">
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
      :preserve-state-on-close="editReturnPending"
      :history-loading="selected ? Boolean(props.historyLoadingByHabit?.[selected.habit.id]) : false"
      :history-preparing="selected ? Boolean(props.historyPreparingByHabit?.[selected.habit.id]) : false"
      :history-error="selected ? props.historyErrorByHabit?.[selected.habit.id] ?? null : null"
      :nested-overlay-open="props.logDrawerOpen"
      @log="emit('log', $event)"
      @load-older="selected && emit('loadOlderHistory', selected.habit.id)"
      @edit="editSelectedHabit"
      @delete="requestDeleteHabit"
      @after:enter="handleDetailAfterEnter"
      @after:leave="handleDetailAfterLeave"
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
