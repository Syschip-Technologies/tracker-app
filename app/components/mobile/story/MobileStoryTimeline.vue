<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { storyCategoryColorKey } from '~~/lib/domain/story'
import type { StoryCardAccentMode } from '~~/lib/domain/userPreferences'
import type { StoryTimelineDensity, StoryTimelineRow } from '~~/lib/domain/storyMobileTimeline'
import { formatStoryPhaseRangeLabel } from '~/utils/storyPhaseDateDisplay'

const props = defineProps<{
  rows: StoryTimelineRow[]
  phases: StoryPhase[]
  categories: StoryCategory[]
  density: StoryTimelineDensity
  cardAccentMode: StoryCardAccentMode
  birthDate: string
  todayDate: string
}>()

const emit = defineEmits<{
  memory: [event: StoryEvent]
  phase: [phase: StoryPhase]
  gap: [key: string]
}>()

const dateFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const formatDate = (dateKey: string) => dateFormatter.format(new Date(`${dateKey}T00:00:00.000Z`))
const safeColorKey = (value: string | null | undefined) => {
  const family = String(value || 'neutral').toLowerCase().split('-')[0]?.replace(/[^a-z]/g, '') || 'neutral'
  return `var(--story-phase-${family}-500, var(--story-phase-neutral-500))`
}
const itemColor = (item: StoryEvent | StoryPhase) => safeColorKey(storyCategoryColorKey(props.categories, item.categoryId, item.colorKey))
const mediaPreview = (item: StoryEvent | StoryPhase) => item.media.slice(0, 3)
const hiddenMediaCount = (item: StoryEvent | StoryPhase) => Math.max(0, item.media.length - 3)
const cardSurfaceStyle = (item: StoryEvent | StoryPhase) => ({
  background: props.cardAccentMode === 'tint'
    ? `color-mix(in srgb, ${itemColor(item)} var(--story-category-card-tint), var(--mobile-ledger-card))`
    : 'var(--mobile-ledger-card)'
})
</script>

