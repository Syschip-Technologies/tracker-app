<script setup lang="ts">
import type { HomeJournalCard } from '~~/lib/domain/home'
import type { JournalStatusSelections, JournalStatusSeries, JournalSwatch } from '~~/lib/domain/journal'
import { resolveHomeJournalAccent } from '~/utils/homeAccent'
import { journalOutlineStyle, journalSelectedStyle } from '~/utils/journalUi'

const props = defineProps<{
  journalColor: HomeJournalCard['color']
  summary: string
  selections: JournalStatusSelections
  series: JournalStatusSeries[]
  tintSeries: JournalStatusSeries[]
  preferredTintSeriesId: string | null
  saving: boolean
}>()

const emit = defineEmits<{
  'update:summary': [value: string]
  selectStatus: [seriesId: string, optionId: string]
  openDetails: []
}>()

const activeSeriesId = ref('')
const saveState = ref<'idle' | 'saving' | 'saved'>('idle')
let savedTimer: ReturnType<typeof setTimeout> | null = null

const activeSeries = computed(() => (
  props.series.find((item) => item.id === activeSeriesId.value) ?? null
))

const selectedOption = (series: JournalStatusSeries) => (
  series.options.find((option) => option.id === props.selections[series.id]) ?? null
)

const statusSummaryStyle = (series: JournalStatusSeries) => {
  const option = selectedOption(series)
  return option ? journalSelectedStyle(option.swatch) : undefined
}

const journalAccent = computed(() => resolveHomeJournalAccent({
  color: props.journalColor,
  statusSeries: props.tintSeries,
  statusSelections: props.selections,
  preferredSeriesId: props.preferredTintSeriesId
}))

const journalCardStyle = computed(() => ({
  '--mobile-today-journal-accent': journalAccent.value?.colorValue ?? 'transparent'
}))

const statusOptionStyle = (swatch: JournalSwatch, selected: boolean) => (
  selected ? journalSelectedStyle(swatch) : journalOutlineStyle(swatch)
)

watch(
  () => props.series.map((item) => item.id).join(':'),
  () => {
    if (!props.series.some((item) => item.id === activeSeriesId.value)) activeSeriesId.value = ''
  },
  { immediate: true }
)

watch(() => props.saving, (saving, wasSaving) => {
  if (savedTimer) clearTimeout(savedTimer)
  if (saving) {
    saveState.value = 'saving'
    return
  }
  if (wasSaving) {
    saveState.value = 'saved'
    savedTimer = setTimeout(() => {
      saveState.value = 'idle'
      savedTimer = null
    }, 3000)
  }
})

onBeforeUnmount(() => {
  if (savedTimer) clearTimeout(savedTimer)
})

const chooseSeries = (seriesId: string) => {
  activeSeriesId.value = activeSeriesId.value === seriesId ? '' : seriesId
  void useNativeHaptics().selection()
}

const chooseOption = (optionId: string) => {
  if (!activeSeries.value) return
  emit('selectStatus', activeSeries.value.id, optionId)
  activeSeriesId.value = ''
  void useNativeHaptics().selection()
}
</script>

<template>
  <MobileLedgerCard
    label="Journal"
    class="mobile-today-journal"
    :class="{ 'home-dashboard-card': Boolean(journalAccent) }"
    :data-swatch="journalAccent?.swatch ?? 'neutral'"
    :style="journalCardStyle"
  >
    <template #action>
      <div class="mobile-today-journal-actions">
        <Transition name="mobile-save-pill">
          <span v-if="saveState !== 'idle'" class="mobile-today-save-state" :data-state="saveState">
            <UIcon :name="saveState === 'saving' ? 'i-lucide-loader-circle' : 'i-lucide-check'" :class="['size-3.5', { 'animate-spin': saveState === 'saving' }]" />
            {{ saveState === 'saving' ? 'Saving...' : 'Saved' }}
          </span>
        </Transition>
        <button
          type="button"
          class="mobile-today-card-action"
          aria-label="Add journal details"
          title="Add journal details"
          @click="emit('openDetails')"
        >
          <UIcon name="i-lucide-arrow-up-right" class="size-5" aria-hidden="true" />
        </button>
      </div>
    </template>

    <textarea
      :value="props.summary"
      class="mobile-today-summary"
      rows="2"
      maxlength="500"
      placeholder="What made today worth remembering?"
      aria-label="Today summary"
      @input="emit('update:summary', ($event.target as HTMLTextAreaElement).value)"
    />

    <ClientOnly>
      <div v-if="props.series.length" class="mobile-today-statuses">
        <div
          class="mobile-today-status-summaries"
          aria-label="Daily statuses"
        >
          <button
            v-for="item in props.series"
            :key="item.id"
            type="button"
            class="mobile-today-status-summary"
            :class="{ 'mobile-today-status-summary-unset': !selectedOption(item) }"
            :aria-expanded="activeSeries?.id === item.id"
            :data-active="activeSeries?.id === item.id"
            :style="statusSummaryStyle(item)"
            @click="chooseSeries(item.id)"
          >
            <span class="mobile-today-status-kind">{{ item.label }}</span>
            <template v-if="selectedOption(item)">
              <span class="mobile-today-set-dot" aria-hidden="true" />
              <span>{{ selectedOption(item)?.label }}</span>
            </template>
            <UIcon v-else name="i-lucide-plus" class="size-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="mobile-today-status-add"
            aria-label="Edit journal status series"
            @click="emit('openDetails')"
          >
            <UIcon name="i-lucide-plus" class="size-3.5" aria-hidden="true" />
          </button>
        </div>
        <Transition name="mobile-status-options">
          <div
            v-if="activeSeries"
            class="mobile-today-status-options"
            role="radiogroup"
            :aria-label="`${activeSeries.label} value`"
          >
            <button
              v-for="option in activeSeries.options.slice(0, 5)"
              :key="option.id"
              type="button"
              class="rounded-sm"
              role="radio"
              :data-swatch="option.swatch"
              :data-selected="props.selections[activeSeries.id] === option.id"
              :aria-checked="props.selections[activeSeries.id] === option.id"
              :style="statusOptionStyle(option.swatch, props.selections[activeSeries.id] === option.id)"
              @click="chooseOption(option.id)"
            >
              {{ option.label }}
            </button>
          </div>
        </Transition>
      </div>
    </ClientOnly>
  </MobileLedgerCard>
</template>
