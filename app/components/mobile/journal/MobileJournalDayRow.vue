<script setup lang="ts">
import type { DayEntry } from '~~/lib/domain/appData'
import type { JournalStatusSeries, JournalTag, JournalSwatch } from '~~/lib/domain/journal'
import { findJournalStatusOption } from '~~/lib/domain/journal'
import { journalSwatchColorValue } from '~/utils/journalUi'

const props = defineProps<{
  dateKey: string
  entry: DayEntry | null
  statusSeries: JournalStatusSeries[]
  tags: JournalTag[]
  today: string
}>()

const emit = defineEmits<{ open: [dateKey: string] }>()

const date = computed(() => new Date(`${props.dateKey}T12:00:00Z`))
const weekday = computed(() => new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' }).format(date.value))
const dayNumber = computed(() => date.value.getUTCDate())
const isToday = computed(() => props.dateKey === props.today)

const selectedStatus = computed(() => {
  for (const series of props.statusSeries) {
    const optionId = props.entry?.statusSelections?.[series.id]
    if (!optionId) continue
    const option = findJournalStatusOption(series, optionId)
    if (option) return option
  }
  return null
})

const legacySwatch = computed<JournalSwatch>(() => {
  if (props.entry?.color === 'green') return 'green'
  if (props.entry?.color === 'yellow') return 'amber'
  if (props.entry?.color === 'red') return 'rose'
  return 'blue'
})
const badgeColor = computed(() => journalSwatchColorValue(selectedStatus.value?.swatch ?? legacySwatch.value))

const plainJournal = computed(() => (props.entry?.journalEntry ?? '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ')
  .trim())
const summary = computed(() => (props.entry?.text ?? '').trim() || plainJournal.value || (isToday.value ? 'Capture today in a few words…' : 'Open this day'))
const visibleTags = computed(() => {
  const lookup = new Map(props.tags.map(tag => [tag.id, tag]))
  return (props.entry?.tagIds ?? []).map(id => lookup.get(id)).filter((tag): tag is JournalTag => Boolean(tag)).slice(0, 2)
})
</script>

<template>
  <div>
    <button
      type="button"
      class="relative flex min-h-[78px] w-full items-center gap-3 overflow-hidden px-3.5 py-3 text-left active:bg-[color:var(--mobile-ledger-field)]"
      :class="isToday ? 'after:pointer-events-none after:absolute after:inset-[3px] after:rounded-[14px] after:border-2 after:border-primary' : ''"
      @click="emit('open', props.dateKey)"
    >
      <div
        class="relative z-10 flex size-10 shrink-0 flex-col items-center justify-center rounded-[9px] border text-white shadow-sm"
        :style="{
          backgroundColor: `color-mix(in srgb, ${badgeColor} 82%, var(--mobile-ledger-heading))`,
          borderColor: `color-mix(in srgb, ${badgeColor} 70%, transparent)`
        }"
      >
        <span class="text-[9px] font-extrabold uppercase leading-none tracking-wide opacity-85">{{ weekday }}</span>
        <span class="mt-0.5 font-display text-[17px] font-black leading-none">{{ dayNumber }}</span>
      </div>

      <div class="relative z-10 min-w-0 flex-1 pr-8">
        <div class="flex items-center gap-2">
          <p class="line-clamp-2 text-[13px] font-semibold leading-[1.35] text-[color:var(--mobile-ledger-heading)]">{{ summary }}</p>
          <span v-if="isToday" class="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-primary">Today</span>
        </div>
        <div v-if="visibleTags.length || (props.entry?.mediaCount ?? 0)" class="mt-1.5 flex items-center gap-1.5">
          <span
            v-for="tag in visibleTags"
            :key="tag.id"
            class="inline-flex max-w-24 items-center gap-1 truncate rounded-full bg-[color:var(--mobile-ledger-field)] px-2 py-0.5 text-[9px] font-bold text-[color:var(--mobile-ledger-muted)]"
          >
            <span class="size-1 rounded-full" :style="{ backgroundColor: journalSwatchColorValue(tag.swatch) }" />
            {{ tag.label }}
          </span>
          <span v-if="(props.entry?.mediaCount ?? 0) > 0" class="inline-flex items-center gap-1 text-[9px] font-bold text-[color:var(--mobile-ledger-muted)]">
            <UIcon name="i-lucide-images" class="size-3" />{{ props.entry?.mediaCount }}
          </span>
        </div>
      </div>

      <div v-if="props.entry?.mediaThumbUrl" class="absolute -right-px inset-y-0 w-[42%] overflow-hidden">
        <img :src="props.entry.mediaThumbPreviewUrl || props.entry.mediaThumbUrl" alt="" class="h-full w-full object-cover opacity-50 [mask-image:linear-gradient(to_right,transparent_0%,black_48%,black_100%)]" />
      </div>
      <UIcon name="i-lucide-chevron-right" class="relative z-10 size-4 shrink-0 text-[color:var(--mobile-ledger-faint)]" />
    </button>
  </div>
</template>