<template>
  <div class="relative pb-24 pt-3">
    <MobileStoryRibbons :rows="rows" :phases="phases" :categories="categories" :birth-date="birthDate" :today-date="todayDate" />
    <article
      v-for="row in rows"
      :key="row.key"
      :data-story-row-key="row.key"
      :data-story-year="row.kind === 'year' ? row.year : undefined"
      class="grid min-w-0 grid-cols-[52px_minmax(0,1fr)] px-[var(--mobile-page-x)]"
      :class="row.kind === 'year' ? 'min-h-7' : row.kind === 'gap' ? 'min-h-14' : 'min-h-[58px] pb-2'"
    >
      <div class="relative min-h-full" aria-hidden="true">
        <span v-if="row.kind === 'memory'" class="absolute left-[20px] top-[15px] size-2.5 rounded-full border-2 border-[color:var(--mobile-ledger-page)] ring-1 ring-current" :style="{ color: itemColor(row.event), backgroundColor: itemColor(row.event) }" />
        <span v-else-if="row.kind === 'year'" class="absolute left-[22px] top-2.5 size-[7px] rounded-full bg-[color:var(--mobile-ledger-border)]" />
      </div>

      <div v-if="row.kind === 'year'" class="flex min-h-7 items-center">
        <h2 class="text-[10px] font-bold tracking-[0.08em] text-[color:var(--mobile-ledger-muted)] opacity-75">{{ row.year }}</h2>
      </div>

      <button v-else-if="row.kind === 'gap'" type="button" class="my-1 flex min-h-12 w-full items-center justify-center gap-3 rounded-md text-[color:var(--mobile-ledger-muted)] active:bg-[color:var(--mobile-ledger-field)]" :aria-label="`Show years ${row.oldestYear} to ${row.newestYear}`" @click="emit('gap', row.key)">
        <UIcon name="i-lucide-ellipsis-vertical" class="size-5" />
        <span class="text-xs font-semibold tabular-nums">{{ row.oldestYear }}–{{ row.newestYear }}</span>
      </button>

      <button v-else-if="row.kind === 'memory'" type="button" class="min-w-0 rounded-md px-3 py-2.5 text-left shadow-sm active:translate-y-px" :style="cardSurfaceStyle(row.event)" @click="emit('memory', row.event)">
        <div class="flex min-w-0 items-start justify-between gap-3">
          <div class="min-w-0">
            <h3 class="font-display text-sm font-extrabold leading-snug text-[color:var(--mobile-ledger-heading)]">{{ row.event.title }}</h3>
            <p class="mt-0.5 text-[11px] font-semibold text-[color:var(--mobile-ledger-muted)]">{{ formatDate(row.event.eventDate) }}</p>
          </div>
          <span v-if="cardAccentMode === 'dots'" class="mt-1 size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: itemColor(row.event) }" />
        </div>
        <p v-if="density === 'expanded' && row.event.description" class="mt-2 line-clamp-3 text-[13px] leading-relaxed text-[color:var(--mobile-ledger-text)]">{{ row.event.description }}</p>
        <div v-if="density === 'expanded' && row.event.media.length" class="mt-2 grid grid-cols-3 gap-1.5 overflow-hidden rounded-md">
          <div v-for="(media, index) in mediaPreview(row.event)" :key="media.id" class="relative aspect-[4/3] overflow-hidden bg-[color:var(--mobile-ledger-field)]">
            <img :src="media.thumbUrl" class="size-full object-cover" alt="" loading="lazy">
            <UIcon v-if="media.mediaKind === 'video'" name="i-lucide-play" class="absolute inset-0 m-auto size-5 text-white drop-shadow" />
            <span v-if="index === 2 && hiddenMediaCount(row.event)" class="absolute inset-0 grid place-items-center bg-black/55 text-xs font-black text-white">+{{ hiddenMediaCount(row.event) }}</span>
          </div>
        </div>
      </button>

      <button v-else type="button" class="min-w-0 rounded-md px-3 py-2 text-left shadow-sm active:translate-y-px" :style="cardSurfaceStyle(row.phase)" @click="emit('phase', row.phase)">
        <div class="flex min-w-0 items-start justify-between gap-3">
          <div class="min-w-0">
            <h3 class="font-display text-sm font-extrabold leading-snug text-[color:var(--mobile-ledger-heading)]">{{ row.phase.title }}</h3>
            <p class="mt-0.5 text-[11px] font-semibold text-[color:var(--mobile-ledger-muted)]">
              {{ row.kind === 'phase-start' ? 'Started' : 'Ended' }} · {{ formatStoryPhaseRangeLabel(row.phase.startDate, row.phase.endDate) }}
            </p>
          </div>
          <span v-if="cardAccentMode === 'dots'" class="mt-1 size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: itemColor(row.phase) }" />
        </div>
        <p v-if="density === 'expanded' && row.phase.description" class="mt-2 line-clamp-3 text-[13px] leading-relaxed text-[color:var(--mobile-ledger-text)]">{{ row.phase.description }}</p>
        <div v-if="density === 'expanded' && row.phase.media.length" class="mt-2 grid grid-cols-3 gap-1.5 overflow-hidden rounded-md">
          <div v-for="(media, index) in mediaPreview(row.phase)" :key="media.id" class="relative aspect-[4/3] overflow-hidden bg-[color:var(--mobile-ledger-field)]">
            <img :src="media.thumbUrl" class="size-full object-cover" alt="" loading="lazy">
            <UIcon v-if="media.mediaKind === 'video'" name="i-lucide-play" class="absolute inset-0 m-auto size-5 text-white drop-shadow" />
            <span v-if="index === 2 && hiddenMediaCount(row.phase)" class="absolute inset-0 grid place-items-center bg-black/55 text-xs font-black text-white">+{{ hiddenMediaCount(row.phase) }}</span>
          </div>
        </div>
      </button>
    </article>
  </div>
</template>
