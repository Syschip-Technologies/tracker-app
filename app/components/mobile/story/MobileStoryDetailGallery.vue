<script setup lang="ts">
import type { StoryEventMediaItem } from '~~/lib/domain/story'
import { storyMediaAspectRatio, storyMediaMosaicLayout, storyMediaOrientation } from '~~/lib/domain/storyMediaLayout'
import { storyMediaCollectionLabel } from '~~/lib/domain/storyExport'

const props = defineProps<{ media: StoryEventMediaItem[]; title: string }>()
const emit = defineEmits<{ activate: [index: number] }>()

const expanded = ref(false)
const disclosure = ref<HTMLElement | null>(null)
const leadMedia = computed(() => props.media.slice(0, 3))
const extraMedia = computed(() => props.media.slice(3))
const layout = computed(() => storyMediaMosaicLayout(leadMedia.value))
const collectionLabel = computed(() => storyMediaCollectionLabel(props.media))
const singleStyle = computed(() => {
  const item = leadMedia.value[0]
  if (!item) return undefined
  const ratio = String(storyMediaAspectRatio(item))
  return storyMediaOrientation(item) === 'landscape'
    ? { aspectRatio: ratio, width: '100%' }
    : { aspectRatio: ratio, width: 'auto', height: 'min(46dvh, 22rem)', maxWidth: '100%' }
})

watch(() => props.media.map(item => item.id).join('|'), () => { expanded.value = false })

async function collapse() {
  const topBefore = disclosure.value?.getBoundingClientRect().top ?? 0
  expanded.value = false
  await nextTick()
  if (topBefore < 80) disclosure.value?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}
</script>

<template>
  <section class="mobile-story-detail-gallery" :data-layout="layout">
    <div class="mobile-story-detail-gallery__lead" :style="leadMedia.length === 1 ? singleStyle : undefined">
      <button
        v-for="(entry, index) in leadMedia"
        :key="entry.id"
        type="button"
        class="mobile-story-detail-gallery__tile"
        :class="`mobile-story-detail-gallery__tile--${index + 1}`"
        :aria-label="`Open ${title} media ${index + 1}`"
        @click="emit('activate', index)"
      >
        <img :src="entry.thumbUrl" :alt="`${title} media ${index + 1}`" loading="lazy">
        <span v-if="entry.mediaKind === 'video'" class="mobile-story-detail-gallery__play" aria-hidden="true"><UIcon name="i-lucide-play" /></span>
      </button>
    </div>

    <div v-if="extraMedia.length && expanded" class="mobile-story-detail-gallery__extras">
      <button
        v-for="(entry, extraIndex) in extraMedia"
        :key="entry.id"
        type="button"
        class="mobile-story-detail-gallery__extra"
        :style="{ aspectRatio: String(storyMediaAspectRatio(entry)) }"
        :aria-label="`Open ${title} media ${extraIndex + 4}`"
        @click="emit('activate', extraIndex + 3)"
      >
        <img :src="entry.thumbUrl" :alt="`${title} media ${extraIndex + 4}`" loading="lazy">
        <span v-if="entry.mediaKind === 'video'" class="mobile-story-detail-gallery__play" aria-hidden="true"><UIcon name="i-lucide-play" /></span>
      </button>
    </div>

    <button
      v-if="extraMedia.length"
      ref="disclosure"
      type="button"
      class="mobile-story-detail-gallery__disclosure"
      :aria-expanded="expanded"
      @click="expanded ? collapse() : expanded = true"
    >
      <UIcon :name="expanded ? 'i-lucide-chevron-up' : 'i-lucide-images'" aria-hidden="true" />
      <span>{{ expanded ? 'Show fewer' : collectionLabel }}</span>
    </button>
  </section>
</template>

<style scoped>
.mobile-story-detail-gallery { container-type: inline-size; display: grid; gap: 12px; }
.mobile-story-detail-gallery__lead { display: grid; max-height: min(46dvh, 22rem); overflow: hidden; border-radius: var(--mobile-surface-radius); background: var(--mobile-ledger-field); gap: 6px; }
.mobile-story-detail-gallery[data-layout^='single-'] .mobile-story-detail-gallery__lead { margin-inline: auto; }
.mobile-story-detail-gallery[data-layout='pair-columns'] .mobile-story-detail-gallery__lead,
.mobile-story-detail-gallery[data-layout='pair-mixed'] .mobile-story-detail-gallery__lead { grid-template-columns: repeat(2, minmax(0, 1fr)); aspect-ratio: 4 / 3; }
.mobile-story-detail-gallery[data-layout='pair-stacked'] .mobile-story-detail-gallery__lead { grid-template-rows: repeat(2, minmax(0, 1fr)); aspect-ratio: 4 / 3; }
.mobile-story-detail-gallery[data-layout='trio-portrait-lead'] .mobile-story-detail-gallery__lead { grid-template: repeat(2, minmax(0, 1fr)) / minmax(0, 1.18fr) minmax(0, 0.82fr); aspect-ratio: 4 / 3; }
.mobile-story-detail-gallery[data-layout='trio-portrait-lead'] .mobile-story-detail-gallery__tile--1 { grid-row: 1 / 3; }
.mobile-story-detail-gallery[data-layout='trio-landscape-lead'] .mobile-story-detail-gallery__lead { grid-template: minmax(0, 1.18fr) minmax(0, 0.82fr) / repeat(2, minmax(0, 1fr)); aspect-ratio: 4 / 3; }
.mobile-story-detail-gallery[data-layout='trio-landscape-lead'] .mobile-story-detail-gallery__tile--1 { grid-column: 1 / 3; }
.mobile-story-detail-gallery__tile,
.mobile-story-detail-gallery__extra { position: relative; min-width: 0; min-height: 0; overflow: hidden; border: 0; padding: 0; background: var(--mobile-ledger-field); }
.mobile-story-detail-gallery__tile img,
.mobile-story-detail-gallery__extra img { display: block; width: 100%; height: 100%; object-fit: cover; }
.mobile-story-detail-gallery__play { position: absolute; inset: 0; display: grid; place-items: center; background: rgb(0 0 0 / 0.08); }
.mobile-story-detail-gallery__play :deep(svg) { width: 38px; height: 38px; padding: 9px; border-radius: 999px; background: rgb(0 0 0 / 0.58); color: white; fill: currentColor; }
.mobile-story-detail-gallery__extras { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; gap: 8px; }
.mobile-story-detail-gallery__extra { max-height: 15rem; border-radius: calc(var(--mobile-surface-radius) * 0.75); }
.mobile-story-detail-gallery__disclosure { display: inline-flex; min-height: 40px; width: fit-content; max-width: 100%; align-items: center; justify-self: center; gap: 7px; border: 0; border-radius: 999px; padding: 8px 14px; background: var(--mobile-ledger-field); color: var(--mobile-ledger-heading); font-size: 13px; font-weight: 700; }
.mobile-story-detail-gallery__disclosure :deep(svg) { width: 15px; height: 15px; flex: 0 0 auto; }
@container (max-width: 19rem) { .mobile-story-detail-gallery__extras { grid-template-columns: minmax(0, 1fr); } }
</style>
