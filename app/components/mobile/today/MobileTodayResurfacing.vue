<script setup lang="ts">
import type { ResurfacingCardPayload, ResurfacingMedia } from '~~/lib/domain/home'

const props = defineProps<{
  card: ResurfacingCardPayload
}>()

const emit = defineEmits<{
  openSource: [card: ResurfacingCardPayload]
  seen: [card: ResurfacingCardPayload]
}>()

const expanded = ref(false)
const viewerOpen = ref(false)
const dismissed = ref(false)
const viewerElement = ref<HTMLElement | null>(null)

const tone = computed(() => {
  if (props.card.sourceKind === 'habit-milestone') return 'habit'
  if (['story-event', 'phase-start', 'phase-end'].includes(props.card.sourceKind)) return 'story'
  return 'journal'
})

const sourceIcon = computed(() => {
  if (props.card.sourceKind === 'habit-milestone') return 'i-lucide-trophy'
  if (props.card.sourceKind === 'phase-start' || props.card.sourceKind === 'phase-end') return 'ri:signpost-line'
  if (props.card.sourceKind === 'story-event') return 'i-lucide-bookmark'
  if (props.card.sourceKind === 'media-day') return 'i-lucide-images'
  return 'i-lucide-history'
})

const caption = computed(() => (
  props.card.longText?.trim() || props.card.snippet?.trim() || props.card.headline.trim()
))

const supportingText = computed(() => props.card.supportingText?.trim() || '')
const kicker = computed(() => [props.card.badge, props.card.dateLabel].filter(Boolean).join(' · '))
const hasLongCaption = computed(() => caption.value.length > 110)
const sourceCta = computed(() => {
  if (props.card.sourceKind === 'habit-milestone') return { label: 'View this Habit', icon: 'i-lucide-check-circle-2' }
  if (['story-event', 'phase-start', 'phase-end'].includes(props.card.sourceKind)) return { label: 'View in My Story', icon: 'ri:signpost-line' }
  return { label: 'Go to this Day', icon: 'i-lucide-calendar-days' }
})

watch(() => props.card.candidateKey, () => {
  dismissed.value = false
  viewerOpen.value = false
  expanded.value = false
})

const mediaSource = (item: ResurfacingMedia) => item.mediaKind === 'video' ? item.thumbUrl : item.originalUrl

const openViewer = () => {
  viewerOpen.value = true
  emit('seen', props.card)
}

const hideMemory = () => {
  viewerOpen.value = false
  dismissed.value = true
}

const shareMemory = async () => {
  if (!import.meta.client || !navigator.share) return
  try {
    await navigator.share({ title: 'From Your Journey', text: caption.value })
  } catch {
    // Closing the native share sheet is not an error state.
  }
}

const handleViewerEscape = (event: KeyboardEvent) => {
  if (event.key === 'Escape' && viewerOpen.value) viewerOpen.value = false
}

watch(viewerOpen, (open) => {
  if (!import.meta.client) return
  document.body.style.overflow = open ? 'hidden' : ''
  if (open) void nextTick(() => viewerElement.value?.focus({ preventScroll: true }))
})

onMounted(() => {
  window.addEventListener('keydown', handleViewerEscape)
})

onBeforeUnmount(() => {
  if (!import.meta.client) return
  document.body.style.overflow = ''
  window.removeEventListener('keydown', handleViewerEscape)
})
</script>

<template>
  <Transition name="mobile-resurfacing-card">
    <MobileLedgerCard
      v-if="!dismissed"
      label="From Your Journey"
      :icon="sourceIcon"
      tone="resurfacing"
      class="mobile-today-resurfacing"
      :data-source-tone="tone"
    >
      <template #action>
        <button type="button" class="mobile-flat-icon-button -my-2 -mr-2" aria-label="Hide this memory" @click="dismissed = true">
          <UIcon name="i-lucide-x" class="size-4.5" />
        </button>
      </template>

      <button type="button" class="mobile-today-resurfacing-content" @click="openViewer">
        <p class="mobile-today-resurfacing-kicker">{{ kicker }}</p>
        <MobileResurfacingMedia :count="Math.max(1, props.card.media.length)" class="mt-2.5">
          <template v-if="props.card.media.length">
            <div v-for="item in props.card.media" :key="item.mediaId" class="mobile-resurfacing-slide">
              <img :src="mediaSource(item)" alt="" loading="eager">
              <UIcon v-if="item.mediaKind === 'video'" name="i-lucide-play" class="mobile-today-media-play" />
            </div>
          </template>
          <div v-else class="mobile-resurfacing-slide mobile-today-resurfacing-fallback">
            <UIcon :name="sourceIcon" class="size-10" />
            <strong v-if="props.card.sourceKind === 'habit-milestone'">{{ props.card.headline }}</strong>
          </div>
        </MobileResurfacingMedia>
        <p v-if="caption" class="mobile-today-resurfacing-caption" :class="{ 'line-clamp-2': !expanded }">{{ caption }}</p>
      </button>
      <button
        v-if="hasLongCaption"
        type="button"
        class="mobile-today-show-more"
        @click="expanded = !expanded"
      >
        {{ expanded ? 'Hide' : 'Show more' }}
      </button>
    </MobileLedgerCard>
  </Transition>

  <Teleport to="body">
    <Transition name="mobile-resurfacing-viewer">
      <section
        v-if="viewerOpen"
        ref="viewerElement"
        class="mobile-today-resurfacing-viewer"
        :data-source-tone="tone"
        aria-label="From Your Journey"
        tabindex="-1"
      >
        <header>
          <div class="mobile-today-viewer-title"><UIcon :name="sourceIcon" class="size-4.5" /> From Your Journey</div>
          <div class="flex items-center">
            <button type="button" class="mobile-today-viewer-icon" aria-label="Share memory" @click="shareMemory"><UIcon name="i-lucide-share-2" class="size-5" /></button>
            <button type="button" class="mobile-today-viewer-icon" aria-label="Close" @click="viewerOpen = false"><UIcon name="i-lucide-x" class="size-5" /></button>
          </div>
        </header>
        <div class="mobile-today-viewer-body">
          <p class="mobile-today-viewer-kicker">{{ kicker }}</p>
          <MobileResurfacingMedia v-if="props.card.media.length" :count="props.card.media.length" class="mobile-today-viewer-media">
            <div v-for="item in props.card.media" :key="item.mediaId" class="mobile-resurfacing-slide">
              <img :src="mediaSource(item)" alt="">
            </div>
          </MobileResurfacingMedia>
          <div v-else class="mobile-today-viewer-feature">
            <UIcon :name="sourceIcon" class="size-10" />
            <strong>{{ props.card.headline }}</strong>
            <span v-if="supportingText">{{ supportingText }}</span>
          </div>
          <h2 v-if="props.card.media.length && props.card.headline" class="mobile-today-viewer-headline">{{ props.card.headline }}</h2>
          <p v-if="caption" class="mobile-today-viewer-caption">{{ caption }}</p>
          <p v-if="supportingText && props.card.media.length" class="mobile-today-viewer-supporting">{{ supportingText }}</p>
          <button type="button" class="mobile-today-viewer-cta" @click="emit('openSource', props.card)">
            <UIcon :name="sourceCta.icon" class="size-4.5" />
            {{ sourceCta.label }} <UIcon name="i-lucide-arrow-right" class="size-4" />
          </button>
          <button type="button" class="mobile-today-viewer-hide" @click="hideMemory">Hide this memory</button>
        </div>
      </section>
    </Transition>
  </Teleport>
</template>
