<script setup lang="ts">
import { useToast } from '@nuxt/ui/composables/useToast'
import { Share } from '@capacitor/share'
import type { ResurfacingCardPayload, ResurfacingMedia } from '~~/lib/domain/home'
import { resolveHomeResurfacingAccent } from '~/utils/homeAccent'
import { formatStoryResurfacingRangeLabel } from '~/utils/storyPhaseDateDisplay'

const props = defineProps<{
  card: ResurfacingCardPayload
}>()

const emit = defineEmits<{
  seen: [card: ResurfacingCardPayload]
}>()

const cardShell = ref<HTMLElement | null>(null)
const cardMediaIndex = ref(0)
const expanded = ref(false)
const slideshowOpen = ref(false)
const slideshowIndex = ref(0)
const contentHidden = ref(false)
const exportingCard = ref(false)
const sharing = ref(false)
const supabaseUser = useSupabaseUser()
const toast = useToast()
let exportFontEmbedCss: string | null = null

const tone = computed(() => resolveHomeResurfacingAccent(props.card.sourceKind))
const mediaItems = computed(() => props.card.media ?? [])
const isStorySource = computed(() => props.card.sourceKind === 'story-event' || props.card.sourceKind === 'phase-start')
const isPhaseSource = computed(() => props.card.sourceKind === 'phase-start')

const sourceTheme = computed(() => {
  switch (props.card.sourceKind) {
    case 'journal-day':
      return { label: 'Journal Entry' }
    case 'media-day':
      return { label: 'Journal Memory' }
    case 'story-event':
      return { label: 'Story Event' }
    case 'phase-start':
      return { label: 'Story Phase' }
    case 'habit-milestone':
      return { label: 'Habit Achievement' }
    default:
      return { label: 'Saved Memory' }
  }
})

const caption = computed(() => (
  props.card.longText?.trim() || props.card.snippet?.trim() || props.card.headline.trim()
))
const storyTitle = computed(() => isStorySource.value ? props.card.headline.trim() : '')
const storyDescription = computed(() => isStorySource.value ? props.card.supportingText?.trim() || '' : '')
const phasePeriod = computed(() => {
  const details = props.card.storyDetails
  if (!isPhaseSource.value || details?.kind !== 'phase') return ''
  return formatStoryResurfacingRangeLabel(details.startDate, details.endDate)
})
const expandableText = computed(() => isStorySource.value ? storyDescription.value : caption.value)
const hasLongCaption = computed(() => expandableText.value.length > 110)
const contentBlurClass = computed(() => (
  contentHidden.value ? 'pointer-events-none select-none blur-md' : 'blur-0'
))

const visibilityStorageKey = computed(() => {
  const user = supabaseUser.value as { id?: string | null, sub?: string | null } | null
  const userId = String(user?.id || user?.sub || '').trim() || 'anon'
  return `tracker.home.resurfacing.visibility.${userId}`
})

const slideshowItems = computed(() => mediaItems.value.map((item) => ({
  id: item.mediaId,
  url: item.originalUrl,
  posterUrl: item.thumbUrl,
  kind: item.mediaKind,
  contentType: item.contentType,
  durationMs: item.durationMs,
  alt: ''
})))

const exportFileName = computed(() => {
  const source = props.card.sourceKind.replace(/[^a-z0-9]+/gi, '-').toLowerCase()
  return `from-your-journey-${source}-${props.card.sourceDate}.png`
})

const mediaSource = (item: ResurfacingMedia) => item.mediaKind === 'video' ? item.thumbUrl : item.originalUrl

const readVisibilityPreference = () => {
  if (!import.meta.client) return false
  try {
    const raw = localStorage.getItem(visibilityStorageKey.value)
    if (!raw) return false
    const value = JSON.parse(raw) as { candidateKey?: string, hidden?: boolean }
    return value.candidateKey === props.card.candidateKey && value.hidden === true
  } catch {
    return false
  }
}

