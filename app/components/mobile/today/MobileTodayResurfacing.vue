<script setup lang="ts">
import { useToast } from '@nuxt/ui/composables/useToast'
import { Share } from '@capacitor/share'
import type { ResurfacingCardPayload, ResurfacingMedia } from '~~/lib/domain/home'
import { coerceJournalSwatch } from '~~/lib/domain/journal'
import { truncateTextAtWordBoundary } from '~~/lib/utils/textExcerpt'
import { resolveHomeResurfacingAccent } from '~/utils/homeAccent'
import { resolveHomeResurfacingTheme } from '~/utils/homeResurfacingTheme'
import { journalSwatchColorValue } from '~/utils/journalUi'
import { formatStoryResurfacingRangeLabel } from '~/utils/storyPhaseDateDisplay'

const props = defineProps<{
  card: ResurfacingCardPayload
}>()

const emit = defineEmits<{
  seen: [card: ResurfacingCardPayload]
}>()

const cardMediaIndex = ref(0)
const slideshowOpen = ref(false)
const slideshowIndex = ref(0)
const contentHidden = ref(false)
const sharing = ref(false)
const journalQuoteElement = ref<HTMLElement | null>(null)
const displayedJournalQuote = ref('')
const supabaseUser = useSupabaseUser()
const toast = useToast()
let journalQuoteResizeObserver: ResizeObserver | null = null
let journalQuoteMeasureFrame: number | null = null
const MOBILE_JOURNAL_QUOTE_LINE_LIMIT = 5

const tone = computed(() => resolveHomeResurfacingAccent(props.card.sourceKind))
const mediaItems = computed(() => props.card.media ?? [])

const sourceTheme = computed(() => resolveHomeResurfacingTheme(props.card.sourceKind))

const isJournalQuote = computed(() => props.card.sourceKind === 'journal-day')
const isMediaDay = computed(() => props.card.sourceKind === 'media-day')
const isStoryEvent = computed(() => props.card.sourceKind === 'story-event')
const isPhaseMemory = computed(() => props.card.sourceKind === 'phase-start')
const isHabitAchievement = computed(() => props.card.sourceKind === 'habit-milestone')
const categoryAccent = computed(() => {
  if (!isStoryEvent.value && !isPhaseMemory.value) return null
  const colorKey = props.card.accentColorKey?.trim().toLowerCase().replace(/-\d+$/, '')
  if (!colorKey || colorKey === 'neutral' || colorKey === 'default-time') return null
  return journalSwatchColorValue(coerceJournalSwatch(colorKey, 'violet'))
})
const cardAccentStyle = computed(() => categoryAccent.value
  ? { '--mobile-resurface-accent': categoryAccent.value }
  : undefined)
const storyDetails = computed(() => props.card.storyDetails)
const sourceDateLabel = computed(() => {
  const details = storyDetails.value
  return isPhaseMemory.value && details?.kind === 'phase'
    ? formatStoryResurfacingRangeLabel(details.startDate, details.endDate)
    : props.card.dateLabel
})
const sourceLookbackLabel = computed(() => (
  isPhaseMemory.value ? props.card.badge.replace(/\s+ago$/i, ' in') : props.card.badge
))
const journalQuote = computed(() => props.card.longText?.trim() || props.card.headline.trim())
const journalQuoteSource = computed(() => truncateTextAtWordBoundary(journalQuote.value, 230))
const mediaCaption = computed(() => props.card.snippet?.trim() || props.card.longText?.trim() || '')
const supportingCopy = computed(() => props.card.supportingText?.trim() || '')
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

const mediaSource = (item: ResurfacingMedia) => item.mediaKind === 'video' ? item.thumbUrl : item.originalUrl

