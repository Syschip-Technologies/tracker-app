<script setup lang="ts">
import { appIcons } from '~/utils/appIcons'
import type { DayEntry } from '~~/lib/domain/appData'
import type { JournalStatusSeries, JournalTag } from '~~/lib/domain/journal'
import type { JournalMobileView, JournalSortOrder } from '~~/lib/domain/userPreferences'
import { startOfWeekKeyUTC, weekdayIndexUTC } from '~~/lib/domain/weekStart'
import type { MobileJournalDay, MobileJournalEntryPresentation, MobileJournalMonth } from '~/types/mobileJournal'
import type { JournalSearchResult } from '~/composables/useJournalSearch'

const props = defineProps<{
  ready: boolean
  periodLoading: boolean
  view: JournalMobileView
  sortOrder: JournalSortOrder
  entryOpen: boolean
  entryPresentation: MobileJournalEntryPresentation
  periodLabel: string
  canMoveForward: boolean
  currentMonth: MobileJournalMonth | null
  calendarMonths: MobileJournalMonth[]
  listDays: MobileJournalDay[]
  entries: Record<string, DayEntry>
  exampleEntry?: DayEntry | null
  statusSeries: JournalStatusSeries[]
  tags: JournalTag[]
  today: string
  weekStartsOn: 0 | 1
  searchOpen: boolean
}>()

const emit = defineEmits<{
  previous: []
  next: []
  goToDay: [dateKey: string]
  open: [dateKey: string]
  openSearchResult: [result: JournalSearchResult]
  search: []
  closeSearch: []
  'update:view': [value: JournalMobileView]
  'update:sortOrder': [value: JournalSortOrder]
  dismissEntry: []
  openExample: []
  createEntry: []
  dismissExample: []
}>()

const goToDayInitialDate = computed(() => {
  if (props.view === 'list' && props.currentMonth) return `${props.currentMonth.key}-01`
  const visibleYear = Number.parseInt(props.periodLabel, 10)
  if (!Number.isFinite(visibleYear)) return props.today
  return visibleYear === Number.parseInt(props.today.slice(0, 4), 10)
    ? props.today
    : `${visibleYear}-01-01`
})

const exampleDateLabel = computed(() => props.exampleEntry
  ? new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(`${props.exampleEntry.date}T12:00:00Z`))
  : '')

const {
  ready: monthDisclosureReady,
  isOpen: isMonthSummaryOpen,
  setOpen: setMonthSummaryOpen
} = useMobileJournalMonthDisclosure()

const handlePageClick = (event: MouseEvent) => {
  if (!props.entryOpen || props.entryPresentation !== 'drawer') return
  if (event.target instanceof Element && event.target.closest('[data-journal-day]')) return
  event.preventDefault()
  event.stopPropagation()
  emit('dismissEntry')
}

type WeekGroup = {
  key: string
  days: MobileJournalDay[]
  slots: Array<MobileJournalDay | null>
}

const weekGroups = computed<WeekGroup[]>(() => {
  const groups: MobileJournalDay[][] = []
  let activeWeek = ''
  for (const day of props.listDays) {
    const week = startOfWeekKeyUTC(day.dateKey, props.weekStartsOn)
    if (week !== activeWeek) {
      activeWeek = week
      groups.push([])
    }
    groups.at(-1)?.push(day)
  }

  return groups.map((days) => {
    const slots: Array<MobileJournalDay | null> = [null, null, null, null, null, null, null]
    for (const day of days) {
      const colIndex = weekdayIndexUTC(day.dateKey, props.weekStartsOn)
      if (colIndex >= 0 && colIndex < 7) {
        slots[colIndex] = day
      }
    }
    return {
      key: days[0]?.dateKey || activeWeek,
      days,
      slots
    }
  })
})