const writeVisibilityPreference = () => {
  if (!import.meta.client) return
  try {
    localStorage.setItem(visibilityStorageKey.value, JSON.stringify({
      candidateKey: props.card.candidateKey,
      hidden: contentHidden.value
    }))
  } catch {
    // Visibility remains available for this session if storage is unavailable.
  }
}

const toggleContentVisibility = () => {
  contentHidden.value = !contentHidden.value
  writeVisibilityPreference()
  emit('seen', props.card)
}

const openSlideshow = (index: number) => {
  if (!slideshowItems.value.length) return
  slideshowIndex.value = Math.min(Math.max(index, 0), slideshowItems.value.length - 1)
  slideshowOpen.value = true
  emit('seen', props.card)
}

const shareMemory = async () => {
  if (!import.meta.client || sharing.value) return
  sharing.value = true
  emit('seen', props.card)

  try {
    const shareText = [
      sourceTheme.value.label,
      props.card.badge,
      props.card.dateLabel,
      storyTitle.value,
      phasePeriod.value,
      expandableText.value
    ]
      .filter(Boolean)
      .join('\n')

    const shareSupport = await Share.canShare()
    if (shareSupport.value) {
      await Share.share({
        title: 'From Your Journey',
        text: shareText,
        dialogTitle: 'Share this memory'
      })
      return
    }

    await navigator.clipboard.writeText(shareText)
    toast.add({ title: 'Memory copied', description: 'Share it from any app.' })
  } catch (error) {
    const canceled = (error instanceof DOMException && error.name === 'AbortError')
      || (error instanceof Error && /share canceled/i.test(error.message))
    if (canceled) return
    toast.add({ title: 'Share failed', description: 'This memory could not be shared.', color: 'error' })
  } finally {
    sharing.value = false
  }
}

