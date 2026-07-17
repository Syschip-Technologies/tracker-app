<script setup lang="ts">
import type { DayEntry } from '~~/lib/domain/appData'
import type { JournalStatusSeries, JournalSwatch } from '~~/lib/domain/journal'
import { findJournalStatusOption } from '~~/lib/domain/journal'
import type { MobileJournalMonth } from '~/types/mobileJournal'
import { journalSwatchColorValue } from '~/utils/journalUi'
import { orderWeekdayLabels, weekdayIndexUTC } from '~~/lib/domain/weekStart'

const props = defineProps<{
  month: MobileJournalMonth
  entries: Record<string, DayEntry>
  statusSeries: JournalStatusSeries[]
  today: string
  weekStartsOn: 0 | 1
}>()

const emit = defineEmits<{ open: [dateKey: string] }>()
const summaryOpen = ref(props.month.isCurrent)
const weekdays = computed(() => orderWeekdayLabels(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], props.weekStartsOn).map(label => label.slice(0, 1)))
const leadingSlots = computed(() => props.month.days[0] ? weekdayIndexUTC(props.month.days[0], props.weekStartsOn) : 0)
const cells = computed(() => [
  ...Array.from({ length: leadingSlots.value }, () => null),
  ...props.month.days
])

const statusFor = (entry: DayEntry | undefined) => {
  for (const series of props.statusSeries) {
    const optionId = entry?.statusSelections?.[series.id]
    if (!optionId) continue
    const option = findJournalStatusOption(series, optionId)
    if (option) return option
  }
  return null
}

const legacySwatch = (entry: DayEntry | undefined): JournalSwatch | null => {
  if (entry?.color === 'green') return 'green'
  if (entry?.color === 'yellow') return 'amber'
  if (entry?.color === 'red') return 'rose'
  return null
}

const cellStyle = (dateKey: string) => {
  const entry = props.entries[dateKey]
  const swatch = statusFor(entry)?.swatch ?? legacySwatch(entry)
  if (!swatch) return undefined
  const color = journalSwatchColorValue(swatch)
  return {
    backgroundColor: `color-mix(in srgb, ${color} 16%, var(--mobile-ledger-card))`,
    color: `color-mix(in srgb, ${color} 72%, var(--mobile-ledger-heading))`
  }
}
</script>

<template>
  <section class="space-y-2.5">
    <div class="flex items-center justify-between gap-3 px-0.5">
      <h2 class="font-display text-lg font-black tracking-tight text-[color:var(--mobile-ledger-heading)]">{{ props.month.label }}</h2>
      <button
        v-if="!props.month.isCurrent && !props.month.isEmpty"
        type="button"
        class="flex min-h-8 items-center gap-1 rounded-full px-2 text-[10px] font-extrabold uppercase tracking-wide text-[color:var(--mobile-ledger-muted)]"
        :aria-expanded="summaryOpen"
        @click="summaryOpen = !summaryOpen"
      >
        Summary <UIcon :name="summaryOpen ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'" class="size-3.5" />
      </button>
    </div>

    <MobileJournalMonthSummary v-if="props.month.isCurrent || summaryOpen" :overview="props.month.overview" />

    <div class="overflow-hidden rounded-[18px] border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] p-2.5 shadow-[var(--mobile-ledger-shadow)]">
      <div class="grid grid-cols-7 pb-1.5">
        <span v-for="weekday in weekdays" :key="weekday" class="text-center text-[9px] font-extrabold uppercase text-[color:var(--mobile-ledger-faint)]">{{ weekday }}</span>
      </div>
      <div class="grid grid-cols-7 gap-1">
        <template v-for="(dateKey, index) in cells" :key="dateKey || `blank-${index}`">
          <span v-if="!dateKey" class="aspect-square" />
          <button
            v-else
            type="button"
            class="relative flex aspect-square items-center justify-center rounded-[10px] text-xs font-bold text-[color:var(--mobile-ledger-text)] transition-transform active:scale-95 disabled:opacity-35"
            :class="dateKey === props.today ? 'ring-2 ring-primary ring-offset-1 ring-offset-[color:var(--mobile-ledger-card)]' : ''"
            :style="cellStyle(dateKey)"
            :disabled="dateKey > props.today"
            :aria-label="dateKey"
            @click="emit('open', dateKey)"
          >
            {{ Number(dateKey.slice(-2)) }}
            <span v-if="(props.entries[dateKey]?.mediaCount ?? 0) > 0" class="absolute right-1 top-1 size-1.5 rounded-full bg-primary ring-1 ring-[color:var(--mobile-ledger-card)]" />
          </button>
        </template>
      </div>
    </div>
  </section>
</template>
