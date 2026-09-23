<script setup lang="ts">
import { appIcons } from '~/utils/appIcons'
import type { DayEntry } from '~~/lib/domain/appData'
import type { JournalStatusSeries, JournalTag } from '~~/lib/domain/journal'
import { getJournalMetadataItems, resolveJournalStatusTint, resolveJournalTags } from '~~/lib/domain/journal'
import { journalSwatchColorValue } from '~/utils/journalUi'

const props = defineProps<{
  dateKey: string
  entry: DayEntry | null
  statusSeries: JournalStatusSeries[]
  tags: JournalTag[]
  today: string
  compact?: boolean
  compactDivider?: boolean
  label?: string
}>()

const emit = defineEmits<{ open: [dateKey: string] }>()
const { mobileJournalCardStatusColoringMode: journalCardStatusColoringMode, journalCardTintStatusSeriesId } = useUserPreferences()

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

const showStatusDots = computed(() => journalCardStatusColoringMode.value === 'dots')
const useStatusTint = computed(() => journalCardStatusColoringMode.value === 'tint')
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
      color: 'var(--ui-primary)'
    }
  }

  const color = journalSwatchColorValue(badgeSwatch.value)
  return {
    backgroundColor: `color-mix(in srgb, ${color} 14%, var(--mobile-ledger-card))`,
    color: `color-mix(in srgb, ${color} 68%, var(--mobile-ledger-heading))`
  }
})

const plainJournal = computed(() => (props.entry?.journalEntry ?? '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ')
  .trim())
const hasLongJournal = computed(() => plainJournal.value.length > 0)
const summaryText = computed(() => (props.entry?.text ?? '').trim() || plainJournal.value)
const isPlaceholder = computed(() => !summaryText.value)
const previewUrl = computed(() => props.entry?.mediaThumbPreviewUrl || props.entry?.mediaThumbUrl || null)
const previewFailed = ref(false)
watch(previewUrl, () => { previewFailed.value = false })
const hasPreview = computed(() => !!previewUrl.value && !previewFailed.value)
// Wide previews can carry a readable bottom caption; square and unknown ratios stay in the side tile.
const hasWidePreview = computed(() => {
  const width = props.entry?.mediaThumbWidth
  const height = props.entry?.mediaThumbHeight
  return hasPreview.value && typeof width === 'number' && typeof height === 'number'
    && width > 0 && height > 0 && width / height >= 1.35
})
const visibleTags = computed(() => {
  const lookup = new Map(resolveJournalTags(props.tags, props.entry?.tagIds).map(tag => [tag.id, tag]))
  return (props.entry?.tagIds ?? []).map(id => lookup.get(id)).filter((tag): tag is JournalTag => Boolean(tag)).slice(0, 2)
})
</script>

