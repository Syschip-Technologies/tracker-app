<script setup lang="ts">
import type { StoryEventMediaItem } from '~~/lib/domain/story'
import { storyExportCoverAspectRatio, type StoryExportCoverMode, type StoryExportNoteSize } from '~~/lib/domain/storyExport'

const props = defineProps<{
  kind: 'memory' | 'phase'
  title: string
  dateLabel: string
  durationLabel?: string
  categoryLabel?: string | null
  categoryColor?: string
  excerpt?: string
  cover?: StoryEventMediaItem | null
  coverMode?: StoryExportCoverMode
  noteSize?: StoryExportNoteSize
  preview?: boolean
}>()

const mediaUrl = useMediaUrl()
const coverMode = computed(() => props.coverMode ?? 'fill')
const coverImage = ref<HTMLImageElement | null>(null)
const coverLoading = ref(false)
const coverFailed = ref(false)
const coverPath = computed(() => {
  if (!props.cover) return ''
  return props.preview || props.cover.mediaKind === 'video'
    ? props.cover.thumbUrl
    : props.cover.originalUrl
})
// Native builds need the signed URL; it is empty (still loading) until the media token is ready.
const coverSource = computed(() => mediaUrl(coverPath.value) ?? '')
const coverStyle = computed(() => {
  if (!props.cover) return undefined
  return { aspectRatio: String(storyExportCoverAspectRatio(props.cover, coverMode.value)) }
})
const surfaceStyle = computed(() => ({
  '--story-export-accent': props.categoryColor || 'var(--story-phase-neutral-500)',
  background: 'radial-gradient(130% 118% at 50% 18%, color-mix(in srgb, var(--story-export-accent) 18%, var(--story-export-card-bg)) 0%, var(--story-export-card-bg) 72%)'
}))

function settleCoverImage() {
  const image = coverImage.value
  if (!coverSource.value || !image?.complete) return
  coverLoading.value = false
  coverFailed.value = image.naturalWidth < 1 || image.naturalHeight < 1
}

watch([coverPath, coverSource], () => {
  coverLoading.value = Boolean(coverPath.value)
  coverFailed.value = false
  nextTick(settleCoverImage)
}, { immediate: true })

onMounted(settleCoverImage)
</script>

<template>
  <article class="story-share-card" :style="surfaceStyle">
    <header class="story-share-card__identity">
      <span>{{ kind === 'phase' ? 'Phase' : 'Memory' }}</span>
      <span v-if="categoryLabel" class="story-share-card__category">
        <i :style="{ backgroundColor: categoryColor }" />
        {{ categoryLabel }}
      </span>
    </header>

    <h2>{{ title }}</h2>
    <div class="story-share-card__date">
      <span>{{ dateLabel }}</span>
      <template v-if="durationLabel">
        <span class="story-share-card__dot" aria-hidden="true">·</span>
        <span>{{ durationLabel }}</span>
      </template>
    </div>

    <div
      v-if="cover && coverMode !== 'hidden'"
      class="story-share-card__cover"
      :class="[
        `story-share-card__cover--${coverMode}`,
        { 'story-share-card__cover--portrait': storyExportCoverAspectRatio(cover, coverMode) < 0.9 }
      ]"
      :style="coverStyle"
      :aria-busy="coverLoading"
    >
      <img
        v-if="coverSource && coverMode === 'full' && !coverFailed"
        :key="`backdrop-${coverSource}`"
        :src="coverSource"
        class="story-share-card__cover-backdrop"
        alt=""
        aria-hidden="true"
      >
      <img
        v-if="coverSource"
        :key="coverSource"
        ref="coverImage"
        :src="coverSource"
        class="story-share-card__cover-image"
        :class="{ 'opacity-0': coverLoading || coverFailed }"
        :alt="`${title} cover`"
        :data-export-required="preview ? undefined : 'true'"
        @load="settleCoverImage"
        @error="settleCoverImage"
      >
      <span v-if="coverLoading" class="story-share-card__cover-state" role="status" aria-label="Loading cover image">
        <UIcon name="i-lucide-loader-circle" class="animate-spin motion-reduce:animate-none" />
      </span>
      <span v-else-if="coverFailed" class="story-share-card__cover-state story-share-card__cover-state--error" role="status">
        Cover image unavailable
      </span>
      <span v-else-if="cover.mediaKind === 'video'" class="story-share-card__cover-play" aria-hidden="true">
        <UIcon name="i-lucide-play" />
      </span>
    </div>

    <p v-if="excerpt" class="story-share-card__excerpt" :class="`story-share-card__excerpt--${noteSize ?? 'small'}`">{{ excerpt }}</p>

    <footer>
      <AppExportBrand />
    </footer>
  </article>
