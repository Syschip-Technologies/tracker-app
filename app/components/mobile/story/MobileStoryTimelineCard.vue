<script setup lang="ts">
import type { StoryEvent, StoryPhase } from '~~/lib/domain/story'
import type { StoryCardAccentMode } from '~~/lib/domain/userPreferences'
import type { StoryTimelineDensity } from '~~/lib/domain/storyMobileTimeline'
import { formatStoryPhaseRangeLabel } from '~/utils/storyPhaseDateDisplay'

const props = defineProps<{
  kind: 'memory' | 'phase'
  item: StoryEvent | StoryPhase
  density: StoryTimelineDensity
  accentMode: StoryCardAccentMode
  accentColor: string
}>()

const emit = defineEmits<{ activate: [] }>()
const dateFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const dateLabel = computed(() => 'eventDate' in props.item
  ? dateFormatter.format(new Date(`${props.item.eventDate}T00:00:00.000Z`))
  : formatStoryPhaseRangeLabel(props.item.startDate, props.item.endDate))
const surfaceStyle = computed(() => ({
  background: props.accentMode === 'tint'
    ? `color-mix(in srgb, ${props.accentColor} var(--story-category-card-tint), var(--mobile-ledger-card))`
    : 'var(--mobile-ledger-card)'
}))
</script>

<template>
  <button
    type="button"
    class="mobile-group relative z-[1] w-full min-w-0 px-3.5 py-3 text-left active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    :style="surfaceStyle"
    @click="emit('activate')"
  >
    <div class="flex min-w-0 items-start gap-2.5">
      <div class="min-w-0 flex-1">
        <h3 class="text-pretty font-display text-[15px] font-extrabold leading-snug text-[color:var(--mobile-ledger-heading)]">
          {{ item.title }}
        </h3>
        <div class="mt-1 flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
          <p class="text-xs font-semibold leading-tight text-[color:var(--mobile-ledger-muted)]">{{ dateLabel }}</p>
          <MobileStoryTypeMeta :kind="kind" />
        </div>
      </div>
      <span v-if="accentMode === 'dots'" class="mt-1.5 size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: accentColor }" />
      <UIcon name="i-lucide-chevron-right" class="mt-1 size-4 shrink-0 text-[color:var(--mobile-ledger-muted)]" aria-hidden="true" />
    </div>

    <MobileStoryMediaMosaic v-if="density === 'expanded' && item.media.length" class="mt-3" :media="item.media" :alt="item.title" />

    <p v-if="density === 'expanded' && item.description" class="mt-2.5 line-clamp-3 text-[13px] leading-relaxed text-[color:var(--mobile-ledger-text)]">
      {{ item.description }}
    </p>
  </button>
</template>