<template>
  <div :class="props.compact ? 'min-w-0 flex-1' : undefined">
    <button
      type="button"
      data-journal-day
      class="relative flex w-full overflow-hidden active:bg-[color:var(--mobile-ledger-field)]"
      :class="[
        props.compact ? 'h-full min-h-14 items-center justify-center p-0 text-center' : 'min-h-[62px] items-stretch text-left',
        isToday
          ? props.compact
            ? 'bg-primary/5 dark:bg-primary/[0.07]'
            : 'bg-primary/5 before:pointer-events-none before:absolute before:bottom-3 before:left-0 before:top-3 before:w-0.5 before:rounded-r-full before:bg-primary/70 dark:bg-primary/[0.07]'
          : ''
      ]"
      :aria-current="isToday ? 'date' : undefined"
      :aria-label="props.label ?? (props.compact ? `Open ${accessibleDate}` : undefined)"
      @click="emit('open', props.dateKey)"
    >
      <span
        v-if="showStatusDots && statusDots.length"
        class="z-20 inline-flex shrink-0 flex-col gap-1"
        :class="props.compact ? 'relative' : 'absolute left-1.5 top-1/2 -translate-y-1/2'"
        :aria-label="statusDots.map(item => item.label).join(', ')"
      >
        <span v-for="item in statusDots" :key="item.id" class="size-1.5 rounded-full" :style="{ backgroundColor: journalSwatchColorValue(item.swatch) }" aria-hidden="true" />
      </span>
      <div
        class="relative z-10 flex shrink-0 self-stretch flex-col items-center justify-center text-center"
        :class="props.compact
          ? ['h-full w-full py-2', props.compactDivider ? 'after:absolute after:bottom-[15%] after:right-0 after:top-[15%] after:w-px after:bg-[color:var(--mobile-ledger-divider)]' : '']
          : 'w-[4.25rem] min-h-[62px] px-2 py-3 after:absolute after:bottom-[15%] after:right-0 after:top-[15%] after:w-px after:bg-[color:var(--mobile-ledger-divider)]'"
        :style="badgeStyle"
      >
        <span class="text-[9px] font-extrabold uppercase leading-none tracking-wide opacity-85">{{ weekday }}</span>
        <span class="mt-0.5 font-display text-[17px] font-black leading-none">{{ dayNumber }}</span>
      </div>

      <template v-if="!props.compact">
        <div
          class="relative flex min-w-0 flex-1 items-center overflow-hidden"
          :class="hasWidePreview ? 'min-h-[118px]' : hasPreview ? 'min-h-[96px]' : 'min-h-[62px]'"
        >
          <img v-if="hasWidePreview" :src="previewUrl || undefined" alt="" loading="lazy" decoding="async" class="absolute inset-0 h-full w-full object-cover" @error="previewFailed = true" />
          <div v-if="hasWidePreview" class="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent" aria-hidden="true" />
          <span
            v-if="hasWidePreview && ((props.entry?.mediaCount ?? 0) > 0 || hasLongJournal)"
            class="absolute right-2 top-2 z-10 inline-flex items-center gap-1 rounded-md bg-black/60 px-2 py-1 text-[10px] font-bold text-white"
          >
            <template v-if="(props.entry?.mediaCount ?? 0) > 0">
              <UIcon :name="appIcons.media" class="size-3" aria-hidden="true" />{{ props.entry?.mediaCount }}<span class="sr-only"> {{ props.entry?.mediaCount === 1 ? 'media item' : 'media items' }}</span>
            </template>
            <span v-if="hasLongJournal" class="inline-flex items-center" :class="(props.entry?.mediaCount ?? 0) > 0 ? 'ml-1 border-l border-white/40 pl-1.5' : ''">
              <UIcon :name="appIcons.journalEntry" class="size-3" aria-hidden="true" /><span class="sr-only">Long-form journal entry</span>
            </span>
          </span>
          <div
            class="relative z-10 min-w-0 flex-1"
            :class="hasWidePreview ? 'self-end px-3.5 pb-2.5 pt-12' : 'px-3.5 py-3'"
          >
            <p
              v-if="!isPlaceholder || !hasPreview"
              class="line-clamp-2 break-words text-[13px] leading-[1.35]"
              :class="hasWidePreview ? 'font-semibold text-white' : isPlaceholder ? 'text-center font-medium text-[color:var(--mobile-ledger-muted)]' : 'font-semibold text-[color:var(--mobile-ledger-heading)]'"
            >
              <span v-if="isPlaceholder" aria-hidden="true">. . .</span>
              <span v-else>{{ summaryText }}</span>
              <span v-if="isPlaceholder" class="sr-only">No entry</span>
            </p>
            <div v-if="visibleTags.length || (!hasWidePreview && ((props.entry?.mediaCount ?? 0) > 0 || hasLongJournal))" class="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
              <span
                v-for="tag in visibleTags"
                :key="tag.id"
                class="inline-flex max-w-24 items-center gap-1 truncate rounded-full px-2 py-0.5 text-[9px] font-bold"
                :class="hasWidePreview ? 'bg-black/45 text-white' : 'bg-[color:var(--mobile-ledger-field)] text-[color:var(--mobile-ledger-muted)]'"
              >
                <span class="size-1 rounded-full" :style="{ backgroundColor: journalSwatchColorValue(tag.swatch) }" />
                {{ tag.label }}
              </span>
              <span v-if="!hasWidePreview && (props.entry?.mediaCount ?? 0) > 0" class="inline-flex items-center gap-1 text-[9px] font-bold text-[color:var(--mobile-ledger-muted)]">
                <UIcon :name="appIcons.media" class="size-3" aria-hidden="true" />{{ props.entry?.mediaCount }}<span class="sr-only"> {{ props.entry?.mediaCount === 1 ? 'media item' : 'media items' }}</span>
              </span>
              <span v-if="!hasWidePreview && hasLongJournal" class="inline-flex items-center text-[color:var(--mobile-ledger-muted)]">
                <UIcon :name="appIcons.journalEntry" class="size-3" aria-hidden="true" /><span class="sr-only">Long-form journal entry</span>
              </span>
            </div>
          </div>
          <div v-if="hasPreview && !hasWidePreview" class="relative z-10 w-[4.5rem] shrink-0 self-stretch overflow-hidden rounded-l-sm bg-[color:var(--mobile-ledger-field)]">
            <img :src="previewUrl || undefined" alt="" loading="lazy" decoding="async" class="h-full w-full object-cover" @error="previewFailed = true" />
          </div>
        </div>
      </template>
    </button>
  </div>
</template>
