<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { storyCategoryColorKey } from '~~/lib/domain/story'
import type { StoryCardAccentMode } from '~~/lib/domain/userPreferences'
import type { StoryTimelineDensity, StoryTimelineRow } from '~~/lib/domain/storyMobileTimeline'
import {
  MOBILE_STORY_CARD_ANCHOR_Y_PX,
  MOBILE_STORY_GAP_PADDING_Y_PX,
  MOBILE_STORY_MEMORY_MARKER_SIZE_PX,
  MOBILE_STORY_RIBBON_COLUMN_WIDTH_PX,
  MOBILE_STORY_SPINE_X,
  mobileStoryYearSlotHeight
} from '~~/lib/domain/storyMobileRibbons'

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
}>()

const safeColorKey = (value: string | null | undefined) => {
  const family = String(value || 'neutral').toLowerCase().split('-')[0]?.replace(/[^a-z]/g, '') || 'neutral'
  return `var(--story-phase-${family}-500, var(--story-phase-neutral-500))`
}
const itemColor = (item: StoryEvent | StoryPhase) => safeColorKey(storyCategoryColorKey(props.categories, item.categoryId, item.colorKey))
const rowStyle = (row: StoryTimelineRow) => ({
  gridTemplateColumns: `${MOBILE_STORY_RIBBON_COLUMN_WIDTH_PX}px minmax(0, 1fr)`,
  ...(row.kind === 'gap' ? { paddingBlock: `${MOBILE_STORY_GAP_PADDING_Y_PX}px` } : {})
})
const chronologyLabel = (row: Extract<StoryTimelineRow, { kind: 'chronology-marker' }>) => (
  row.marker === 'birth' ? `Birth · ${row.year}` : `${row.year}s`
)
const memoryMarkerStyle = {
  left: `${MOBILE_STORY_SPINE_X - (MOBILE_STORY_MEMORY_MARKER_SIZE_PX / 2)}px`,
  top: `${MOBILE_STORY_CARD_ANCHOR_Y_PX - (MOBILE_STORY_MEMORY_MARKER_SIZE_PX / 2)}px`,
  width: `${MOBILE_STORY_MEMORY_MARKER_SIZE_PX}px`,
  height: `${MOBILE_STORY_MEMORY_MARKER_SIZE_PX}px`
}
</script>

<template>
  <div class="relative pb-24 pt-4">
    <MobileStoryRibbons :rows="rows" :phases="phases" :categories="categories" :birth-date="birthDate" :today-date="todayDate" />
    <article
      v-for="row in rows"
      :key="row.key"
      :data-story-row-key="row.key"
      :data-story-year="row.kind === 'year' || row.kind === 'chronology-marker' ? row.year : undefined"
      class="grid min-w-0 px-[var(--mobile-page-x)]"
      :class="row.kind === 'year'
        ? 'h-0 min-h-0 overflow-hidden'
        : row.kind === 'chronology-marker'
          ? (row.lanes.length ? 'min-h-[56px]' : 'min-h-9')
          : row.kind === 'gap'
            ? 'min-h-6'
            : 'min-h-[68px] pb-2.5'"
      :style="rowStyle(row)"
    >
      <template v-if="row.kind === 'year'">
        <div aria-hidden="true" />
        <div />
      </template>

      <template v-else-if="row.kind === 'chronology-marker'">
        <div class="col-span-2 flex min-w-0 items-center py-2">
          <span :style="{ width: `${MOBILE_STORY_SPINE_X}px` }" class="shrink-0" />
          <span class="mx-2 h-px w-4 shrink-0 border-t border-dashed border-[color:var(--story-decade-marker-line)]" aria-hidden="true" />
          <span class="min-w-0 font-display text-[11px] font-bold tracking-[0.08em] text-[color:var(--story-decade-marker-text)]">
            <template v-if="row.marker === 'birth'">
              <span class="uppercase">Birth</span> · {{ row.year }}
            </template>
            <template v-else>
              {{ row.year }}<span class="lowercase">s</span>
            </template>
          </span>
        </div>
      </template>

      <template v-else-if="row.kind === 'gap'">
        <div class="flex flex-col items-center justify-center" aria-hidden="true">
          <span
            v-for="year in row.years"
            :key="year"
            :data-story-year="year"
            class="block shrink-0"
            :style="{ height: `${mobileStoryYearSlotHeight(row, year, birthDate, todayDate)}px` }"
          />
        </div>
        <div />
      </template>

      <template v-else>
        <div class="relative min-h-full" aria-hidden="true">
          <span v-if="row.kind === 'memory'" class="absolute rounded-full border-2 border-[color:var(--mobile-ledger-page)] ring-1 ring-current" :style="{ ...memoryMarkerStyle, color: itemColor(row.event), backgroundColor: itemColor(row.event) }" />
        </div>

        <MobileStoryTimelineCard
          v-if="row.kind === 'memory'"
          kind="memory"
          :item="row.event"
          :density="density"
          :accent-mode="cardAccentMode"
          :accent-color="itemColor(row.event)"
          :today-date="todayDate"
          @activate="emit('memory', row.event)"
        />
        <MobileStoryTimelineCard
          v-else
          kind="phase"
          :item="row.phase"
          :density="density"
          :accent-mode="cardAccentMode"
          :accent-color="itemColor(row.phase)"
          :today-date="todayDate"
          @activate="emit('phase', row.phase)"
        />
      </template>
    </article>
  </div>
</template>
