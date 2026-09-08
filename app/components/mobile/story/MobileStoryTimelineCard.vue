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
const mediaPreview = computed(() => props.item.media.slice(0, 3))
const hiddenMediaCount = computed(() => Math.max(0, props.item.media.length - 3))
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
        <p class="mt-1 text-xs font-semibold leading-tight text-[color:var(--mobile-ledger-muted)]">
          {{ dateLabel }}
        </p>
      </div>
      <span v-if="accentMode === 'dots'" class="mt-1.5 size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: accentColor }" />
      <UIcon name="i-lucide-chevron-right" class="mt-1 size-4 shrink-0 text-[color:var(--mobile-ledger-muted)]" aria-hidden="true" />
    </div>

    <p v-if="density === 'expanded' && item.description" class="mt-2.5 line-clamp-3 text-[13px] leading-relaxed text-[color:var(--mobile-ledger-text)]">
      {{ item.description }}
    </p>

    <div v-if="density === 'expanded' && item.media.length" class="mt-3 grid grid-cols-3 gap-1.5 overflow-hidden rounded-md">
      <div v-for="(media, index) in mediaPreview" :key="media.id" class="relative aspect-[4/3] overflow-hidden bg-[color:var(--mobile-ledger-field)]">
        <img :src="media.thumbUrl" class="size-full object-cover" alt="" loading="lazy">
        <UIcon v-if="media.mediaKind === 'video'" name="i-lucide-play" class="absolute inset-0 m-auto size-5 text-white drop-shadow" />
        <span v-if="index === 2 && hiddenMediaCount" class="absolute inset-0 grid place-items-center bg-black/55 text-xs font-black text-white">+{{ hiddenMediaCount }}</span>
      </div>
    </div>
  </button>
</template>
