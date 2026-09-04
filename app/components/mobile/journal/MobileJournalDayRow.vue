<script setup lang="ts">
import type { DayEntry } from '~~/lib/domain/appData'
import type { JournalStatusSeries, JournalTag } from '~~/lib/domain/journal'
import { getJournalMetadataItems, resolveJournalStatusTint } from '~~/lib/domain/journal'
import { journalSwatchColorValue } from '~/utils/journalUi'

const props = defineProps<{
  dateKey: string
  entry: DayEntry | null
  statusSeries: JournalStatusSeries[]
  tags: JournalTag[]
  today: string
  compact?: boolean
}>()

const emit = defineEmits<{ open: [dateKey: string] }>()
const { journalCardStatusColoringMode, journalCardTintStatusSeriesId } = useUserPreferences()

const date = computed(() => new Date(`${props.dateKey}T12:00:00Z`))
const weekday = computed(() => new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' }).format(date.value))
const dayNumber = computed(() => date.value.getUTCDate())
const isToday = computed(() => props.dateKey === props.today)
const accessibleDate = computed(() => new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC'
}).format(date.value))

const showStatusDots = computed(() => ['dots', 'both'].includes(journalCardStatusColoringMode.value))
const useStatusTint = computed(() => ['tint', 'both'].includes(journalCardStatusColoringMode.value))
const tintStatus = computed(() => resolveJournalStatusTint({
  color: props.entry?.color,
  statusSeries: props.statusSeries,
  statusSelections: props.entry?.statusSelections,
  preferredSeriesId: journalCardTintStatusSeriesId.value
}))
const statusDots = computed(() => getJournalMetadataItems({
  color: props.entry?.color,
  statusSeries: props.statusSeries,
  tags: [],
  statusSelections: props.entry?.statusSelections,
  tagIds: []
}).filter(item => item.kind === 'status'))
const badgeSwatch = computed(() => useStatusTint.value ? tintStatus.value?.swatch ?? null : null)
const badgeStyle = computed(() => {
  if (!badgeSwatch.value) {
    return {
      backgroundColor: 'transparent',
      borderColor: 'var(--ui-primary)',
      color: 'var(--ui-primary)'
    }
  }

  const color = journalSwatchColorValue(badgeSwatch.value)
  return {
    backgroundColor: `color-mix(in srgb, ${color} 14%, var(--mobile-ledger-card))`,
    borderColor: `color-mix(in srgb, ${color} 48%, var(--mobile-ledger-border))`,
    color: `color-mix(in srgb, ${color} 68%, var(--mobile-ledger-heading))`
  }
})

const plainJournal = computed(() => (props.entry?.journalEntry ?? '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ')
  .trim())
const summaryText = computed(() => (props.entry?.text ?? '').trim() || plainJournal.value)
const isPlaceholder = computed(() => !summaryText.value)
const visibleTags = computed(() => {
  const lookup = new Map(props.tags.map(tag => [tag.id, tag]))
  return (props.entry?.tagIds ?? []).map(id => lookup.get(id)).filter((tag): tag is JournalTag => Boolean(tag)).slice(0, 2)
})
</script>

<template>
  <div :class="props.compact ? 'min-w-0 flex-1' : undefined">
    <button
      type="button"
      data-journal-day
      class="relative flex w-full items-center overflow-hidden active:bg-[color:var(--mobile-ledger-field)]"
      :class="[
        props.compact ? 'min-h-14 justify-center px-1 py-2 text-center' : 'min-h-[78px] gap-3 px-3.5 py-3 text-left',
        isToday
          ? props.compact
            ? 'bg-primary/5 dark:bg-primary/[0.07]'
            : 'bg-primary/5 before:pointer-events-none before:absolute before:bottom-3 before:left-0 before:top-3 before:w-0.5 before:rounded-r-full before:bg-primary/70 dark:bg-primary/[0.07]'
          : ''
      ]"
      :aria-current="isToday ? 'date' : undefined"
      :aria-label="props.compact ? `Open ${accessibleDate}` : undefined"
      @click="emit('open', props.dateKey)"
    >
      <div
        class="relative z-10 flex size-10 shrink-0 flex-col items-center justify-center rounded-md border"
        :class="badgeSwatch ? 'shadow-sm' : ''"
        :style="badgeStyle"
      >
        <span class="text-[9px] font-extrabold uppercase leading-none tracking-wide opacity-85">{{ weekday }}</span>
        <span class="mt-0.5 font-display text-[17px] font-black leading-none">{{ dayNumber }}</span>
      </div>

      <template v-if="!props.compact">
        <div class="relative z-10 min-w-0 flex-1 pr-1">
          <p
            class="line-clamp-2 text-[13px] leading-[1.35]"
            :class="isPlaceholder ? 'text-center font-medium text-[color:var(--mobile-ledger-muted)]' : 'font-semibold text-[color:var(--mobile-ledger-heading)]'"
          >
            <span v-if="isPlaceholder" aria-hidden="true">. . .</span>
            <span v-else>{{ summaryText }}</span>
            <span v-if="isPlaceholder" class="sr-only">No entry</span>
          </p>
          <div v-if="(showStatusDots && statusDots.length) || visibleTags.length || (props.entry?.mediaCount ?? 0)" class="mt-1.5 flex items-center gap-1.5">
            <span
              v-if="showStatusDots && statusDots.length"
              class="inline-flex items-center gap-0.5"
              :aria-label="statusDots.map(item => item.label).join(', ')"
            >
              <span
                v-for="item in statusDots.slice(0, 3)"
                :key="item.id"
                class="size-1.5 rounded-full"
                :style="{ backgroundColor: journalSwatchColorValue(item.swatch) }"
                aria-hidden="true"
              />
            </span>
            <span
              v-for="tag in visibleTags"
              :key="tag.id"
              class="inline-flex max-w-24 items-center gap-1 truncate rounded-full bg-[color:var(--mobile-ledger-field)] px-2 py-0.5 text-[9px] font-bold text-[color:var(--mobile-ledger-muted)]"
            >
              <span class="size-1 rounded-full" :style="{ backgroundColor: journalSwatchColorValue(tag.swatch) }" />
              {{ tag.label }}
            </span>
            <span v-if="(props.entry?.mediaCount ?? 0) > 0" class="inline-flex items-center gap-1 text-[9px] font-bold text-[color:var(--mobile-ledger-muted)]">
              <UIcon name="i-lucide-camera" class="size-3" />{{ props.entry?.mediaCount }}
            </span>
          </div>
        </div>

        <div v-if="props.entry?.mediaThumbUrl" class="absolute -right-px inset-y-0 w-[42%] overflow-hidden">
          <img :src="props.entry.mediaThumbPreviewUrl || props.entry.mediaThumbUrl" alt="" class="h-full w-full object-cover opacity-50 [mask-image:linear-gradient(to_right,transparent_0%,black_48%,black_100%)]" />
        </div>
      </template>
    </button>
  </div>
</template>
