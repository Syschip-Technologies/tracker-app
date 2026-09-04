<script setup lang="ts">
import type { JournalMobileView, JournalSortOrder } from '~~/lib/domain/userPreferences'

const props = defineProps<{
  label: string
  view: JournalMobileView
  sortOrder: JournalSortOrder
  canMoveForward: boolean
  pickerInitialDate: string
  today: string
  weekStartsOn: 0 | 1
}>()

const emit = defineEmits<{
  previous: []
  next: []
  goToDay: [dateKey: string]
  search: []
  'update:view': [value: JournalMobileView]
  'update:sortOrder': [value: JournalSortOrder]
}>()

const alternateView = computed(() => props.view === 'list'
  ? { value: 'calendar' as const, label: 'calendar', icon: 'i-lucide-calendar-days' }
  : { value: 'list' as const, label: 'list', icon: 'i-lucide-list' })

const periodLabelSlot = ref<HTMLElement | null>(null)
const periodLabelElement = ref<HTMLElement | null>(null)
let periodLabelResizeObserver: ResizeObserver | null = null
let periodLabelFrame = 0

const fitPeriodLabel = () => {
  if (!import.meta.client || !periodLabelSlot.value || !periodLabelElement.value) return

  const slotWidth = periodLabelSlot.value.clientWidth
  if (slotWidth <= 0) return

  const label = periodLabelElement.value
  const maxFontSize = 20
  const minFontSize = 14

  label.style.fontSize = `${maxFontSize}px`
  const naturalWidth = label.scrollWidth
  const fittedFontSize = naturalWidth > slotWidth
    ? Math.max(minFontSize, Math.floor((maxFontSize * slotWidth / naturalWidth) * 4) / 4)
    : maxFontSize

  label.style.fontSize = `${fittedFontSize}px`
}

const schedulePeriodLabelFit = () => {
  if (!import.meta.client) return
  cancelAnimationFrame(periodLabelFrame)
  periodLabelFrame = requestAnimationFrame(fitPeriodLabel)
}

watch(() => props.label, () => nextTick(schedulePeriodLabelFit))

onMounted(() => {
  schedulePeriodLabelFit()
  if (typeof ResizeObserver !== 'undefined' && periodLabelSlot.value) {
    periodLabelResizeObserver = new ResizeObserver(schedulePeriodLabelFit)
    periodLabelResizeObserver.observe(periodLabelSlot.value)
  }
  void document.fonts?.ready.then(schedulePeriodLabelFit)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(periodLabelFrame)
  periodLabelResizeObserver?.disconnect()
})

</script>

<template>
  <header class="mobile-journal-page-header mobile-root-tab-header mobile-root-tab-header--edge bg-[var(--mobile-ledger-header)] text-[color:var(--mobile-ledger-header-text)] shadow-[var(--mobile-ledger-header-shadow)]">
    <div class="mobile-root-tab-header-inner flex items-center gap-2 px-[var(--mobile-page-x)] -mx-1">
      <div class="flex min-w-0 flex-1 items-center gap-0.5">
        <UButton
          icon="i-lucide-chevron-left"
          size="xs"
          color="neutral"
          variant="ghost"
          class="mobile-icon-button mobile-icon-button--compact mobile-icon-button--header directional-chevron-button mobile-date-chevron-button mobile-journal-period-chevron-button shrink-0"
          aria-label="Previous period"
          @click="emit('previous')"
        />
        <DatePopoverPicker
          model-value=""
          fit-content
          popover-align="center"
          show-today-shortcut
          :calendar-initial-date="props.pickerInitialDate"
          :max="props.today"
          :today-date="props.today"
          :week-starts-on="props.weekStartsOn"
          trigger-class="min-w-0 shrink"
          :aria-label="`Go to day, currently showing ${props.label}`"
          @update:model-value="emit('goToDay', $event)"
        >
          <template #trigger="{ open }">
            <button
              type="button"
              class="flex min-w-0 items-center justify-center gap-0.5 rounded-full px-0.5 text-[color:var(--mobile-ledger-header-text)] outline-none transition-colors active:text-[color:var(--mobile-ledger-header-muted)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
              :aria-label="`Go to day, currently showing ${props.label}`"
              :aria-expanded="open"
              aria-haspopup="dialog"
            >
              <span ref="periodLabelSlot" class="min-w-0 shrink overflow-visible">
                <span
                  ref="periodLabelElement"
                  class="mobile-header-title block max-w-none whitespace-nowrap text-center font-display text-xl font-black tracking-tight"
                >
                  {{ props.label }}
                </span>
              </span>
              <UIcon
                name="i-lucide-chevrons-up-down"
                class="size-4 shrink-0 text-[color:var(--mobile-ledger-header-muted)]"
                aria-hidden="true"
              />
            </button>
          </template>
        </DatePopoverPicker>
        <UButton
          icon="i-lucide-chevron-right"
          size="xs"
          color="neutral"
          variant="ghost"
          class="mobile-icon-button mobile-icon-button--compact mobile-icon-button--header directional-chevron-button mobile-date-chevron-button mobile-journal-period-chevron-button shrink-0"
          aria-label="Next period"
          :disabled="!props.canMoveForward"
          @click="emit('next')"
        />
      </div>

      <UButton
        icon="i-lucide-search"
        size="sm"
        color="neutral"
        variant="soft"
        class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header"
        aria-label="Search journal"
        @click="emit('search')"
      />
      <UButton
        :icon="props.sortOrder === 'desc' ? 'i-lucide-arrow-down-wide-narrow' : 'i-lucide-arrow-up-narrow-wide'"
        size="sm"
        color="neutral"
        variant="soft"
        class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header"
        :aria-label="props.sortOrder === 'desc' ? 'Show oldest first' : 'Show newest first'"
        @click="emit('update:sortOrder', props.sortOrder === 'desc' ? 'asc' : 'desc')"
      />
      <UButton
        :icon="alternateView.icon"
        size="sm"
        color="neutral"
        variant="soft"
        class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header"
        :aria-label="`Switch to ${alternateView.label} view`"
        @click="emit('update:view', alternateView.value)"
      />
    </div>
  </header>
</template>
