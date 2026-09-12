<script setup lang="ts">
import { useToast } from '@nuxt/ui/composables/useToast'
import { Share } from '@capacitor/share'
import { getResurfacingExclusionIdentity, type ResurfacingCardPayload, type ResurfacingMedia } from '~~/lib/domain/home'
import { truncateTextAtWordBoundary } from '~~/lib/utils/textExcerpt'
import { resolveHomeResurfacingAccent } from '~/utils/homeAccent'
import { resolveHomeResurfacingTheme } from '~/utils/homeResurfacingTheme'
import { formatStoryResurfacingRangeLabel } from '~/utils/storyPhaseDateDisplay'
import { fitTextToLineCountAtWordBoundary } from '~/utils/textMeasurement'
import { cacheBlobForSharing, downloadBlob } from '~/utils/fileDownload'
import { isCapacitorNativeRuntime } from '~/utils/capacitorRuntime'

const props = withDefaults(defineProps<{
  card: ResurfacingCardPayload
  example?: boolean
  suppressing?: boolean
}>(), {
  example: false,
  suppressing: false
})

const emit = defineEmits<{
  openSource: [card: ResurfacingCardPayload]
  seen: [card: ResurfacingCardPayload]
  hideExample: []
  suppress: [card: ResurfacingCardPayload, action: 'dismiss' | 'never']
}>()

const cardMediaIndex = ref(0)
const cardShell = ref<HTMLElement | null>(null)
const { markSeen: markResurfacingSeen } = useMeaningfulVisibility(
  cardShell,
  () => props.example ? null : props.card.resurfacingKey,
  () => emit('seen', props.card)
)
const slideshowOpen = ref(false)
const slideshowIndex = ref(0)
const exportingCard = ref(false)
const sharing = ref(false)
const suppressionSheetOpen = ref(false)
const neverResurfaceConfirmOpen = ref(false)
const downloadConfirmation = ref(false)
const journalQuoteElement = ref<HTMLElement | null>(null)
const displayedJournalQuote = ref('')
const toast = useToast()
const authUser = useSupabaseUser()
const authUserId = computed(() => {
  const current = authUser.value as { id?: string, sub?: string } | null
  return current?.id || current?.sub || ''
})
let exportFontEmbedCss: string | null = null
let downloadConfirmationTimer: ReturnType<typeof setTimeout> | null = null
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
const storyDetails = computed(() => props.card.storyDetails)
const sourceDateLabel = computed(() => {
  const details = storyDetails.value
  return isPhaseMemory.value && details?.kind === 'phase'
    ? formatStoryResurfacingRangeLabel(details.startDate, details.endDate, details)
    : props.card.dateLabel
})
const sourceLookbackLabel = computed(() => (
  isPhaseMemory.value ? props.card.badge.replace(/\s+ago$/i, ' in') : props.card.badge
))
const sourceActionLabel = computed(() => {
  if (isJournalQuote.value || isMediaDay.value) return 'Open journal entry'
  if (isStoryEvent.value) return 'Open story event'
  if (isPhaseMemory.value) return 'Open phase'
  if (isHabitAchievement.value) return 'Open habits'
  return 'Open source'
})
const journalQuote = computed(() => props.card.longText?.trim() || props.card.headline.trim())
const journalQuoteSource = computed(() => truncateTextAtWordBoundary(journalQuote.value, 280))
const mediaCaption = computed(() => props.card.snippet?.trim() || props.card.longText?.trim() || '')
const supportingCopy = computed(() => props.card.supportingText?.trim() || '')
const exportFileName = computed(() => {
  const datePart = props.card.sourceDate || 'on-this-day'
  const sourcePart = props.card.sourceKind.replace(/[^a-z0-9]+/gi, '-').toLowerCase()
  return `from-your-journey-${sourcePart}-${datePart}.png`
})
const cardImageBusy = computed(() => exportingCard.value || sharing.value)
const canPermanentlyExclude = computed(() => Boolean(
  getResurfacingExclusionIdentity(props.card.sourceKind, props.card.sourceId)
))

