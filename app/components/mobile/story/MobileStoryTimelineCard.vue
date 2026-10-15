<script setup lang="ts">
import type { StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { formatStoryDate } from '~~/lib/domain/storyDates'
import type { StoryCardAccentMode } from '~~/lib/domain/userPreferences'
import type { StoryTimelineDensity } from '~~/lib/domain/storyMobileTimeline'
import { formatStoryPhaseDurationLabel, formatStoryPhaseRangeLabel, hasExactStoryPhaseDuration } from '~/utils/storyPhaseDateDisplay'

const props = defineProps<{
  kind: 'memory' | 'phase'
  item: StoryEvent | StoryPhase
  density: StoryTimelineDensity
  accentMode: StoryCardAccentMode
  accentColor: string
  todayDate: string
}>()

const emit = defineEmits<{ activate: [] }>()
const dateLabel = computed(() => 'eventDate' in props.item
  ? formatStoryDate({ date: props.item.eventDate, precision: props.item.eventDatePrecision })
  : formatStoryPhaseRangeLabel(props.item.startDate, props.item.endDate, props.item))
const phaseDurationLabel = computed(() => {
  if (props.kind !== 'phase') return ''
  const phase = props.item as StoryPhase
  if (!hasExactStoryPhaseDuration(phase)) return ''
  return formatStoryPhaseDurationLabel(phase.startDate, phase.endDate ?? props.todayDate)
})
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
    <div class="min-w-0">
      <div
        class="grid min-w-0"
        :class="kind === 'memory'
          ? accentMode === 'dots'
            ? 'grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-[0.833rem]'
            : 'grid-cols-[minmax(0,1fr)_auto] items-center gap-x-[0.833rem]'
          : accentMode === 'dots'
            ? 'grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5'
            : 'grid-cols-[minmax(0,1fr)]'"
      >
        <UIcon
          v-if="accentMode === 'dots' && kind === 'phase'"
          name="i-ph-intersection-duotone"
          class="size-3.5 shrink-0 self-center"
          :style="{ color: accentColor }"
          aria-hidden="true"
        />
        <span
          v-else-if="accentMode === 'dots'"
          class="size-2.5 shrink-0 self-center rounded-full"
          :style="{ backgroundColor: accentColor }"
          aria-hidden="true"
        />
        <h3 class="min-w-0 text-pretty font-display text-[15px] font-extrabold leading-snug text-[color:var(--mobile-ledger-heading)]">
          {{ item.title }}
        </h3>
        <span
          v-if="kind === 'memory'"
          class="shrink-0 text-xs font-semibold leading-tight tabular-nums text-[color:var(--mobile-ledger-muted)]"
        >
          {{ dateLabel }}
        </span>
      </div>
      <div>
        <div
          class="my-1 h-px bg-[color:var(--mobile-ledger-divider)] opacity-60"
          :aria-hidden="kind === 'memory' ? true : undefined"
        />
        <div
          v-if="kind === 'phase'"
          class="flex items-baseline justify-between gap-3 text-xs font-semibold leading-tight text-[color:var(--mobile-ledger-muted)]"
        >
          <span class="min-w-0">{{ dateLabel }}</span>
          <span v-if="phaseDurationLabel" class="shrink-0 tabular-nums">{{ phaseDurationLabel }}</span>
        </div>
      </div>
    </div>

    <MobileStoryMediaMosaic v-if="density === 'expanded' && item.media.length" class="mt-3" :media="item.media" :alt="item.title" />

    <p v-if="density === 'expanded' && item.description" class="mt-2.5 line-clamp-3 text-[13px] leading-relaxed text-[color:var(--mobile-ledger-text)]">
      {{ item.description }}
    </p>
  </button>
</template>
