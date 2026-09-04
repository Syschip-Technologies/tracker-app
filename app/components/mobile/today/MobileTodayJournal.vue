<script setup lang="ts">
import type { JournalStatusSelections, JournalStatusSeries, JournalSwatch } from '~~/lib/domain/journal'
import type { HomeJournalAccent } from '~/utils/homeAccent'
import { journalDotStyle, journalOutlineStyle, journalSelectedStyle } from '~/utils/journalUi'

const props = defineProps<{
  summary: string
  selections: JournalStatusSelections
  series: JournalStatusSeries[]
  accent: HomeJournalAccent | null
}>()

const emit = defineEmits<{
  'update:summary': [value: string]
  selectStatus: [seriesId: string, optionId: string | null]
  openDetails: []
}>()

const activeSeriesId = ref('')
const haptics = useNativeHaptics()
const summaryTextarea = useTemplateRef<HTMLTextAreaElement>('summary-textarea')
let summaryResizeObserver: ResizeObserver | null = null
let summaryResizeFrame: number | null = null
let summaryTextareaWidth = 0
const SUMMARY_MAX_VISIBLE_LINES = 5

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

const journalCardStyle = computed(() => ({
  '--mobile-today-journal-accent': props.accent?.colorValue ?? 'transparent',
  '--mobile-today-journal-header-accent': props.accent?.colorValue ?? 'transparent'
}))

const statusOptionStyle = (swatch: JournalSwatch, selected: boolean) => (
  selected ? journalSelectedStyle(swatch) : journalOutlineStyle(swatch)
)

const resizeSummaryTextarea = () => {
  if (!import.meta.client || !summaryTextarea.value) return

  const element = summaryTextarea.value
  const computedStyle = window.getComputedStyle(element)
  const lineHeight = Number.parseFloat(computedStyle.lineHeight)
  if (!Number.isFinite(lineHeight) || lineHeight <= 0) return

  const paddingBlock = Number.parseFloat(computedStyle.paddingTop) + Number.parseFloat(computedStyle.paddingBottom)
  const borderBlock = Number.parseFloat(computedStyle.borderTopWidth) + Number.parseFloat(computedStyle.borderBottomWidth)
  const minHeight = Number.parseFloat(computedStyle.minHeight) || 0
  const maxHeight = Math.ceil((lineHeight * SUMMARY_MAX_VISIBLE_LINES) + paddingBlock + borderBlock + 0.5)
  const previousScrollTop = element.scrollTop

  element.style.height = 'auto'
  const contentHeight = element.scrollHeight + borderBlock
  element.style.height = `${Math.ceil(Math.max(minHeight, Math.min(contentHeight, maxHeight)))}px`
  element.style.overflowY = contentHeight > maxHeight + 0.5 ? 'auto' : 'hidden'
  element.scrollTop = previousScrollTop
}

const scheduleSummaryResize = () => {
  if (!import.meta.client) return
  if (summaryResizeFrame !== null) cancelAnimationFrame(summaryResizeFrame)
  summaryResizeFrame = requestAnimationFrame(() => {
    summaryResizeFrame = null
    resizeSummaryTextarea()
  })
}

const handleSummaryInput = (event: Event) => {
  const element = event.target as HTMLTextAreaElement
  resizeSummaryTextarea()
  emit('update:summary', element.value)
}

watch(
  () => props.series.map((item) => item.id).join(':'),
  () => {
    if (!props.series.some((item) => item.id === activeSeriesId.value)) activeSeriesId.value = ''
  },
  { immediate: true }
)

watch(() => props.summary, () => nextTick(scheduleSummaryResize))

onMounted(() => {
  scheduleSummaryResize()
  void document.fonts?.ready.then(scheduleSummaryResize)

  if (typeof ResizeObserver === 'undefined' || !summaryTextarea.value) return
  summaryTextareaWidth = summaryTextarea.value.getBoundingClientRect().width
  summaryResizeObserver = new ResizeObserver(([entry]) => {
    if (!entry || Math.abs(entry.contentRect.width - summaryTextareaWidth) < 0.5) return
    summaryTextareaWidth = entry.contentRect.width
    scheduleSummaryResize()
  })
  summaryResizeObserver.observe(summaryTextarea.value)
})

onBeforeUnmount(() => {
  summaryResizeObserver?.disconnect()
  summaryResizeObserver = null
  if (summaryResizeFrame !== null) cancelAnimationFrame(summaryResizeFrame)
  summaryResizeFrame = null
})