function suppressForToday() {
  suppressionSheetOpen.value = false
  emit('suppress', props.card, 'dismiss')
}

function requestPermanentSuppression() {
  suppressionSheetOpen.value = false
  neverResurfaceConfirmOpen.value = true
}

function confirmPermanentSuppression() {
  neverResurfaceConfirmOpen.value = false
  emit('suppress', props.card, 'never')
}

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
const videoPreloader = useVideoPreloadPool(4)
const videoUrls = computed(() => mediaItems.value
  .filter((item) => item.mediaKind === 'video')
  .map((item) => item.originalUrl))

const activeVideoUrl = computed(() => {
  const item = mediaItems.value[cardMediaIndex.value]
  return item?.mediaKind === 'video' ? item.originalUrl : null
})

const scheduleVideoWarmup = () => {
  videoPreloader.schedule(videoUrls.value, activeVideoUrl.value)
}

const warmVideo = (item: ResurfacingMedia) => {
  if (item.mediaKind === 'video') videoPreloader.preloadAuto(item.originalUrl)
}

const measureJournalQuote = () => {
  if (!import.meta.client || !journalQuoteElement.value) return

  const element = journalQuoteElement.value
  const source = journalQuoteSource.value
  const fitted = fitTextToLineCountAtWordBoundary(
    element,
    source,
    MOBILE_JOURNAL_QUOTE_LINE_LIMIT
  )
  if (fitted !== null) displayedJournalQuote.value = fitted
}

const scheduleJournalQuoteMeasurement = () => {
  if (!import.meta.client) return
  if (journalQuoteMeasureFrame !== null) cancelAnimationFrame(journalQuoteMeasureFrame)
  journalQuoteMeasureFrame = requestAnimationFrame(() => {
    journalQuoteMeasureFrame = null
    measureJournalQuote()
  })
}

const openSlideshow = (index: number) => {
  if (!slideshowItems.value.length) return
  slideshowIndex.value = Math.min(Math.max(index, 0), slideshowItems.value.length - 1)
  slideshowOpen.value = true
  markResurfacingSeen()
}

const showDownloadConfirmation = () => {
  if (downloadConfirmationTimer) clearTimeout(downloadConfirmationTimer)
  downloadConfirmation.value = true
  downloadConfirmationTimer = setTimeout(() => {
    downloadConfirmation.value = false
    downloadConfirmationTimer = null
  }, 1400)
}

const renderBrandedCardImage = async () => {
  if (!import.meta.client) throw new Error('Card export is only available in the app.')
  const exportRoot = cardShell.value?.querySelector('[data-resurface-export-root="true"]') as HTMLElement | null
  const exportShell = cardShell.value
  if (!exportRoot || !exportShell) throw new Error('The memory card is not ready yet.')

  const previousShellHeight = exportShell.style.height
  const previousShellOverflow = exportShell.style.overflow
  exportShell.style.height = `${Math.ceil(exportShell.getBoundingClientRect().height)}px`
  exportShell.style.overflow = 'hidden'

  try {
    await nextTick()
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    exportRoot.dataset.exportSnapshot = 'true'
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    const brandImage = exportRoot.querySelector('.mobile-today-resurfacing-export-brand img') as HTMLImageElement | null
    await brandImage?.decode().catch(() => undefined)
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
      skipFonts: false,
      preferredFontFormat: 'woff2',
      fontEmbedCSS: exportFontEmbedCss,
      fetchRequestInit: { credentials: 'include' },
      filter: (node) => !(node instanceof HTMLElement && (
        node.dataset.exportIgnore === 'true'
        || node.classList.contains('mobile-resurfacing-counter')
      ))
    })
    if (!blob) throw new Error('Failed to render card image')
    return blob
  } finally {
    delete exportRoot.dataset.exportSnapshot
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    exportShell.style.height = previousShellHeight
    exportShell.style.overflow = previousShellOverflow
  }
}

