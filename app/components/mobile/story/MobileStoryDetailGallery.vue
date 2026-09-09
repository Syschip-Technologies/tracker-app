<script setup lang="ts">
import type { StoryEventMediaItem } from '~~/lib/domain/story'
import { storyMediaOrientation } from '~~/lib/domain/storyMediaLayout'

const props = defineProps<{
  media: StoryEventMediaItem[]
  title: string
}>()
const emit = defineEmits<{ activate: [index: number] }>()

const track = ref<HTMLElement | null>(null)
const activeIndex = ref(0)

function updateActiveIndex() {
  const element = track.value
  if (!element?.clientWidth) return
  activeIndex.value = Math.min(props.media.length - 1, Math.max(0, Math.round(element.scrollLeft / element.clientWidth)))
}

watch(() => props.media.map(item => item.id).join('|'), () => {
  activeIndex.value = 0
  track.value?.scrollTo({ left: 0 })
})
</script>

<template>
  <section class="relative overflow-hidden rounded-[var(--mobile-surface-radius)] bg-[color:var(--mobile-ledger-field)]">
    <div ref="track" class="mobile-story-detail-gallery flex snap-x snap-mandatory overflow-x-auto" @scroll.passive="updateActiveIndex">
      <button
        v-for="(entry, index) in media"
        :key="entry.id"
        type="button"
        class="mobile-story-detail-gallery__slide relative grid w-full shrink-0 snap-center place-items-center overflow-hidden"
        :data-orientation="storyMediaOrientation(entry)"
        :aria-label="`Open ${title} media ${index + 1}`"
        @click="emit('activate', index)"
      >
        <img :src="entry.thumbUrl" class="size-full object-contain" :alt="`${title} media ${index + 1}`" loading="lazy">
        <span v-if="entry.mediaKind === 'video'" class="absolute inset-0 grid place-items-center bg-black/10" aria-hidden="true">
          <span class="grid size-12 place-items-center rounded-full bg-black/55 text-white">
            <UIcon name="i-lucide-play" class="ml-0.5 size-6 fill-current" />
          </span>
        </span>
      </button>
    </div>
    <span v-if="media.length > 1" class="absolute bottom-2.5 right-2.5 rounded-full bg-black/60 px-2 py-1 text-[11px] font-bold tabular-nums text-white">
      {{ activeIndex + 1 }}/{{ media.length }}
    </span>
  </section>
</template>

<style scoped>
.mobile-story-detail-gallery {
  scrollbar-width: none;
}

.mobile-story-detail-gallery::-webkit-scrollbar {
  display: none;
}

.mobile-story-detail-gallery__slide {
  aspect-ratio: 16 / 10;
  max-height: min(52dvh, 28rem);
}

.mobile-story-detail-gallery__slide[data-orientation='portrait'] {
  aspect-ratio: 4 / 5;
}

.mobile-story-detail-gallery__slide[data-orientation='square'] {
  aspect-ratio: 1;
}
</style>