const hasExpandedDayContent = (entry: DayEntry | null) => {
  if (!entry) return false
  const journalText = (entry.journalEntry ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return (entry.text ?? '').trim().length > 0
    || journalText.length > 0
    || (entry.mediaCount ?? 0) > 0
}

const isCompactWeek = (days: MobileJournalDay[]) => (
  days.length > 0 && days.every(day => !hasExpandedDayContent(day.entry))
)

const hasCompactWeekDivider = (slots: Array<MobileJournalDay | null>, index: number) => {
  const populatedIndexes = slots.reduce<number[]>((result, day, slotIndex) => {
    if (day) result.push(slotIndex)
    return result
  }, [])
  const firstIndex = populatedIndexes[0]
  const lastIndex = populatedIndexes.at(-1)
  return typeof firstIndex === 'number'
    && typeof lastIndex === 'number'
    && index >= firstIndex
    && index < lastIndex
}
</script>

<template>
  <div class="min-h-full bg-[color:var(--mobile-ledger-page)] pb-5" @click.capture="handlePageClick">
    <MobileJournalHeader
      :label="props.periodLabel"
      :view="props.view"
      :sort-order="props.sortOrder"
      :can-move-forward="props.canMoveForward"
      :picker-initial-date="goToDayInitialDate"
      :today="props.today"
      :week-starts-on="props.weekStartsOn"
      @previous="emit('previous')"
      @next="emit('next')"
      @go-to-day="emit('goToDay', $event)"
      @search="emit('search')"
      @update:view="emit('update:view', $event)"
      @update:sort-order="emit('update:sortOrder', $event)"
    />

    <div v-if="!props.ready" class="space-y-3 px-[var(--mobile-page-x)] py-4">
      <USkeleton class="h-44 rounded-md" />
      <USkeleton v-for="index in 4" :key="index" class="h-20 rounded-md" />
    </div>

    <main v-else class="px-[var(--mobile-page-x)] py-4" :aria-busy="props.periodLoading || !monthDisclosureReady">
      <div v-if="props.exampleEntry && props.view === 'list'" class="mb-4 overflow-hidden rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)]">
        <MobileJournalDayRow
          :date-key="props.exampleEntry.date"
          :entry="props.exampleEntry"
          :status-series="props.statusSeries"
          :tags="props.tags"
          :today="props.today"
          label="Explore the example journal entry"
          @open="emit('openExample')"
        />
        <MobileExampleGuide label="Example entry" action-label="Write today's" dismissible @create="emit('createEntry')" @dismiss="emit('dismissExample')" />
      </div>
      <div v-if="props.periodLoading || (props.view === 'calendar' && !monthDisclosureReady)" class="space-y-4" role="status" aria-live="polite">
        <span class="sr-only">Loading {{ props.periodLabel }}</span>
        <template v-if="props.view === 'calendar'">
          <div v-for="index in 2" :key="index" class="space-y-3 rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] p-3 shadow-[var(--mobile-ledger-shadow)]">
            <USkeleton class="mx-auto h-5 w-24" />
            <USkeleton class="h-40 w-full rounded-md" />
          </div>
        </template>
        <template v-else>
          <USkeleton class="h-24 w-full rounded-md" />
          <USkeleton v-for="index in 4" :key="index" class="h-20 w-full rounded-md" />
        </template>
      </div>

      <template v-else-if="props.view === 'list'">
        <MobileJournalMonthSummary v-if="props.currentMonth" :overview="props.currentMonth.overview" />
        <div v-if="props.listDays.length" class="mt-4 space-y-2.5">
          <div v-for="week in weekGroups" :key="week.key" class="overflow-hidden rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]">
            <div v-if="isCompactWeek(week.days)" class="grid grid-cols-7 items-stretch">
              <template v-for="(day, slotIndex) in week.slots" :key="day?.dateKey || `slot-${slotIndex}`">
                <MobileJournalDayRow
                  v-if="day"
                  compact
                  :date-key="day.dateKey"
                  :entry="day.entry"
                  :status-series="props.statusSeries"
                  :tags="props.tags"
                  :today="props.today"
                  :compact-divider="hasCompactWeekDivider(week.slots, slotIndex)"
                  @open="emit('open', $event)"
                />
                <div v-else class="min-h-14" aria-hidden="true" />
              </template>
            </div>
            <template v-else>
              <MobileJournalDayRow
                v-for="(day, index) in week.days"
                :key="day.dateKey"
                :date-key="day.dateKey"
                :entry="day.entry"
                :status-series="props.statusSeries"
                :tags="props.tags"
                :today="props.today"
                :class="index < week.days.length - 1 ? 'border-b border-[color:var(--mobile-ledger-divider)]' : ''"
                @open="emit('open', $event)"
              />
            </template>
          </div>
        </div>
        <MobileEmptyState v-else class="mt-4" icon="i-lucide-book-heart" title="This month is yours" description="Open Today to capture the first moment." />
      </template>

      <div v-else class="space-y-6">
        <div v-for="month in props.calendarMonths" :key="month.key" class="space-y-3">
          <MobileJournalCalendarMonth
            :month="month"
            :entries="props.entries"
            :status-series="props.statusSeries"
            :today="props.today"
            :week-starts-on="props.weekStartsOn"
            :summary-open="isMonthSummaryOpen(month.key, month.isCurrent)"
            @open="emit('open', $event)"
            @update:summary-open="setMonthSummaryOpen(month.key, month.isCurrent, $event)"
          />
          <div v-if="month.isCurrent && props.exampleEntry" class="overflow-hidden rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]">
            <button
              type="button"
              data-journal-day
              class="flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left active:bg-[color:var(--mobile-ledger-field)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              :aria-label="`Explore example journal entry for ${exampleDateLabel}`"
              @click="emit('openExample')"
            >
              <span class="flex size-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-md border border-[color:var(--mobile-ledger-border)] font-display text-xs font-bold text-[color:var(--mobile-ledger-heading)]" aria-hidden="true">
                <span class="leading-none">{{ Number(props.exampleEntry.date.slice(-2)) }}</span>
                <span class="flex items-center gap-0.5 text-[color:var(--mobile-ledger-muted)]">
                  <UIcon :name="appIcons.media" class="size-2.5" />
                  <UIcon :name="appIcons.journalEntry" class="size-2.5" />
                </span>
              </span>
              <span class="min-w-0 flex-1">
                <span class="block font-semibold text-[color:var(--mobile-ledger-heading)]">Explore an example day</span>
                <span class="block text-xs text-[color:var(--mobile-ledger-muted)]">{{ exampleDateLabel }} · Photos and journal</span>
              </span>
              <UIcon name="i-lucide-chevron-right" class="size-4 shrink-0 text-[color:var(--mobile-ledger-muted)]" aria-hidden="true" />
            </button>
            <MobileExampleGuide label="Example entry" action-label="Write today's" dismissible @create="emit('createEntry')" @dismiss="emit('dismissExample')" />
          </div>
        </div>
        <MobileEmptyState v-if="!props.calendarMonths.length" icon="i-lucide-calendar-heart" title="A fresh year" description="No journal entries were captured this year." />
      </div>
    </main>

    <MobileJournalSearch v-if="props.searchOpen" @close="emit('closeSearch')" @select="emit('openSearchResult', $event)" />

  </div>
</template>
