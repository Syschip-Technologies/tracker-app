<script setup lang="ts">
import type { HabitCardSummary } from '~/components/habits/habitCardModels'

const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{
  summary: HabitCardSummary | null
}>()

const emit = defineEmits<{
  log: [habitId: string]
  edit: [habitId: string]
  delete: [habitId: string]
}>()

const activeTab = ref<'progress' | 'chart'>('progress')
const chartMounted = ref(false)
const tabs = [
  { label: 'Progress', value: 'progress', icon: 'i-lucide-gauge' },
  { label: 'Chart', value: 'chart', icon: 'i-lucide-chart-no-axes-column-increasing' }
]

const ringPercent = computed(() => Math.min(100, Math.max(0, (props.summary?.progress.ring.ratio ?? 0) * 100)))
const recentItems = computed(() => (props.summary?.historyItems ?? []).slice().reverse().slice(0, 5))

watch(activeTab, (tab) => {
  if (tab === 'chart') chartMounted.value = true
})

watch(open, (value) => {
  if (!value) {
    activeTab.value = 'progress'
    chartMounted.value = false
  }
})

function logToday() {
  if (props.summary) emit('log', props.summary.habit.id)
}

function editHabit() {
  if (props.summary) emit('edit', props.summary.habit.id)
}

function deleteHabit() {
  if (props.summary) emit('delete', props.summary.habit.id)
}
</script>

<template>
  <MobileFullscreenModal
    v-if="summary"
    v-model:open="open"
    :title="summary.title"
    :description="[summary.trackingLabel, summary.cadenceLabel].filter(Boolean).join(' · ')"
  >
    <template #close>
      <UButton class="size-11 justify-center" color="neutral" variant="ghost" size="sm" square icon="i-lucide-chevron-left" aria-label="Back to habits" @click="open = false" />
    </template>
    <template #done>
      <UDropdownMenu
        :items="[[
          { label: 'Edit habit', icon: 'i-lucide-pencil', onSelect: editHabit },
          { label: 'Delete habit', icon: 'i-lucide-trash-2', color: 'error', onSelect: deleteHabit }
        ]]"
      >
        <UButton class="size-11 justify-center" color="neutral" variant="ghost" size="sm" square icon="i-lucide-ellipsis-vertical" aria-label="Habit actions" />
      </UDropdownMenu>
    </template>

    <div class="mobile-habit-detail-head">
      <p>{{ summary.progress.summaryLabel }}</p>
      <UTabs
        v-model="activeTab"
        :items="tabs"
        value-key="value"
        size="sm"
        :content="false"
        class="w-full"
        :ui="{ list: 'mobile-habit-detail-tabs', trigger: 'min-h-10' }"
      />
    </div>

    <div v-if="activeTab === 'progress'" class="mobile-habit-detail-scroll">
      <section class="mobile-habit-detail-hero">
        <div
          class="mobile-habit-detail-ring"
          :data-tone="summary.progress.ring.tone"
          :style="{ '--habit-ring-progress': `${ringPercent * 3.6}deg` }"
        >
          <div>
            <UIcon v-if="summary.progress.ring.showCheck" name="i-lucide-check" class="size-8" />
            <strong v-else>{{ summary.progress.ring.centerText || Math.round(ringPercent) }}</strong>
            <span>{{ summary.progress.ring.centerHint || `${Math.round(ringPercent)}%` }}</span>
          </div>
        </div>
        <span v-if="summary.streak > 0" class="mobile-habit-detail-streak">
          <UIcon name="i-lucide-flame" class="size-3.5" />{{ summary.streak }} {{ summary.streak === 1 ? 'day' : 'days' }}
        </span>
      </section>

      <section class="mobile-habit-detail-section">
        <h3>This period</h3>
        <MobileHabitRow :summary="summary" @click="logToday" />
      </section>

      <section class="mobile-habit-detail-section">
        <h3>Recent entries</h3>
        <div v-if="recentItems.length" class="mobile-habit-recent-list">
          <div v-for="item in recentItems" :key="item.key" class="mobile-habit-recent-row">
            <span class="mobile-habit-recent-dot" :data-tone="item.tone" aria-hidden="true" />
            <span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
            <strong>{{ item.progress.summaryLabel }}</strong>
          </div>
        </div>
        <MobileEmptyState v-else icon="i-lucide-calendar-days" title="No recent entries" description="Your logged periods will appear here." />
      </section>
    </div>

    <div v-else class="mobile-habit-detail-chart">
      <HabitChartModal v-if="chartMounted" :open="true" :habit="summary.habit" embedded />
    </div>

    <template #footer>
      <div class="grid grid-cols-[minmax(0,1fr)_44px] gap-2">
        <UButton block color="primary" variant="solid" icon="i-lucide-check" label="Log for Today" class="min-h-11" @click="logToday" />
        <UButton color="neutral" variant="outline" square icon="i-lucide-pencil" aria-label="Edit habit" class="min-h-11" @click="editHabit" />
      </div>
    </template>
  </MobileFullscreenModal>
</template>
