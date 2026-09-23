<script setup lang="ts">
import { appIcons } from '~/utils/appIcons'
import type { JournalStatusSelections, JournalStatusSeries } from '~~/lib/domain/journal'
import type { HomeJournalAccent } from '~/utils/homeAccent'
import { plainDictationTarget } from '~/utils/mobileDictationText'
import { useMobileDictation } from '~/composables/useMobileDictation'

const props = defineProps<{
  summary: string
  dictationTargetKey: string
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
const dictationControl = ref<{ beforeLeave: () => Promise<boolean>; handleBack: () => boolean } | null>(null)
const dictation = useMobileDictation()
const summaryTarget = computed(() => plainDictationTarget({
  owner: props.dictationTargetKey.split(':', 1)[0] ?? '',
  identity: `today_summary:${props.dictationTargetKey}`,
  surface: 'today_summary',
  limit: 500,
  element: () => summaryTextarea.value,
  value: () => props.summary,
  update: value => emit('update:summary', value),
  currentIdentity: () => `today_summary:${props.dictationTargetKey}`
}))
const summaryDictating = computed(() => dictation?.state.owner === summaryTarget.value.identity
  && ['requesting_permission', 'starting', 'listening', 'settling'].includes(dictation.state.phase))
const openDetails = async () => {
  if (await dictationControl.value?.beforeLeave() === false) return
  emit('openDetails')
}
defineExpose({
  beforeLeave: async () => await dictationControl.value?.beforeLeave() ?? true,
  handleBack: () => dictationControl.value?.handleBack() ?? false
})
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

const journalCardStyle = computed(() => ({
  '--mobile-today-journal-accent': props.accent?.colorValue ?? 'transparent',
  '--mobile-today-journal-header-accent': props.accent?.colorValue ?? 'transparent'
}))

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
    :icon="appIcons.journal"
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
          @click="openDetails"
        >
          <UIcon name="i-lucide-arrow-up-right" class="size-5" aria-hidden="true" />
        </button>
      </div>
    </template>

    <section class="border-b border-[color:var(--mobile-ledger-divider)] bg-transparent">
      <textarea
        ref="summary-textarea"
        :value="props.summary"
        :readonly="summaryDictating"
        class="mobile-day-summary-input block w-full resize-none overflow-hidden bg-transparent px-[var(--mobile-page-x)] py-2.5 text-sm font-medium leading-5 text-[color:var(--mobile-ledger-heading)] outline-none"
        rows="1"
        maxlength="500"
        placeholder="How was your day?"
        aria-label="Today summary"
        @input="handleSummaryInput"
        @select="summaryTarget.rememberSelection()"
        @keyup="summaryTarget.rememberSelection()"
      />
      <ClientOnly>
        <div v-if="dictation && summaryTarget.owner" class="px-[var(--mobile-page-x)] pb-1">
          <MobileDictationControl ref="dictationControl" :target="summaryTarget" />
        </div>
      </ClientOnly>
    </section>

    <ClientOnly>
      <div v-if="props.series.length" class="px-3 pb-[11px] pt-[9px]">
        <div
          class="flex flex-wrap items-center gap-1"
          aria-label="Daily statuses"
        >
          <MobileJournalMetadataTrigger
            v-for="item in props.series"
            :key="item.id"
            density="compact"
            :label="item.label"
            :value="selectedOption(item)?.label"
            :swatch="selectedOption(item)?.swatch"
            :aria-expanded="activeSeries?.id === item.id"
            :aria-label="selectedOption(item) ? `${item.label}: ${selectedOption(item)?.label}` : `Choose ${item.label}`"
            :data-active="activeSeries?.id === item.id"
            @click="chooseSeries(item.id)"
          />
        </div>
        <Transition name="mobile-status-options">
          <div
            v-if="activeSeries"
            class="flex min-h-[34px] flex-wrap items-center justify-start gap-1.5 pt-2"
            role="radiogroup"
            :aria-label="`${activeSeries.label} value`"
          >
            <MobileJournalMetadataOption
              v-for="option in activeSeries.options.slice(0, 5)"
              :key="option.id"
              density="compact"
              :label="option.label"
              :swatch="option.swatch"
              :selected="props.selections[activeSeries.id] === option.id"
              role="radio"
              :aria-checked="props.selections[activeSeries.id] === option.id"
              @click="chooseOption(option.id)"
            />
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