const downloadCardImage = async () => {
  if (!import.meta.client || exportingCard.value) return
  const exportRoot = cardShell.value?.querySelector('[data-resurface-export-root="true"]') as HTMLElement | null
  if (!exportRoot) return

  exportingCard.value = true
  emit('seen', props.card)

  try {
    await document.fonts?.ready
    const { getFontEmbedCSS, toBlob } = await import('html-to-image')
    const pixelRatio = Math.max(2, Math.min(3, window.devicePixelRatio || 1))
    const rect = exportRoot.getBoundingClientRect()
    if (!exportFontEmbedCss) exportFontEmbedCss = await getFontEmbedCSS(exportRoot)

    const blob = await toBlob(exportRoot, {
      cacheBust: true,
      pixelRatio,
      width: Math.ceil(rect.width),
      height: Math.ceil(rect.height),
      canvasWidth: Math.ceil(rect.width * pixelRatio),
      canvasHeight: Math.ceil(rect.height * pixelRatio),
      preferredFontFormat: 'woff2',
      fontEmbedCSS: exportFontEmbedCss,
      fetchRequestInit: { credentials: 'include' },
      filter: (node) => !(node instanceof HTMLElement && node.dataset.exportIgnore === 'true')
    })
    if (!blob) throw new Error('Failed to render card image')

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = exportFileName.value
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (error) {
    toast.add({
      title: 'Download failed',
      description: error instanceof Error ? error.message : 'This card could not be downloaded.',
      color: 'error'
    })
  } finally {
    exportingCard.value = false
  }
}

watch(
  [() => props.card.candidateKey, visibilityStorageKey],
  () => {
    contentHidden.value = readVisibilityPreference()
    expanded.value = false
    slideshowOpen.value = false
    slideshowIndex.value = 0
    cardMediaIndex.value = 0
  },
  { immediate: true }
)
</script>

<template>
  <div ref="cardShell" class="mobile-today-resurfacing-shell">
    <MobileLedgerCard
      label="From Your Journey"
      icon="i-ion-footsteps"
      tone="resurfacing"
      class="mobile-today-resurfacing"
      :data-source-tone="tone"
      data-resurface-export-root="true"
    >
      <template #action>
        <div class="mobile-today-resurfacing-actions" data-export-ignore="true">
          <button
            type="button"
            class="mobile-flat-icon-button"
            :aria-label="contentHidden ? 'Show resurfacing content' : 'Hide resurfacing content'"
            :title="contentHidden ? 'Show content' : 'Blur content'"
            @click="toggleContentVisibility"
          >
            <UIcon :name="contentHidden ? 'i-lucide-eye-off' : 'i-lucide-eye'" class="size-4.5" />
          </button>
          <button
            type="button"
            class="mobile-flat-icon-button"
            :class="{ 'animate-spin': exportingCard }"
            :disabled="exportingCard"
            aria-label="Download resurfacing card"
            title="Download card"
            @click="downloadCardImage"
          >
            <UIcon :name="exportingCard ? 'i-lucide-loader-circle' : 'i-lucide-download'" class="size-4.5" />
          </button>
          <button
            type="button"
            class="mobile-flat-icon-button"
            :disabled="sharing"
            aria-label="Share resurfacing memory"
            title="Share memory"
            @click="shareMemory"
          >
            <UIcon name="i-lucide-share-2" class="size-4.5" />
          </button>
        </div>
      </template>

      <article class="mobile-today-resurfacing-content transition-[filter] duration-200 ease-out" :class="contentBlurClass">
        <div class="mobile-today-resurfacing-type">
          <span aria-hidden="true" />
          <strong>{{ sourceTheme.label }}</strong>
          <span aria-hidden="true" />
        </div>

        <div class="mobile-today-resurfacing-meta">
          <span>{{ props.card.badge }}</span>
          <span aria-hidden="true">·</span>
          <time :datetime="props.card.sourceDate">{{ props.card.dateLabel }}</time>
        </div>

        <MobileResurfacingMedia
          v-if="mediaItems.length"
          v-model:index="cardMediaIndex"
          :count="mediaItems.length"
          class="mt-3"
        >
          <button
            v-for="(item, index) in mediaItems"
            :key="item.mediaId"
            type="button"
            class="mobile-resurfacing-slide mobile-today-resurfacing-photo"
            :aria-label="`Open media ${index + 1} of ${mediaItems.length}`"
            @click="openSlideshow(index)"
          >
            <img
              :src="mediaSource(item)"
              alt=""
              loading="eager"
              decoding="async"
            >
            <UIcon v-if="item.mediaKind === 'video'" name="i-lucide-play" class="mobile-today-media-play" />
          </button>
        </MobileResurfacingMedia>

        <div v-else class="mobile-resurfacing-slide mobile-today-resurfacing-fallback mt-3">
          <UIcon name="i-ion-footsteps" class="size-10" />
        </div>

        <div v-if="isStorySource" class="mobile-today-resurfacing-story-copy">
          <h3>{{ storyTitle }}</h3>
          <p v-if="phasePeriod" class="mobile-today-resurfacing-phase-period">
            <UIcon name="i-lucide-calendar-range" class="size-3.5" />
            <span>{{ phasePeriod }}</span>
          </p>
          <p
            v-if="storyDescription"
            class="mobile-today-resurfacing-caption"
            :class="{ 'line-clamp-2': !expanded }"
          >
            {{ storyDescription }}
          </p>
        </div>
        <p
          v-else-if="caption"
          class="mobile-today-resurfacing-caption"
          :class="{ 'line-clamp-2': !expanded }"
        >
          {{ caption }}
        </p>
      </article>

      <button
        v-if="hasLongCaption"
        type="button"
        class="mobile-today-show-more"
        @click="expanded = !expanded"
      >
        {{ expanded ? 'Hide' : 'Show more' }}
      </button>
    </MobileLedgerCard>
  </div>

  <AppPhotoSlideshowModal
    v-model:open="slideshowOpen"
    v-model:index="slideshowIndex"
    :items="slideshowItems"
    mobile
    title="From Your Journey"
    description="Browse media from this memory."
  />
</template>