const chooseSeries = (seriesId: string) => {
  activeSeriesId.value = activeSeriesId.value === seriesId ? '' : seriesId
  void haptics.selection()
}

const chooseOption = (optionId: string) => {
  if (!activeSeries.value) return
  const nextOptionId = props.selections[activeSeries.value.id] === optionId ? null : optionId
  emit('selectStatus', activeSeries.value.id, nextOptionId)
  activeSeriesId.value = ''
  void haptics.selection()
}
</script>

<template>
  <MobileLedgerCard
    label="Journal"
    icon="i-lucide-notebook-pen"
    context="today-journal"
    class="home-dashboard-card"
    :data-swatch="props.accent?.swatch ?? 'neutral'"
    :style="journalCardStyle"
  >
    <template #action>
      <div class="flex min-h-10 items-center justify-end gap-1">
        <button
          type="button"
          class="inline-flex size-10 items-center justify-center rounded-lg text-[color:var(--mobile-today-journal-header-icon,var(--mobile-today-accent))] focus-visible:shadow-[inset_0_0_0_2px_color-mix(in_srgb,var(--ui-primary)_45%,transparent)]"
          aria-label="Add journal details"
          title="Add journal details"
          @click="emit('openDetails')"
        >
          <UIcon name="i-lucide-arrow-up-right" class="size-5" aria-hidden="true" />
        </button>
      </div>
    </template>

    <section class="border-b border-[color:var(--mobile-ledger-divider)] bg-transparent">
      <textarea
        ref="summary-textarea"
        :value="props.summary"
        class="mobile-day-summary-input block w-full resize-none overflow-hidden bg-transparent px-[var(--mobile-page-x)] py-2.5 text-sm font-medium leading-5 text-[color:var(--mobile-ledger-heading)] outline-none"
        rows="1"
        maxlength="500"
        placeholder="How was your day?"
        aria-label="Today summary"
        @input="handleSummaryInput"
      />
    </section>

    <ClientOnly>
      <div v-if="props.series.length" class="px-3 pb-[11px] pt-[9px]">
        <div
          class="flex flex-wrap items-center gap-1"
          aria-label="Daily statuses"
        >
          <button
            v-for="item in props.series"
            :key="item.id"
            type="button"
            class="relative inline-flex min-h-7 items-center justify-center gap-1 rounded-[7px] border-0 bg-[var(--mobile-today-field)] px-[9px] text-[10.5px] font-bold leading-none text-[var(--mobile-ledger-text)] data-[active=true]:shadow-[0_0_0_2px_color-mix(in_srgb,var(--ui-primary)_13%,transparent)]"
            :class="{ 'text-[var(--mobile-ledger-muted)]': !selectedOption(item) }"
            :aria-expanded="activeSeries?.id === item.id"
            :aria-label="selectedOption(item) ? `${item.label}: ${selectedOption(item)?.label}` : `Choose ${item.label}`"
            :data-active="activeSeries?.id === item.id"
            :style="statusSummaryStyle(item)"
            @click="chooseSeries(item.id)"
          >
            <span
              v-if="selectedOption(item)"
              class="size-3 shrink-0 rounded-full border border-black/10 dark:border-white/15"
              :style="journalDotStyle(selectedOption(item)!.swatch)"
              aria-hidden="true"
            />
            <UIcon v-else name="i-lucide-plus" class="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span class="font-semibold text-[color-mix(in_srgb,currentColor_72%,var(--mobile-ledger-muted))]">{{ item.label }}</span>
            <span v-if="selectedOption(item)" class="font-extrabold">· {{ selectedOption(item)?.label }}</span>
          </button>
        </div>
        <Transition name="mobile-status-options">
          <div
            v-if="activeSeries"
            class="flex min-h-[34px] flex-wrap items-center justify-start gap-1.5 pt-2"
            role="radiogroup"
            :aria-label="`${activeSeries.label} value`"
          >
            <button
              v-for="option in activeSeries.options.slice(0, 5)"
              :key="option.id"
              type="button"
              class="inline-flex min-h-6 items-center justify-center whitespace-nowrap rounded-sm border border-[var(--mobile-ledger-border)] px-2.5 text-xs font-semibold leading-none max-[370px]:px-[11px]"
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

<style scoped>
.mobile-status-options-enter-active,
.mobile-status-options-leave-active { transition: opacity 140ms ease, transform 140ms ease; }
.mobile-status-options-enter-from,
.mobile-status-options-leave-to { opacity: 0; transform: translateY(-3px); }
</style>
