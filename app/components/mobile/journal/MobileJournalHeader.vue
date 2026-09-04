<script setup lang="ts">
import type { JournalMobileView, JournalSortOrder } from '~~/lib/domain/userPreferences'

const props = defineProps<{
  label: string
  view: JournalMobileView
  sortOrder: JournalSortOrder
  canMoveForward: boolean
}>()

const emit = defineEmits<{
  previous: []
  next: []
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
    <div class="mobile-root-tab-header-inner flex items-center gap-2 px-[var(--mobile-page-x)]">
      <div class="flex min-w-0 flex-1 items-center gap-1">
        <UButton
          icon="i-lucide-chevron-left"
          size="xs"
          color="neutral"
          variant="ghost"
          class="mobile-icon-button mobile-icon-button--compact mobile-icon-button--header directional-chevron-button mobile-date-chevron-button mobile-journal-period-chevron-button shrink-0"
          aria-label="Previous period"
          @click="emit('previous')"
        />
        <div ref="periodLabelSlot" class="min-w-0 shrink overflow-visible">
          <h1
            ref="periodLabelElement"
            class="mobile-header-title max-w-none whitespace-nowrap text-center font-display text-xl font-black tracking-tight"
          >
            {{ props.label }}
          </h1>
        </div>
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
