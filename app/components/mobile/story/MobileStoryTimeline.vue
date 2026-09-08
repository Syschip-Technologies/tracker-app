<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { storyCategoryColorKey } from '~~/lib/domain/story'
import type { StoryCardAccentMode } from '~~/lib/domain/userPreferences'
import type { StoryTimelineDensity, StoryTimelineRow } from '~~/lib/domain/storyMobileTimeline'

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
</script>

<template>
  <div class="relative pb-24 pt-4">
    <MobileStoryRibbons :rows="rows" :phases="phases" :categories="categories" :birth-date="birthDate" :today-date="todayDate" />
    <article
      v-for="row in rows"
      :key="row.key"
      :data-story-row-key="row.key"
      :data-story-year="row.kind === 'year' ? row.year : undefined"
      class="grid min-w-0 grid-cols-[52px_minmax(0,1fr)] px-[var(--mobile-page-x)]"
      :class="row.kind === 'year' ? 'h-0 min-h-0 overflow-hidden' : row.kind === 'gap' ? 'min-h-6 py-2' : 'min-h-[68px] pb-2.5'"
    >
      <template v-if="row.kind === 'year'">
        <div aria-hidden="true" />
        <div />
      </template>

      <template v-else-if="row.kind === 'gap'">
        <div class="flex flex-col items-center justify-center" aria-hidden="true">
          <span
            v-for="year in row.years"
            :key="year"
            :data-story-year="year"
            class="grid h-[7px] w-2 place-items-center"
          >
            <span v-if="row.disjointedYears.includes(year)" class="size-1 rounded-full bg-[color:var(--mobile-ledger-muted)] opacity-55" />
          </span>
        </div>
        <div />
      </template>

      <template v-else>
        <div class="relative min-h-full" aria-hidden="true">
          <span v-if="row.kind === 'memory'" class="absolute left-[20px] top-[15px] size-2.5 rounded-full border-2 border-[color:var(--mobile-ledger-page)] ring-1 ring-current" :style="{ color: itemColor(row.event), backgroundColor: itemColor(row.event) }" />
        </div>

        <MobileStoryTimelineCard
          v-if="row.kind === 'memory'"
          kind="memory"
          :item="row.event"
          :density="density"
          :accent-mode="cardAccentMode"
          :accent-color="itemColor(row.event)"
          @activate="emit('memory', row.event)"
        />
        <MobileStoryTimelineCard
          v-else
          kind="phase"
          :item="row.phase"
          :density="density"
          :accent-mode="cardAccentMode"
          :accent-color="itemColor(row.phase)"
          @activate="emit('phase', row.phase)"
        />
      </template>
    </article>
  </div>
</template>