const measureJournalQuote = () => {
  if (!import.meta.client || !journalQuoteElement.value) return

  const element = journalQuoteElement.value
  const source = journalQuoteSource.value
  const words = source.split(/\s+/).filter(Boolean)
  if (!words.length || element.clientWidth <= 0) {
    displayedJournalQuote.value = source
    return
  }

  const computedStyle = window.getComputedStyle(element)
  const lineHeight = Number.parseFloat(computedStyle.lineHeight)
  if (!Number.isFinite(lineHeight) || lineHeight <= 0) {
    displayedJournalQuote.value = truncateTextAtWordBoundary(source, 150)
    return
  }

  const measurement = document.createElement('div')
  Object.assign(measurement.style, {
    position: 'fixed',
    inset: '0 auto auto -10000px',
    visibility: 'hidden',
    pointerEvents: 'none',
    width: `${element.clientWidth}px`,
    margin: '0',
    padding: '0',
    border: '0',
    fontFamily: computedStyle.fontFamily,
    fontSize: computedStyle.fontSize,
    fontStyle: computedStyle.fontStyle,
    fontWeight: computedStyle.fontWeight,
    letterSpacing: computedStyle.letterSpacing,
    lineHeight: computedStyle.lineHeight,
    whiteSpace: 'normal',
    hyphens: 'none',
    overflowWrap: 'normal',
    wordBreak: 'normal'
  })
  document.body.appendChild(measurement)

  const maxHeight = (lineHeight * MOBILE_JOURNAL_QUOTE_LINE_LIMIT) + 0.5
  let lowerBound = 0
  let upperBound = words.length

  while (lowerBound < upperBound) {
    const candidateCount = Math.ceil((lowerBound + upperBound) / 2)
    measurement.textContent = candidateCount < words.length
      ? `${words.slice(0, candidateCount).join(' ')}…`
      : words.join(' ')

    if (measurement.scrollHeight <= maxHeight && measurement.scrollWidth <= element.clientWidth + 0.5) {
      lowerBound = candidateCount
    } else {
      upperBound = candidateCount - 1
    }
  }

  displayedJournalQuote.value = lowerBound < words.length
    ? `${words.slice(0, lowerBound).join(' ')}…`
    : words.join(' ')
  measurement.remove()
}

const scheduleJournalQuoteMeasurement = () => {
  if (!import.meta.client) return
  if (journalQuoteMeasureFrame !== null) cancelAnimationFrame(journalQuoteMeasureFrame)
  journalQuoteMeasureFrame = requestAnimationFrame(() => {
    journalQuoteMeasureFrame = null
    measureJournalQuote()
  })
}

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
    const shareText = [sourceTheme.value.label, sourceLookbackLabel.value, sourceDateLabel.value, props.card.headline, mediaCaption.value, supportingCopy.value]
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

watch(
  [() => props.card.candidateKey, visibilityStorageKey],
  () => {
    contentHidden.value = readVisibilityPreference()
    slideshowOpen.value = false
    slideshowIndex.value = 0
    cardMediaIndex.value = 0
  },
  { immediate: true }
)

watch(
  journalQuoteSource,
  (source) => {
    displayedJournalQuote.value = source
    nextTick(scheduleJournalQuoteMeasurement)
  },
  { immediate: true }
)

watch(journalQuoteElement, (element, previousElement) => {
  if (previousElement) journalQuoteResizeObserver?.unobserve(previousElement)
  if (element) journalQuoteResizeObserver?.observe(element)
  nextTick(scheduleJournalQuoteMeasurement)
})

onMounted(() => {
  journalQuoteResizeObserver = new ResizeObserver(scheduleJournalQuoteMeasurement)
  if (journalQuoteElement.value) journalQuoteResizeObserver.observe(journalQuoteElement.value)
  scheduleJournalQuoteMeasurement()
  void document.fonts?.ready.then(scheduleJournalQuoteMeasurement)
})

onBeforeUnmount(() => {
  journalQuoteResizeObserver?.disconnect()
  journalQuoteResizeObserver = null
  if (journalQuoteMeasureFrame !== null) cancelAnimationFrame(journalQuoteMeasureFrame)
  journalQuoteMeasureFrame = null
})
</script>

