<script setup lang="ts">
import type { StoryEventMediaItem } from '~~/lib/domain/story'
import { storyMediaCollectionLabel } from '~~/lib/domain/storyExport'

const props = defineProps<{ media: StoryEventMediaItem[]; title: string }>()
const emit = defineEmits<{ activate: [index: number] }>()

const expanded = ref(false)
const disclosure = ref<HTMLElement | null>(null)
const collapsedLimit = 6
const visibleLimit = computed(() => expanded.value ? props.media.length : collapsedLimit)
const hasMore = computed(() => props.media.length > collapsedLimit)
const collectionLabel = computed(() => storyMediaCollectionLabel(props.media))

watch(() => props.media.map(item => item.id).join('|'), () => { expanded.value = false })

async function collapse() {
  const topBefore = disclosure.value?.getBoundingClientRect().top ?? 0
  expanded.value = false
  await nextTick()
  if (topBefore < 80) disclosure.value?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}
</script>

<template>
  <section class="mobile-story-detail-gallery">
    <MobileStoryMediaMosaic :media="media" :alt="title" :max-items="visibleLimit" interactive @activate="emit('activate', $event)" />

    <button
      v-if="hasMore"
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
.mobile-story-detail-gallery { container-type: inline-size; display: grid; gap: 10px; }
.mobile-story-detail-gallery__disclosure { display: inline-flex; min-height: 40px; width: fit-content; max-width: 100%; align-items: center; justify-self: center; gap: 7px; border-radius: 999px; padding: 8px 14px; background: var(--mobile-ledger-field); color: var(--mobile-ledger-heading); font-size: 13px; font-weight: 700; }
.mobile-story-detail-gallery__disclosure :deep(svg) { width: 15px; height: 15px; flex: 0 0 auto; }
</style>