const downloadCardImage = async () => {
  if (!import.meta.client || cardImageBusy.value) return
  exportingCard.value = true
  markResurfacingSeen()

  try {
    const blob = await renderBrandedCardImage()
    await downloadBlob(blob, exportFileName.value)
    showDownloadConfirmation()
  } catch (error) {
    toast.add({
      title: 'Download failed',
      description: error instanceof Error ? error.message : 'Could not export this card.',
      color: 'error'
    })
  } finally {
    exportingCard.value = false
  }
}

const shareMemory = async () => {
  if (!import.meta.client || cardImageBusy.value) return
  sharing.value = true
  markResurfacingSeen()

  try {
    const blob = await renderBrandedCardImage()
    if (isCapacitorNativeRuntime()) {
      const shareableFile = await cacheBlobForSharing(blob, exportFileName.value, authUserId.value)
      await Share.share({
        title: 'From Your Journey',
        files: [shareableFile.uri],
        dialogTitle: 'Share this memory'
      })
      return
    }

    const file = new File([blob], exportFileName.value, { type: blob.type || 'image/png' })
    if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ title: 'From Your Journey', files: [file] })
      return
    }

    throw new Error('Image sharing is not supported in this browser.')
  } catch (error) {
    const canceled = (error instanceof DOMException && error.name === 'AbortError')
      || (error instanceof Error && /share cancelle?d/i.test(error.message))
    if (canceled) return
    toast.add({
      title: 'Share failed',
      description: error instanceof Error ? error.message : 'This memory could not be shared.',
      color: 'error'
    })
  } finally {
    sharing.value = false
  }
}

watch(() => props.card.candidateKey, () => {
  slideshowOpen.value = false
  slideshowIndex.value = 0
  cardMediaIndex.value = 0
  videoPreloader.dispose()
  nextTick(scheduleVideoWarmup)
})

watch(cardMediaIndex, () => {
  if (activeVideoUrl.value) videoPreloader.preloadAuto(activeVideoUrl.value)
})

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
  scheduleVideoWarmup()
})

onBeforeUnmount(() => {
  if (downloadConfirmationTimer) clearTimeout(downloadConfirmationTimer)
  downloadConfirmationTimer = null
  journalQuoteResizeObserver?.disconnect()
  journalQuoteResizeObserver = null
  if (journalQuoteMeasureFrame !== null) cancelAnimationFrame(journalQuoteMeasureFrame)
  journalQuoteMeasureFrame = null
})
</script>

