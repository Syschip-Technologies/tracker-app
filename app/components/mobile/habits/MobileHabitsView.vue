<script setup lang="ts">
import type { HabitCardSummary, HabitSectionKey } from '~/components/habits/habitCardModels'
import { getSectionMetricCharacterCount } from './mobileHabitRowPresentation'

type HabitSection = {
  key: HabitSectionKey
  title: string
  cards: HabitCardSummary[]
}

const props = defineProps<{
  sections: HabitSection[]
  loading?: boolean
  error?: string | null
  showStreakPill?: boolean
}>()

const emit = defineEmits<{
  add: []
  manage: []
  log: [habitId: string]
  edit: [habitId: string]
  delete: [habitId: string]
}>()

const selected = ref<HabitCardSummary | null>(null)
const detailOpen = ref(false)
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
const allCards = computed(() => props.sections.flatMap(section => section.cards))
const startedCount = computed(() => allCards.value.filter(card => card.hasCurrentPeriodEntries).length)
const completedCount = computed(() => allCards.value.filter(card => card.statusKey === 'completed').length)
const hasStarted = computed(() => startedCount.value > 0)

function openDetail(card: HabitCardSummary) {
  selected.value = card
  detailOpen.value = true
}

function emitAndClose(type: 'edit' | 'delete', habitId: string) {
  detailOpen.value = false
  emit(type, habitId)
}
</script>

<template>
  <div class="mobile-habits-page">
    <header class="mobile-habits-header">
      <h1>Habits</h1>
      <div class="flex justify-end gap-1.5">
        <UButton class="size-11 justify-center" color="neutral" variant="soft" size="sm" square icon="i-lucide-list-restart" aria-label="Manage habits" @click="emit('manage')" />
        <UButton class="size-11 justify-center" color="neutral" variant="soft" size="sm" square icon="i-lucide-plus" aria-label="Add habit" @click="emit('add')" />
      </div>
    </header>

    <main class="mobile-habits-scroll">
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
        <div class="mobile-habits-intro">
          <div class="mobile-habits-intro-copy">
            <strong>{{ hasStarted ? 'Today is moving' : 'A fresh start' }}</strong>
            <span>{{ hasStarted ? `${startedCount} of ${total} habits started` : 'Nothing logged yet today' }}</span>
          </div>
          <span class="mobile-habits-intro-summary" :data-active="completedCount > 0">
            <span aria-hidden="true" />
            {{ hasStarted ? `${completedCount} done` : '0 started' }}
          </span>
        </div>

        <section v-for="section in presentedSections" :key="section.key" class="mobile-habits-section">
          <button
            type="button"
            class="mobile-habits-section-head"
            :aria-expanded="expanded[section.key]"
            @click="expanded[section.key] = !expanded[section.key]"
          >
            <span>{{ section.title }}</span>
            <span class="mobile-habits-section-count" :data-section="section.key">{{ section.cards.length }}</span>
            <UIcon name="i-lucide-chevron-down" class="size-3.5 transition-transform motion-reduce:transition-none" :class="expanded[section.key] ? '' : '-rotate-90'" />
          </button>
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
      @log="emit('log', $event)"
      @edit="emitAndClose('edit', $event)"
      @delete="emitAndClose('delete', $event)"
    />
  </div>
</template>
