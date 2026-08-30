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
}>()

const emit = defineEmits<{
  add: []
  manage: []
  log: [payload: { habitId: string; dateKey: string }]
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
const { isOpen: habitFlowOpen, openEdit: openEditHabit } = useAddHabit()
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
}

function requestDetailAction(type: PendingDetailAction['type'], habitId: string) {
  if (pendingDetailAction.value) return
  if (type === 'edit') {
    const habit = selected.value?.habit
    if (!habit || habit.id !== habitId) return
    pendingDetailAction.value = { type, habit }
    editReturnPending.value = true
  } else {
    pendingDetailAction.value = { type, habitId }
  }
  detailOpen.value = false
}

async function handleDetailAfterLeave() {
  const action = pendingDetailAction.value
  if (!action) return
  if (action.type === 'delete') {
    pendingDetailAction.value = null
    emit('delete', action.habitId)
    return
  }

  // Let the outgoing full-screen modal release its focus trap and viewport
  // lock before mounting the edit flow into the same portal layer.
  await nextTick()
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  openEditHabit(action.habit, { hasEntries: !!action.habit.hasEntries })
}

watch(habitFlowOpen, (isOpen, wasOpen) => {
  if (isOpen || !wasOpen || !editReturnPending.value) return
  editReturnPending.value = false
  pendingDetailAction.value = null
  void nextTick().then(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve()))).then(() => {
    if (selectedHabitId.value) detailOpen.value = true
  })
})
</script>

<template>
  <div class="min-h-full bg-[color:var(--mobile-ledger-page)] text-[color:var(--mobile-ledger-text)]">
    <header class="mobile-root-tab-header mobile-root-tab-header--edge relative z-20 text-[color:var(--mobile-ledger-header-text)] shadow-[0_10px_28px_rgba(15,23,42,0.16)]" style="background: var(--mobile-ledger-header)">
      <div class="mobile-root-tab-header-inner flex items-center gap-2 px-[var(--mobile-page-x)]">
        <h1 class="min-w-0 flex-1 font-display text-xl font-black tracking-tight">Habits</h1>
        <UButton class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header" color="neutral" variant="soft" size="sm" square icon="i-lucide-list-restart" aria-label="Manage habits" @click="emit('manage')" />
        <UButton class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header" color="neutral" variant="soft" size="sm" square icon="i-lucide-plus" aria-label="Add habit" @click="emit('add')" />
      </div>
    </header>

    <main class="min-h-[calc(100dvh-var(--mobile-page-header-height)-14px-var(--mobile-tabbar-height))] px-[10px] pb-[34px] pt-2">
      <template v-if="loading">
        <div v-for="index in 7" :key="index" class="mobile-habits-skeleton">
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
          class="mobile-habits-summary"
        >
          <div
            v-if="loggedTodayCount"
            class="mobile-habits-summary-progress"
            role="progressbar"
            aria-label="Habits logged today"
            :aria-valuemin="0"
            :aria-valuemax="todayActivity.length"
            :aria-valuenow="loggedTodayCount"
            :style="{ '--mobile-habits-progress': `${loggedTodayPercent}%` }"
          >
            <span class="mobile-habits-summary-progress-fill" aria-hidden="true" />
            <strong class="mobile-habits-summary-progress-label">{{ loggedTodayCount }}/{{ todayActivity.length }}</strong>
            <span class="mobile-habits-summary-progress-label mobile-habits-summary-progress-label-filled" aria-hidden="true">{{ loggedTodayCount }}/{{ todayActivity.length }}</span>
          </div>
          <div v-else class="mobile-habits-summary-encouragement">
            <span>{{ zeroProgressMessage }}</span>
          </div>
          <div class="mobile-habits-summary-statuses" :class="{ 'mobile-habits-summary-statuses-only': !todayActivity.length }">
            <div v-for="status in props.statusCounts" :key="status.key" class="mobile-habits-summary-status" :data-section="status.key">
              <span>{{ status.title }}</span>
              <strong>{{ status.count }}</strong>
            </div>
          </div>
        </div>

        <section v-for="section in presentedSections" :key="section.key" class="mobile-habits-section" :data-expanded="expanded[section.key]">
          <div class="mobile-habits-section-head">
            <span class="mobile-habits-section-label">
              <span>{{ section.title }}</span>
              <span class="mobile-habits-section-count" :data-section="section.key">{{ section.cards.length }}</span>
            </span>
            <UButton
              :icon="expanded[section.key] ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
              size="xs"
              color="neutral"
              variant="soft"
              class="mobile-habits-section-toggle mobile-icon-button mobile-icon-button--small mobile-vertical-chevron-button"
              :aria-label="expanded[section.key] ? `Collapse ${section.title}` : `Expand ${section.title}`"
              :aria-expanded="expanded[section.key]"
              @click="expanded[section.key] = !expanded[section.key]"
            />
          </div>
          <Transition name="mobile-habits-collapse">
            <div v-if="expanded[section.key]" class="mobile-habits-list">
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
      @log="emit('log', $event)"
      @edit="requestDetailAction('edit', $event)"
      @delete="requestDetailAction('delete', $event)"
      @after:leave="handleDetailAfterLeave"
    />
  </div>
</template>

<style src="./mobile-habits.css"></style>
