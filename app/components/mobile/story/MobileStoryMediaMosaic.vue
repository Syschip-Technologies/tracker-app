<script setup lang="ts">
import type { StoryEventMediaItem } from '~~/lib/domain/story'
import { buildStoryMediaMasonryColumns, storyMediaAspectRatio } from '~~/lib/domain/storyMediaLayout'

const props = withDefaults(defineProps<{
  media: StoryEventMediaItem[]
  alt: string
  maxItems?: number
  interactive?: boolean
}>(), {
  maxItems: 4,
  interactive: false
})
const emit = defineEmits<{ activate: [index: number] }>()

const visibleMedia = computed(() => props.media.slice(0, Math.max(1, props.maxItems)))
const hiddenCount = computed(() => Math.max(0, props.media.length - visibleMedia.value.length))
const columns = computed(() => buildStoryMediaMasonryColumns(
  visibleMedia.value,
  visibleMedia.value.length === 1 ? 1 : 2
))
const originalIndex = (entry: StoryEventMediaItem) => props.media.findIndex(item => item.id === entry.id)
</script>

<template>
  <div v-if="visibleMedia.length" class="mobile-story-media-mosaic">
    <div
      v-for="(column, columnIndex) in columns"
      :key="columnIndex"
      class="mobile-story-media-mosaic__column"
    >
      <component
        :is="interactive ? 'button' : 'div'"
        v-for="entry in column"
        :key="entry.id"
        :type="interactive ? 'button' : undefined"
        class="mobile-story-media-mosaic__item"
        :style="{ aspectRatio: String(storyMediaAspectRatio(entry)) }"
        :aria-label="interactive ? `Open ${alt} media ${originalIndex(entry) + 1}` : undefined"
        @click="interactive && emit('activate', originalIndex(entry))"
      >
        <img :src="entry.thumbUrl" class="size-full object-cover" :alt="`${alt} media ${originalIndex(entry) + 1}`" loading="lazy">
        <span v-if="entry.mediaKind === 'video'" class="absolute inset-0 grid place-items-center bg-black/10" aria-hidden="true">
          <UIcon name="i-lucide-play" class="size-6 fill-white text-white drop-shadow-lg" />
        </span>
        <span v-if="entry.id === visibleMedia.at(-1)?.id && hiddenCount" class="absolute inset-0 grid place-items-center bg-black/55 text-sm font-black text-white">
          +{{ hiddenCount }}
        </span>
      </component>
    </div>
  </div>
</template>

<style scoped>
.mobile-story-media-mosaic {
  display: flex;
  align-items: flex-start;
  gap: 0;
  overflow: hidden;
  border-radius: 0.625rem;
}
.mobile-story-media-mosaic__column { display: flex; min-width: 0; flex: 1 1 0%; flex-direction: column; gap: 0; }
.mobile-story-media-mosaic__item { position: relative; display: block; width: 100%; min-width: 0; overflow: hidden; border: 0; padding: 0; background: var(--mobile-ledger-field); text-align: left; }
</style>