<template>
  <div ref="cardShell" class="mobile-today-resurfacing-shell">
    <div
      v-if="props.example"
      class="flex items-center rounded-t-md gap-3 border border-b-0 border-default/70 bg-[color:var(--example-helper-bg)] px-3 py-2.5"
      data-export-ignore="true"
    >
      <p class="min-w-0 flex-1 text-xs leading-relaxed text-toned">
        This is an example "From Your Journey" card. <br> As you add entries, this space resurfaces your memories and achievements.
      </p>
      <AppButton
        tone="example"
        type="button"
        class="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md px-2.5 py-2 text-center text-xs font-semibold leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        @click="emit('hideExample')"
      >
        <span>Hide<br>Example</span>
      </AppButton>
    </div>

    <MobileLedgerCard
      label="From Your Journey"
      tone="resurfacing"
      context="today-resurfacing"
      class="mobile-today-resurfacing home-dashboard-card"
      :class="props.example ? '!rounded-t-none' : ''"
      :data-source-tone="tone"
      :data-source-kind="props.card.sourceKind"
      data-resurface-export-root="true"
    >
      <template #icon>
        <UIcon name="i-ion-footsteps" class="size-4.5" aria-hidden="true" />
      </template>

      <template #start-action>
        <div v-if="!props.example" class="mobile-today-resurfacing-actions" data-export-ignore="true">
          <button
            type="button"
            class="inline-flex size-9 items-center justify-center bg-transparent text-[var(--mobile-ledger-text)] disabled:opacity-50 max-[380px]:w-[34px] focus-visible:rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[color-mix(in_srgb,var(--ui-primary)_45%,transparent)]"
            :disabled="cardImageBusy"
            aria-label="Download resurfacing memory"
            title="Download memory"
            @click="downloadCardImage"
          >
            <UIcon :name="exportingCard ? 'i-lucide-loader-circle' : 'i-lucide-download'" class="size-4.5" :class="exportingCard ? 'animate-spin' : ''" />
          </button>
          <button
            type="button"
            class="inline-flex size-9 items-center justify-center bg-transparent text-[var(--mobile-ledger-text)] disabled:opacity-50 max-[380px]:w-[34px] focus-visible:rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[color-mix(in_srgb,var(--ui-primary)_45%,transparent)]"
            :disabled="cardImageBusy"
            aria-label="Share resurfacing memory"
            title="Share memory"
            @click="shareMemory"
          >
            <UIcon :name="sharing ? 'i-lucide-loader-circle' : 'i-lucide-share-2'" class="size-4.5" :class="sharing ? 'animate-spin' : ''" />
          </button>
        </div>
      </template>

      <template #action>
        <div v-if="!props.example" class="mobile-today-resurfacing-actions" data-export-ignore="true">
          <button
            type="button"
            class="inline-flex size-9 items-center justify-center rounded-lg text-[var(--mobile-ledger-text)] disabled:opacity-50 focus-visible:shadow-[inset_0_0_0_2px_color-mix(in_srgb,var(--ui-primary)_45%,transparent)]"
            :disabled="props.suppressing"
            aria-label="Resurfacing options"
            title="Resurfacing options"
            @click="suppressionSheetOpen = true"
          >
            <UIcon :name="props.suppressing ? 'i-lucide-loader-circle' : 'i-lucide-circle-x'" class="size-4.5" :class="props.suppressing ? 'animate-spin' : ''" />
          </button>
          <button
            type="button"
            class="inline-flex size-9 items-center justify-center rounded-lg text-[var(--mobile-today-accent)] disabled:opacity-50 focus-visible:shadow-[inset_0_0_0_2px_color-mix(in_srgb,var(--ui-primary)_45%,transparent)]"
            :aria-label="sourceActionLabel"
            :title="sourceActionLabel"
            @click="emit('openSource', card)"
          >
            <UIcon name="i-lucide-arrow-up-right" class="size-5" />
          </button>
        </div>
      </template>

      <article class="mobile-today-resurfacing-content">
        <div class="mobile-today-resurfacing-context">
          <div class="mobile-today-resurfacing-source">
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
            <UIcon name="i-noto:glowing-star" class="mobile-today-habit-star size-6" aria-hidden="true" />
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
              wide
              class="mobile-today-resurfacing-media"
            >
              <button
                v-for="(item, index) in mediaItems"
                :key="item.mediaId"
                type="button"
                class="mobile-resurfacing-slide mobile-today-resurfacing-photo"
                :data-video="item.mediaKind === 'video'"
                :aria-label="`Open media ${index + 1} of ${mediaItems.length}`"
                @pointerenter="warmVideo(item)"
                @pointerdown="warmVideo(item)"
                @focus="warmVideo(item)"
                @click="openSlideshow(index)"
              >
                <img :src="mediaSource(item)" alt="" class="mobile-today-resurfacing-photo-content" loading="eager" decoding="async">
                <span v-if="item.mediaKind === 'video'" class="mobile-today-media-play" aria-hidden="true">
                  <UIcon name="i-lucide-play" />
                </span>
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
              wide
              class="mobile-today-resurfacing-media"
            >
              <button
                v-for="(item, index) in mediaItems"
                :key="item.mediaId"
                type="button"
                class="mobile-resurfacing-slide mobile-today-resurfacing-photo"
                :data-video="item.mediaKind === 'video'"
                :aria-label="`Open media ${index + 1} of ${mediaItems.length}`"
                @pointerenter="warmVideo(item)"
                @pointerdown="warmVideo(item)"
                @focus="warmVideo(item)"
                @click="openSlideshow(index)"
              >
                <img :src="mediaSource(item)" alt="" class="mobile-today-resurfacing-photo-content" loading="eager" decoding="async">
                <span v-if="item.mediaKind === 'video'" class="mobile-today-media-play" aria-hidden="true">
                  <UIcon name="i-lucide-play" />
                </span>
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
            :data-video="item.mediaKind === 'video'"
            :aria-label="`Open media ${index + 1} of ${mediaItems.length}`"
            @pointerenter="warmVideo(item)"
            @pointerdown="warmVideo(item)"
            @focus="warmVideo(item)"
            @click="openSlideshow(index)"
          >
            <img
              :src="mediaSource(item)"
              alt=""
              class="mobile-today-resurfacing-photo-content"
              loading="eager"
              decoding="async"
            >
            <span v-if="item.mediaKind === 'video'" class="mobile-today-media-play" aria-hidden="true">
              <UIcon name="i-lucide-play" />
            </span>
          </button>
        </MobileResurfacingMedia>

        <div v-else-if="!mediaItems.length && !isJournalQuote && !isHabitAchievement && !isStoryEvent && !isPhaseMemory" class="mobile-resurfacing-slide mobile-today-resurfacing-fallback">
          <strong class="line-clamp-3">{{ props.card.headline }}</strong>
        </div>

        <p v-if="isMediaDay && mediaCaption" class="mobile-today-resurfacing-caption line-clamp-3">{{ mediaCaption }}</p>
        <div class="mobile-today-resurfacing-export-brand" aria-hidden="true">
          <AppExportBrand class="w-full" />
        </div>
      </article>
    </MobileLedgerCard>

    <Transition name="mobile-download-preparing">
      <div v-if="cardImageBusy" class="mobile-resurfacing-export-cover" role="status" aria-live="polite">
        <div class="mobile-download-preparing-card">
          <UIcon name="i-lucide-loader-circle" class="animate-spin" aria-hidden="true" />
          <span>
            <strong>{{ sharing ? 'Preparing share' : 'Preparing download' }}</strong>
            <span>Creating your memory card</span>
          </span>
        </div>
      </div>
    </Transition>
  </div>

  <Teleport to="body">
    <Transition name="mobile-download-confirmation">
      <div v-if="downloadConfirmation" class="mobile-download-confirmation-layer" role="status" aria-live="polite">
        <div class="mobile-download-confirmation-pill">
          <span class="mobile-download-confirmation-icon" aria-hidden="true">
            <UIcon name="i-lucide-check" />
          </span>
          <span class="mobile-download-confirmation-label">Download complete</span>
        </div>
      </div>
    </Transition>
  </Teleport>

  <AppPhotoSlideshowModal
    v-model:open="slideshowOpen"
    v-model:index="slideshowIndex"
    :items="slideshowItems"
    mobile
    title="From Your Journey"
    description="Browse media from this memory."
  />

  <MobileBottomSheet
    v-model:open="suppressionSheetOpen"
    title="Resurfacing options"
    description="Choose what should happen to this memory card."
    header-tone="ledger"
    roomy-bottom
  >
    <div class="overflow-hidden rounded-[var(--mobile-surface-radius)] border border-[color:var(--mobile-ledger-border)] bg-[var(--mobile-ledger-card)]">
      <MobileActionRow
        title="Dismiss for today"
        description="Hide this card until tomorrow."
        icon="i-lucide-eye-off"
        :disabled="props.suppressing"
        @click="suppressForToday"
      />
      <MobileActionRow
        v-if="canPermanentlyExclude"
        class="border-t border-[color:var(--mobile-ledger-divider)]"
        title="Never resurface this memory"
        description="Keep it in your archive, but never show it here again."
        icon="i-lucide-ban"
        destructive
        :disabled="props.suppressing"
        @click="requestPermanentSuppression"
      />
    </div>
  </MobileBottomSheet>

  <MobileConfirmDialog
    v-model:open="neverResurfaceConfirmOpen"
    title="Never show this memory again?"
    description="It will stay in your journal or My Story, but it will no longer appear in From Your Journey."
    confirm-label="Never resurface"
    confirm-icon="i-lucide-ban"
    :loading="props.suppressing"
    @confirm="confirmPermanentSuppression"
  />
</template>

<style scoped src="./mobile-today-resurfacing.css"></style>
