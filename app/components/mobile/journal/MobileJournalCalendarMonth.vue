<script setup lang="ts">
import type { DayEntry } from '~~/lib/domain/appData'
import type { JournalStatusSeries } from '~~/lib/domain/journal'
import { getJournalMetadataItems, resolveJournalStatusTint } from '~~/lib/domain/journal'
import type { MobileJournalMonth } from '~/types/mobileJournal'
import { journalSwatchColorValue } from '~/utils/journalUi'
import { orderWeekdayLabels, weekdayIndexUTC } from '~~/lib/domain/weekStart'

const props = defineProps<{
  month: MobileJournalMonth
  entries: Record<string, DayEntry>
  statusSeries: JournalStatusSeries[]
  today: string
  weekStartsOn: 0 | 1
  currentMonthSummaryOpen: boolean
}>()

const emit = defineEmits<{
  open: [dateKey: string]
  'update:currentMonthSummaryOpen': [value: boolean]
}>()
const { journalCardStatusColoringMode, journalCardTintStatusSeriesId } = useUserPreferences()
const showStatusDots = computed(() => ['dots', 'both'].includes(journalCardStatusColoringMode.value))
const useStatusTint = computed(() => ['tint', 'both'].includes(journalCardStatusColoringMode.value))
const historicalSummaryOpen = ref(false)
const summaryOpen = computed({
  get: () => props.month.isCurrent ? props.currentMonthSummaryOpen : historicalSummaryOpen.value,
  set: (value: boolean) => {
    if (props.month.isCurrent) {
      emit('update:currentMonthSummaryOpen', value)
      return
    }
    historicalSummaryOpen.value = value
  }
})
const weekdays = computed(() => orderWeekdayLabels(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], props.weekStartsOn).map(label => label.slice(0, 1)))
const leadingSlots = computed(() => props.month.days[0] ? weekdayIndexUTC(props.month.days[0], props.weekStartsOn) : 0)
const cells = computed(() => [
  ...Array.from({ length: leadingSlots.value }, () => null),
  ...props.month.days
])
const dayLabelFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC'
})

const statusFor = (entry: DayEntry | undefined) => resolveJournalStatusTint({
  color: entry?.color,
  statusSeries: props.statusSeries,
  statusSelections: entry?.statusSelections,
  preferredSeriesId: journalCardTintStatusSeriesId.value
})

const statusDotsFor = (entry: DayEntry | undefined) => getJournalMetadataItems({
  color: entry?.color,
  statusSeries: props.statusSeries,
  tags: [],
  statusSelections: entry?.statusSelections,
  tagIds: []
}).filter(item => item.kind === 'status')

const cellStyle = (dateKey: string) => {
  const entry = props.entries[dateKey]
  const swatch = useStatusTint.value ? statusFor(entry)?.swatch : null
  if (!swatch) return undefined
  const color = journalSwatchColorValue(swatch)
  return {
    backgroundColor: `color-mix(in srgb, ${color} 14%, var(--mobile-ledger-card))`,
    borderColor: dateKey === props.today
      ? 'var(--ui-primary)'
      : `color-mix(in srgb, ${color} 48%, var(--mobile-ledger-border))`,
    color: `color-mix(in srgb, ${color} 68%, var(--mobile-ledger-heading))`
  }
}