</template>

<style scoped>
.story-share-card {
  --story-export-card-bg: var(--ui-bg-elevated);
  --story-export-heading: var(--ui-text-highlighted);
  --story-export-text: var(--ui-text);
  --story-export-muted: var(--ui-text-muted);
  width: 100%;
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--story-export-accent) 24%, var(--ui-border));
  border-radius: 16px;
  padding: 24px;
  color: var(--story-export-text);
  box-shadow: 0 18px 40px -30px rgb(15 23 42 / 0.45);
}

.story-share-card__identity,
.story-share-card__date {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 14px;
  color: var(--story-export-muted);
  font-size: 12px;
  font-weight: 700;
}

.story-share-card__identity {
  text-transform: uppercase;
  letter-spacing: 0.11em;
}

.story-share-card__category {
  display: inline-flex;
  min-width: 0;
  align-items: center;
  gap: 6px;
  text-transform: none;
  letter-spacing: normal;
}

.story-share-card__category i {
  width: 8px;
  height: 8px;
  flex: 0 0 auto;
  border-radius: 999px;
}

.story-share-card h2 {
  margin-top: 12px;
  color: var(--story-export-heading);
  font-family: var(--font-display);
  font-size: 28px;
  font-weight: 800;
  line-height: 1.12;
  text-align: center;
  text-wrap: balance;
}

.story-share-card__date {
  margin-top: 8px;
  justify-content: center;
  font-size: 14px;
  letter-spacing: normal;
}

.story-share-card__dot {
  opacity: 0.5;
  font-weight: 700;
}

.story-share-card__cover {
  position: relative;
  isolation: isolate;
  width: 100%;
  margin-top: 18px;
  overflow: hidden;
  border-radius: 10px;
  background: color-mix(in srgb, var(--story-export-accent) 9%, var(--story-export-card-bg));
}

.story-share-card__cover--portrait {
  width: min(82%, 352px);
  margin-inline: auto;
}

.story-share-card__cover-image,
.story-share-card__cover-backdrop {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

.story-share-card__cover-image {
  z-index: 1;
  object-fit: cover;
  transition: opacity 160ms ease-out;
}

.story-share-card__cover--full .story-share-card__cover-image {
  object-fit: contain;
}

.story-share-card__cover-backdrop {
  position: absolute;
  inset: -8%;
  width: 116%;
  height: 116%;
  object-fit: cover;
  opacity: 0.3;
  filter: blur(18px) saturate(0.9);
}

.story-share-card__cover > span {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: grid;
  place-items: center;
}

.story-share-card__cover-play {
  background: rgb(0 0 0 / 0.1);
}

.story-share-card__cover-play :deep(svg) {
  width: 34px;
  height: 34px;
  padding: 8px;
  border-radius: 999px;
  background: rgb(0 0 0 / 0.6);
  color: white;
  fill: currentColor;
}

.story-share-card__cover-state {
  gap: 8px;
  background: color-mix(in srgb, var(--story-export-card-bg) 78%, transparent);
  color: var(--story-export-muted);
  font-size: 13px;
  font-weight: 700;
}

.story-share-card__cover-state :deep(svg) {
  width: 22px;
  height: 22px;
}

.story-share-card__cover-state--error {
  padding: 16px;
  text-align: center;
}

.story-share-card__excerpt {
  margin-top: 18px;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  font-size: 16px;
  line-height: 1.55;
}

.story-share-card__excerpt--medium {
  font-size: 18px;
  line-height: 1.5;
}

.story-share-card__excerpt--large {
  font-size: 20px;
  line-height: 1.45;
}

.story-share-card footer {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid color-mix(in srgb, var(--story-export-accent) 18%, transparent);
}
</style>