<template>
  <div class="mobile-today-resurfacing-shell">
    <MobileLedgerCard
      label="From Your Journey"
      tone="resurfacing"
      class="mobile-today-resurfacing home-dashboard-card"
      :data-source-tone="tone"
      :style="cardAccentStyle"
    >
      <template #icon>
        <UIcon name="i-ion-footsteps" class="size-4.5" aria-hidden="true" />
      </template>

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
        <div class="mobile-today-resurfacing-context">
          <div class="mobile-today-resurfacing-source">
            <UIcon :name="sourceTheme.icon" class="size-3.5" aria-hidden="true" />
            <strong>{{ sourceTheme.label }}</strong>
          </div>
          <div class="mobile-today-resurfacing-date">
            <time :datetime="props.card.sourceDate">{{ sourceDateLabel }}</time>
            <span>{{ sourceLookbackLabel }}</span>
          </div>
        </div>

        <div v-if="isJournalQuote" class="mobile-today-journal-quote-frame">
          <span class="mobile-today-quote-mark mobile-today-quote-mark-start" aria-hidden="true"><span>&ldquo;</span></span>
          <blockquote ref="journalQuoteElement">{{ displayedJournalQuote }}</blockquote>
          <span class="mobile-today-quote-mark mobile-today-quote-mark-end" aria-hidden="true"><span>&rdquo;</span></span>
        </div>

        <div v-else-if="isHabitAchievement" class="mobile-today-habit-achievement">
          <div class="mobile-today-habit-achievement-head">
            <span class="mobile-today-habit-star" role="img" aria-label="Achievement">&#127775;</span>
            <h3 class="line-clamp-2">{{ supportingCopy || 'Habit achievement' }}</h3>
          </div>
          <div class="mobile-today-habit-metric">
            <strong :data-echo="props.card.headline">{{ props.card.headline }}</strong>
            <span>{{ props.card.snippet }}</span>
          </div>
          <p v-if="props.card.longText" class="mobile-today-habit-celebration line-clamp-3">{{ props.card.longText }}</p>
        </div>

        <div v-else-if="isStoryEvent" class="mobile-today-story-memory">
          <div class="mobile-today-story-memory-content">
            <h3 class="line-clamp-2">{{ props.card.headline }}</h3>
            <p v-if="supportingCopy" class="line-clamp-3">{{ supportingCopy }}</p>
            <MobileResurfacingMedia
              v-if="mediaItems.length"
              v-model:index="cardMediaIndex"
              :count="mediaItems.length"
              dots-below
              class="mobile-today-resurfacing-media mobile-today-resurfacing-media-wide"
            >
              <button
                v-for="(item, index) in mediaItems"
                :key="item.mediaId"
                type="button"
                class="mobile-resurfacing-slide mobile-today-resurfacing-photo"
                :aria-label="`Open media ${index + 1} of ${mediaItems.length}`"
                @click="openSlideshow(index)"
              >
                <img :src="mediaSource(item)" alt="" loading="eager" decoding="async">
                <UIcon v-if="item.mediaKind === 'video'" name="i-lucide-play" class="mobile-today-media-play" />
              </button>
            </MobileResurfacingMedia>
          </div>
        </div>

        <div v-else-if="isPhaseMemory" class="mobile-today-phase-memory">
          <span class="mobile-today-phase-rail" aria-hidden="true"><i /></span>
          <div class="mobile-today-phase-memory-content">
            <small>A new chapter opened</small>
            <h3 class="line-clamp-2">{{ props.card.headline }}</h3>
            <p v-if="supportingCopy" class="line-clamp-3">{{ supportingCopy }}</p>
            <MobileResurfacingMedia
              v-if="mediaItems.length"
              v-model:index="cardMediaIndex"
              :count="mediaItems.length"
              dots-below
              class="mobile-today-resurfacing-media mobile-today-resurfacing-media-wide"
            >
              <button
                v-for="(item, index) in mediaItems"
                :key="item.mediaId"
                type="button"
                class="mobile-resurfacing-slide mobile-today-resurfacing-photo"
                :aria-label="`Open media ${index + 1} of ${mediaItems.length}`"
                @click="openSlideshow(index)"
              >
                <img :src="mediaSource(item)" alt="" loading="eager" decoding="async">
                <UIcon v-if="item.mediaKind === 'video'" name="i-lucide-play" class="mobile-today-media-play" />
              </button>
            </MobileResurfacingMedia>
          </div>
        </div>

        <MobileResurfacingMedia
          v-if="mediaItems.length && !isStoryEvent && !isPhaseMemory"
          v-model:index="cardMediaIndex"
          :count="mediaItems.length"
          dots-below
          class="mobile-today-resurfacing-media"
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

        <div v-else-if="!mediaItems.length && !isJournalQuote && !isHabitAchievement && !isStoryEvent && !isPhaseMemory" class="mobile-resurfacing-slide mobile-today-resurfacing-fallback">
          <UIcon name="i-ion-footsteps" class="size-10" aria-hidden="true" />
          <strong class="line-clamp-3">{{ props.card.headline }}</strong>
        </div>

        <p v-if="isMediaDay && mediaCaption" class="mobile-today-resurfacing-caption line-clamp-3">{{ mediaCaption }}</p>
      </article>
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