const hasLongJournal = (entry: DayEntry | undefined) => Boolean(entry?.journalEntry?.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').trim())

const hasDayIndicators = (entry: DayEntry | undefined) => (
  (entry?.mediaCount ?? 0) > 0 || hasLongJournal(entry)
)

const dayAriaLabel = (dateKey: string) => {
  const entry = props.entries[dateKey]
  const statuses = statusDotsFor(entry)
  const mediaCount = entry?.mediaCount ?? 0
  const parts = [
    dayLabelFormatter.format(new Date(`${dateKey}T12:00:00Z`))
  ]

  parts.push(...statuses.map(status => status.label))

  if (hasLongJournal(entry)) parts.push('Long-form journal entry')
  else if (entry?.text.trim()) parts.push('Journal entry')

  if (mediaCount === 1) {
    parts.push(entry?.mediaThumbKind === 'video' ? '1 video' : '1 photo')
  } else if (mediaCount > 1) {
    parts.push(`${mediaCount} media items`)
  }

  return parts.join(', ')
}
</script>

<template>
  <section class="space-y-2.5">
    <div class="flex items-center justify-center gap-2 px-0.5">
      <h2 class="font-display text-lg font-black tracking-tight text-[color:var(--mobile-ledger-heading)]">{{ props.month.label }}</h2>
      <UButton
        v-if="props.month.isCurrent || !props.month.isEmpty"
        :icon="summaryOpen ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
        size="xs"
        color="neutral"
        variant="soft"
        class="mobile-icon-button mobile-icon-button--small mobile-vertical-chevron-button mobile-journal-month-toggle"
        :ui="{ base: 'items-center justify-center', leadingIcon: 'shrink-0' }"
        :aria-label="summaryOpen ? `Collapse ${props.month.label} summary` : `Expand ${props.month.label} summary`"
        :aria-expanded="summaryOpen"
        @click="summaryOpen = !summaryOpen"
      />
    </div>

    <MobileJournalMonthSummary v-if="summaryOpen" :overview="props.month.overview" />

    <div class="overflow-hidden rounded-md border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] p-2.5 shadow-[var(--mobile-ledger-shadow)]">
      <div class="grid grid-cols-7 pb-1.5">
        <span v-for="weekday in weekdays" :key="weekday" class="text-center text-[9px] font-extrabold uppercase text-[color:var(--mobile-ledger-faint)]">{{ weekday }}</span>
      </div>
      <div class="grid grid-cols-7 gap-1">
        <template v-for="(dateKey, index) in cells" :key="dateKey || `blank-${index}`">
          <span v-if="!dateKey" class="aspect-square" />
          <button
            v-else
            type="button"
            class="relative flex aspect-square items-center justify-center rounded-md text-xs font-bold text-[color:var(--mobile-ledger-text)] transition-[box-shadow,transform] hover:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary active:scale-95 disabled:opacity-45"
            :class="dateKey === props.today ? 'border-2 border-primary' : 'border border-[color:var(--mobile-ledger-border)]'"
            :style="cellStyle(dateKey)"
            :disabled="dateKey > props.today"
            :aria-label="dayAriaLabel(dateKey)"
            @click="emit('open', dateKey)"
          >
            <span
              v-if="showStatusDots && statusDotsFor(props.entries[dateKey]).length"
              class="pointer-events-none absolute right-1 top-1 flex items-center gap-px"
              aria-hidden="true"
            >
              <span
                v-for="item in statusDotsFor(props.entries[dateKey]).slice(0, 3)"
                :key="item.id"
                class="size-1 rounded-full"
                :style="{ backgroundColor: journalSwatchColorValue(item.swatch) }"
              />
            </span>
            <span
              class="flex flex-col items-center justify-center"
              :class="hasDayIndicators(props.entries[dateKey]) ? 'gap-0.5' : ''"
            >
              <span class="leading-none">{{ Number(dateKey.slice(-2)) }}</span>
              <span
                v-if="hasDayIndicators(props.entries[dateKey])"
                class="pointer-events-none flex h-2.5 items-center justify-center gap-0.5 text-[color:var(--mobile-ledger-muted)]"
                aria-hidden="true"
              >
                <UIcon
                  v-if="(props.entries[dateKey]?.mediaCount ?? 0) > 0"
                  name="i-lucide-camera"
                  class="size-2.5 shrink-0"
                />
                <UIcon
                  v-if="hasLongJournal(props.entries[dateKey])"
                  name="i-lucide-notebook-pen"
                  class="size-2.5 shrink-0"
                />
              </span>
            </span>
          </button>
        </template>
      </div>
    </div>
  </section>
</template>

<style scoped>
.mobile-icon-button.mobile-journal-month-toggle {
  width: 20px;
  height: 20px;
  min-width: 20px;
  min-height: 20px;
}

.mobile-journal-month-toggle :deep(:is(svg, .iconify)) {
  width: 11px;
  height: 11px;
}
</style>
