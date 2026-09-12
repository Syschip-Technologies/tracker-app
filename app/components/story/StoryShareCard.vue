<script setup lang="ts">
import type { StoryEventMediaItem } from '~~/lib/domain/story'
import { storyExportCoverAspectRatio, type StoryExportCoverMode } from '~~/lib/domain/storyExport'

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
}>()

const coverMode = computed(() => props.coverMode ?? 'fill')
const coverSource = computed(() => {
  if (!props.cover) return ''
  return props.cover.mediaKind === 'image' ? props.cover.originalUrl : props.cover.thumbUrl
})
const coverStyle = computed(() => {
  if (!props.cover) return undefined
  return { aspectRatio: String(storyExportCoverAspectRatio(props.cover, coverMode.value)) }
})
const surfaceStyle = computed(() => ({
  '--story-export-accent': props.categoryColor || 'var(--story-phase-neutral-500)',
  background: 'radial-gradient(130% 118% at 50% 18%, color-mix(in srgb, var(--story-export-accent) 18%, var(--story-export-card-bg)) 0%, var(--story-export-card-bg) 72%)'
}))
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
    >
      <img :src="coverSource" :alt="`${title} cover`" data-export-required="true">
      <span v-if="cover.mediaKind === 'video'" aria-hidden="true">
        <UIcon name="i-lucide-play" />
      </span>
    </div>

    <p v-if="excerpt" class="story-share-card__excerpt">{{ excerpt }}</p>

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
  width: 100%;
  margin-top: 18px;
  overflow: hidden;
  border-radius: 10px;
}

.story-share-card__cover--portrait {
  width: min(82%, 352px);
  margin-inline: auto;
}

.story-share-card__cover img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}

.story-share-card__cover--full img {
  object-fit: contain;
}

.story-share-card__cover > span {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgb(0 0 0 / 0.1);
}

.story-share-card__cover > span :deep(svg) {
  width: 34px;
  height: 34px;
  padding: 8px;
  border-radius: 999px;
  background: rgb(0 0 0 / 0.6);
  color: white;
  fill: currentColor;
}

.story-share-card__excerpt {
  margin-top: 18px;
  white-space: pre-wrap;
  font-size: 15px;
  line-height: 1.55;
}

.story-share-card footer {
  margin-top: 20px;
  padding-top: 12px;
  border-top: 1px solid color-mix(in srgb, var(--story-export-accent) 18%, transparent);
}
</style>
