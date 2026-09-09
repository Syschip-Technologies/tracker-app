<script setup lang="ts">
import type { StoryEventMediaItem } from '~~/lib/domain/story'
import { storyMediaMosaicLayout } from '~~/lib/domain/storyMediaLayout'

const props = defineProps<{
  media: StoryEventMediaItem[]
  alt: string
}>()

const visibleMedia = computed(() => props.media.slice(0, 3))
const hiddenCount = computed(() => Math.max(0, props.media.length - visibleMedia.value.length))
const layout = computed(() => storyMediaMosaicLayout(visibleMedia.value))
</script>

<template>
  <div v-if="layout" class="mobile-story-media-mosaic" :data-layout="layout">
    <div
      v-for="(entry, index) in visibleMedia"
      :key="entry.id"
      class="mobile-story-media-mosaic__item relative overflow-hidden bg-[color:var(--mobile-ledger-field)]"
    >
      <img :src="entry.thumbUrl" class="size-full object-cover" :alt="`${alt} media ${index + 1}`" loading="lazy">
      <span v-if="entry.mediaKind === 'video'" class="absolute inset-0 grid place-items-center bg-black/10" aria-hidden="true">
        <UIcon name="i-lucide-play" class="size-6 fill-white text-white drop-shadow-lg" />
      </span>
      <span v-if="index === 2 && hiddenCount" class="absolute inset-0 grid place-items-center bg-black/55 text-sm font-black text-white">
        +{{ hiddenCount }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.mobile-story-media-mosaic {
  display: grid;
  gap: 0.375rem;
  overflow: hidden;
  border-radius: 0.625rem;
}

.mobile-story-media-mosaic[data-layout='single-landscape'] {
  aspect-ratio: 16 / 9;
}

.mobile-story-media-mosaic[data-layout='single-square'] {
  aspect-ratio: 4 / 3;
}

.mobile-story-media-mosaic[data-layout='single-portrait'] {
  aspect-ratio: 4 / 5;
  max-height: 17rem;
}

.mobile-story-media-mosaic[data-layout='pair-columns'] {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  aspect-ratio: 3 / 2;
}

.mobile-story-media-mosaic[data-layout='pair-stacked'] {
  grid-template-rows: repeat(2, minmax(0, 1fr));
  aspect-ratio: 4 / 3;
}

.mobile-story-media-mosaic[data-layout='pair-mixed'] {
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  aspect-ratio: 3 / 2;
}

.mobile-story-media-mosaic[data-layout='trio-portrait-lead'] {
  grid-template-columns: minmax(0, 5fr) minmax(0, 4fr);
  grid-template-rows: repeat(2, minmax(0, 1fr));
  aspect-ratio: 4 / 3;
}

.mobile-story-media-mosaic[data-layout='trio-portrait-lead'] .mobile-story-media-mosaic__item:first-child {
  grid-row: 1 / 3;
}

.mobile-story-media-mosaic[data-layout='trio-landscape-lead'] {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: minmax(0, 3fr) minmax(0, 2fr);
  aspect-ratio: 4 / 3;
}

.mobile-story-media-mosaic[data-layout='trio-landscape-lead'] .mobile-story-media-mosaic__item:first-child {
  grid-column: 1 / 3;
}
</style>
