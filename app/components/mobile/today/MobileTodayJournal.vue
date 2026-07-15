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
  props.series.find((item) => item.id === activeSeriesId.value) ?? props.series[0] ?? null
))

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
    if (!props.series.some((item) => item.id === activeSeriesId.value)) {
      activeSeriesId.value = props.series[0]?.id ?? ''
    }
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
  activeSeriesId.value = seriesId
  void useNativeHaptics().selection()
}

const chooseOption = (optionId: string) => {
  if (!activeSeries.value) return
  emit('selectStatus', activeSeries.value.id, optionId)
  void useNativeHaptics().selection()
}
</script>

<template>
  <MobileLedgerCard
    label="Journal"
    icon="i-lucide-notebook-pen"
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
      rows="4"
      maxlength="500"
      placeholder="What's on your mind today..."
      aria-label="Today summary"
      @input="emit('update:summary', ($event.target as HTMLTextAreaElement).value)"
    />

    <ClientOnly>
      <div v-if="props.series.length" class="mobile-today-statuses" :data-single="props.series.length === 1">
        <div
          v-if="props.series.length > 1"
          class="mobile-today-status-tabs"
          role="tablist"
          aria-label="Daily status category"
        >
          <button
            v-for="item in props.series"
            :key="item.id"
            type="button"
            class="rounded-sm"
            role="tab"
            :aria-selected="activeSeries?.id === item.id"
            :data-active="activeSeries?.id === item.id"
            @click="chooseSeries(item.id)"
          >
            <span v-if="props.selections[item.id]" class="mobile-today-set-dot" aria-hidden="true" />
            {{ item.label }}
          </button>
        </div>
        <div v-else-if="activeSeries" class="mobile-today-status-single-label">
          <span v-if="props.selections[activeSeries.id]" class="mobile-today-set-dot" aria-hidden="true" />
          {{ activeSeries.label }}
        </div>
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
      </div>
    </ClientOnly>
  </MobileLedgerCard>
</template>
