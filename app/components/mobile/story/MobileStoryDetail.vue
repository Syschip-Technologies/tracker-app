<script setup lang="ts">
import { Share } from '@capacitor/share'
import type { StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { storyExportExcerpt, type StoryExportCoverMode } from '~~/lib/domain/storyExport'
import type { MobileStoryEditorFocusTarget } from '~/types/mobileStory'
import { cacheBlobForSharing, downloadBlob, safeDownloadFileName } from '~/utils/fileDownload'
import { formatStoryPhaseDurationLongLabel, formatStoryPhaseRangeLabel } from '~/utils/storyPhaseDateDisplay'

const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{
  kind: 'memory' | 'phase'
  item: StoryEvent | StoryPhase | null
  categoryLabel?: string | null
  categoryColor?: string
  readonly?: boolean
}>()
const emit = defineEmits<{ edit: [target?: MobileStoryEditorFocusTarget]; delete: [] }>()

const toast = useToast()
const colorMode = useColorMode()
const actionMenuOpen = ref(false)
const pendingHeaderAction = ref<'share' | 'edit' | 'delete' | null>(null)
const sharePreviewOpen = ref(false)
const shareCoverIndex = ref(0)
const shareCoverMode = ref<StoryExportCoverMode>('fill')
const shareIncludeExcerpt = ref(true)
const nativeShareSupported = ref(false)
const sharing = ref(false)
const savingImage = ref(false)
const slideshowOpen = ref(false)
const slideshowIndex = ref(0)
const exportCard = ref<HTMLElement | null>(null)
const todayDate = computed(() => todayKey())
const memory = computed(() => props.kind === 'memory' ? props.item as StoryEvent | null : null)
const phase = computed(() => props.kind === 'phase' ? props.item as StoryPhase | null : null)
const title = computed(() => props.item?.title ?? '')
const surfaceTitle = computed(() => props.kind === 'phase' ? 'Phase' : 'Memory')
const dateFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const dateLabel = computed(() => {
  if (memory.value) return dateFormatter.format(new Date(`${memory.value.eventDate}T00:00:00.000Z`))
  if (phase.value) return formatStoryPhaseRangeLabel(phase.value.startDate, phase.value.endDate)
  return ''
})
const durationLabel = computed(() => phase.value
  ? formatStoryPhaseDurationLongLabel(phase.value.startDate, phase.value.endDate ?? todayDate.value)
  : '')
const media = computed(() => props.item?.media ?? [])
const hasMedia = computed(() => media.value.length > 0)
const hasDescription = computed(() => Boolean(props.item?.description?.trim()))
const selectedShareMedia = computed(() => media.value[shareCoverIndex.value] ?? media.value[0] ?? null)
const slideshowItems = computed(() => media.value.map(item => ({ id: item.id, url: item.originalUrl, posterUrl: item.thumbUrl, kind: item.mediaKind, contentType: item.originalContentType, downloadName: item.originalFilename, durationMs: item.durationMs, alt: `${title.value} media` })))
const fileName = computed(() => `${safeDownloadFileName(title.value, 'my-story')}.png`)
const shareExcerpt = computed(() => storyExportExcerpt(props.item?.description, shareIncludeExcerpt.value))
const exportFingerprint = computed(() => JSON.stringify([
  props.item?.id,
  props.item?.updatedAt,
  props.item?.revision,
  selectedShareMedia.value?.id,
  shareCoverMode.value,
  shareExcerpt.value,
  props.categoryLabel,
  props.categoryColor,
  colorMode.value
]))
const { preparing: preparingCard, prepare: prepareCard } = useStoryCardExport({ element: exportCard, fingerprint: exportFingerprint })
const exportBusy = computed(() => preparingCard.value || sharing.value || savingImage.value)
const hasCategory = computed(() => Boolean(props.categoryLabel && props.categoryColor))
const tintedHeaderColor = computed(() => props.categoryColor
  ? `color-mix(in srgb, ${props.categoryColor} var(--story-category-card-tint), var(--mobile-ledger-card))`
  : 'var(--mobile-ledger-card)')
const detailHeaderStyle = computed(() => ({
  '--mobile-ledger-header': hasCategory.value ? tintedHeaderColor.value : 'var(--mobile-ledger-card)',
  '--mobile-ledger-header-solid': hasCategory.value ? tintedHeaderColor.value : 'var(--mobile-ledger-card)',
  '--mobile-ledger-header-text': 'var(--mobile-ledger-heading)',
  '--mobile-ledger-header-muted': 'var(--mobile-ledger-muted)',
  '--mobile-ledger-header-border': 'var(--mobile-surface-boundary)',
  '--mobile-header-top-boundary': 'var(--mobile-surface-boundary)'
}))
const coverModeItems = [
  { label: 'Fill', value: 'fill' as const },
  { label: 'Full image', value: 'full' as const }
]

const native = useNativeCapabilities()
let previousStatusBarBackground: { value: string; priority: string } | null = null
let statusBarOverrideActive = false

function restoreStatusBarSurface() {
  if (!import.meta.client || !statusBarOverrideActive) return
  const root = document.documentElement
  if (previousStatusBarBackground?.value) root.style.setProperty('--mobile-native-status-bar-bg', previousStatusBarBackground.value, previousStatusBarBackground.priority)
  else root.style.removeProperty('--mobile-native-status-bar-bg')
  previousStatusBarBackground = null
  statusBarOverrideActive = false
}

async function syncDetailStatusBar() {
  if (!import.meta.client) return
  if (!open.value) {
    restoreStatusBarSurface()
    await native.syncStatusBarStyle()
    return
  }
  const root = document.documentElement
  if (!statusBarOverrideActive) {
    previousStatusBarBackground = { value: root.style.getPropertyValue('--mobile-native-status-bar-bg'), priority: root.style.getPropertyPriority('--mobile-native-status-bar-bg') }
    statusBarOverrideActive = true
  }
  root.style.setProperty('--mobile-native-status-bar-bg', hasCategory.value ? tintedHeaderColor.value : 'var(--mobile-ledger-card)')
  await native.syncStatusBarStyle()
}

onMounted(() => {
  nativeShareSupported.value = isCapacitorNativeRuntime() || Boolean(
    typeof navigator.share === 'function'
    && navigator.canShare?.({ files: [new File([''], 'share.png', { type: 'image/png' })] })
  )
  void syncDetailStatusBar()
})
watch([open, hasCategory, () => props.categoryColor], () => { void syncDetailStatusBar() }, { flush: 'post' })
watch(slideshowOpen, isOpen => { if (!isOpen && open.value) void syncDetailStatusBar() })
watch(sharePreviewOpen, async (isOpen) => {
  if (!isOpen) return
  shareCoverIndex.value = 0
  shareCoverMode.value = 'fill'
  shareIncludeExcerpt.value = hasDescription.value
  await nextTick()
  void prepareCard().catch(() => undefined)
})
watch(() => props.item?.id, () => {
  sharePreviewOpen.value = false
  slideshowOpen.value = false
})
onBeforeUnmount(() => {
  restoreStatusBarSurface()
  void native.syncStatusBarStyle()
})

async function dispatchHeaderAction(action: 'share' | 'edit' | 'delete') {
  if (pendingHeaderAction.value) return
  pendingHeaderAction.value = action
  actionMenuOpen.value = false
  await nextTick()
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  const pendingAction = pendingHeaderAction.value
  pendingHeaderAction.value = null
  if (pendingAction === 'share') sharePreviewOpen.value = true
  else if (pendingAction === 'edit') emit('edit')
  else if (pendingAction === 'delete') emit('delete')
}

const actionItems = computed(() => {
  const main = [{ label: 'Share card', icon: 'i-lucide-share-2', onSelect: () => { void dispatchHeaderAction('share') } }]
  if (props.readonly) return [main]
  main.push({ label: `Edit ${props.kind}`, icon: 'i-lucide-pencil', onSelect: () => { void dispatchHeaderAction('edit') } })
  return [main, [{ label: `Delete ${props.kind}`, icon: 'i-lucide-trash-2', color: 'error' as const, onSelect: () => { void dispatchHeaderAction('delete') } }]]
})

function openMedia(index: number) {
  slideshowIndex.value = index
  slideshowOpen.value = true
}

function isShareCancellation(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError'
    || error instanceof Error && /cancel|dismiss/i.test(error.message)
}

async function saveCardImage() {
  if (exportBusy.value) return
  savingImage.value = true
  try {
    const blob = await prepareCard()
    await downloadBlob(blob, fileName.value)
    toast.add({ title: 'Download complete', icon: 'i-lucide-check', color: 'success' })
  } catch (error) {
    toast.add({ title: 'Download failed', description: error instanceof Error ? error.message : 'Please try again.', color: 'error' })
  } finally {
    savingImage.value = false
  }
}

async function shareCard() {
  if (exportBusy.value || !nativeShareSupported.value) return
  sharing.value = true
  try {
    const blob = await prepareCard()
    if (isCapacitorNativeRuntime()) {
      const file = await cacheBlobForSharing(blob, fileName.value)
      await Share.share({ title: title.value, dialogTitle: 'Share from My Story', files: [file.uri] })
      return
    }
    const file = new File([blob], fileName.value, { type: 'image/png' })
    await navigator.share({ title: title.value, files: [file] })
  } catch (error) {
    if (!isShareCancellation(error)) toast.add({ title: 'Share failed', description: error instanceof Error ? error.message : 'Please try again.', color: 'error' })
  } finally {
    sharing.value = false
  }
}
</script>

<template>
  <MobileFullscreenSurface v-model:open="open" :title="title || surfaceTitle" header-tone="ledger" header-layout="centered-actions" :header-style="detailHeaderStyle" :footer-visible="false">
    <template #close>
      <UButton class="mobile-icon-button mobile-icon-button--header directional-chevron-button" color="neutral" variant="soft" size="xs" square icon="i-lucide-chevron-left" aria-label="Back to My Story" @click="open = false" />
    </template>
    <template #done>
      <UDropdownMenu v-model:open="actionMenuOpen" :items="actionItems" :content="{ align: 'end', sideOffset: 6 }">
        <UButton class="mobile-icon-button mobile-icon-button--header" color="neutral" variant="soft" size="xs" square icon="i-lucide-ellipsis-vertical" :aria-label="`${surfaceTitle} actions`" />
      </UDropdownMenu>
    </template>
    <template #content-header>
      <section class="border-b border-[color:var(--mobile-ledger-header-border)] bg-[var(--mobile-ledger-header)] px-[max(var(--mobile-page-x),var(--native-safe-area-left))] py-2.5 text-[color:var(--mobile-ledger-header-text)]" :style="detailHeaderStyle">
        <div class="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div class="flex min-w-0 items-center gap-2">
            <UIcon name="i-lucide-calendar-days" class="size-4 shrink-0 text-[color:var(--mobile-ledger-header-muted)]" aria-hidden="true" />
            <div class="flex min-w-0 flex-col gap-1.5">
              <span class="text-xs font-bold leading-none">{{ dateLabel }}</span>
              <span v-if="phase && durationLabel" class="text-[11px] font-medium leading-none text-[color:var(--mobile-ledger-header-muted)]">{{ durationLabel }}</span>
            </div>
          </div>
          <div class="ml-auto flex min-w-0 flex-col items-end gap-1.5 text-right">
            <span class="text-[10px] font-bold uppercase leading-none tracking-wider text-[color:var(--mobile-ledger-header-muted)]">{{ surfaceTitle }}</span>
            <span class="max-w-full text-xs font-bold leading-none text-[color:var(--mobile-ledger-header-text)]">{{ categoryLabel || 'Uncategorized' }}</span>
          </div>
        </div>
      </section>
    </template>

    <div v-if="item" class="mobile-page space-y-5 py-4">
      <MobileStoryDetailGallery v-if="hasMedia" :media="media" :title="title" @activate="openMedia" />
      <section v-if="hasDescription" class="px-1">
        <p class="mobile-section-label px-0 text-left">{{ kind === 'phase' ? 'About this phase' : 'Notes' }}</p>
        <p class="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-[color:var(--mobile-ledger-text)]">{{ item.description }}</p>
      </section>
      <section v-if="!readonly && (!hasDescription || !hasMedia)" class="mobile-story-detail-invitation">
        <div class="min-w-0">
          <h2>{{ !hasDescription && !hasMedia ? `Bring this ${kind} to life` : hasMedia ? 'Add the story behind it' : 'Add photos or videos' }}</h2>
          <p>{{ !hasDescription && !hasMedia ? 'A few details can make it easier to remember later.' : hasMedia ? 'Capture the details you want to remember.' : 'Give this story a visual anchor.' }}</p>
        </div>
        <div class="flex shrink-0 flex-wrap justify-end gap-2">
          <UButton v-if="!hasDescription" color="neutral" variant="soft" size="sm" icon="i-lucide-align-left" @click="emit('edit', 'description')">Add notes</UButton>
          <UButton v-if="!hasMedia" color="neutral" variant="soft" size="sm" icon="i-lucide-images" @click="emit('edit', 'media')">Add media</UButton>
        </div>
      </section>
    </div>

    <MobileBottomSheet v-model:open="sharePreviewOpen" title="Share card" description="Choose how your story will look, then save or share it." :layer="120" roomy-bottom>
      <div class="space-y-4 py-3">
        <StoryShareCardPreview class="story-share-card-mobile-theme">
          <StoryShareCard :kind="kind" :title="title" :date-label="dateLabel" :duration-label="durationLabel" :category-label="categoryLabel" :category-color="categoryColor" :excerpt="shareExcerpt" :cover="selectedShareMedia" :cover-mode="shareCoverMode" />
        </StoryShareCardPreview>
        <section v-if="media.length" class="space-y-2.5">
          <p class="mobile-section-label px-0 text-left">Cover</p>
          <div v-if="media.length > 1" class="flex gap-2 overflow-x-auto pb-1">
            <button v-for="(entry, index) in media" :key="entry.id" type="button" class="relative size-14 shrink-0 overflow-hidden rounded-lg bg-[color:var(--mobile-ledger-field)] ring-offset-2 ring-offset-[color:var(--mobile-ledger-page)]" :class="shareCoverIndex === index ? 'ring-2 ring-primary' : ''" :aria-pressed="shareCoverIndex === index" :aria-label="`Use media ${index + 1} as cover`" @click="shareCoverIndex = index">
              <img :src="entry.thumbUrl" class="size-full object-cover" alt="">
              <UIcon v-if="entry.mediaKind === 'video'" name="i-lucide-play" class="absolute inset-0 m-auto size-4 fill-white text-white drop-shadow" aria-hidden="true" />
            </button>
          </div>
          <MobileSegmentedControl v-model="shareCoverMode" :items="coverModeItems" aria-label="Cover image fit" block compact />
        </section>
        <label v-if="hasDescription" class="mobile-group flex min-h-11 items-center justify-between gap-4 px-3.5 py-2.5 text-sm font-semibold text-[color:var(--mobile-ledger-text)]">
          <span>Include excerpt</span>
          <USwitch v-model="shareIncludeExcerpt" color="primary" aria-label="Include description excerpt" />
        </label>
        <div ref="exportCard" class="story-share-card-mobile-theme pointer-events-none fixed left-[-10000px] top-0 w-[480px]" aria-hidden="true">
          <StoryShareCard :kind="kind" :title="title" :date-label="dateLabel" :duration-label="durationLabel" :category-label="categoryLabel" :category-color="categoryColor" :excerpt="shareExcerpt" :cover="selectedShareMedia" :cover-mode="shareCoverMode" />
        </div>
      </div>
      <template #footer>
        <div class="grid w-full gap-2" :class="nativeShareSupported ? 'grid-cols-2' : 'grid-cols-1'">
          <UButton color="neutral" variant="soft" block icon="i-lucide-download" class="min-h-11 justify-center rounded-full" :loading="savingImage" :disabled="exportBusy && !savingImage" @click="saveCardImage">Save image</UButton>
          <UButton v-if="nativeShareSupported" color="primary" variant="solid" block icon="i-lucide-share-2" class="min-h-11 justify-center rounded-full" :loading="sharing || preparingCard" :disabled="exportBusy && !sharing" @click="shareCard">Share</UButton>
        </div>
      </template>
    </MobileBottomSheet>
  </MobileFullscreenSurface>

  <AppPhotoSlideshowModal v-model:open="slideshowOpen" v-model:index="slideshowIndex" :items="slideshowItems" mobile title="Story media" description="View photos and videos from this story." />
</template>

<style scoped>
.mobile-story-detail-invitation { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px; border-top: 1px solid var(--mobile-ledger-divider); padding: 18px 4px 2px; }
.mobile-story-detail-invitation h2 { color: var(--mobile-ledger-heading); font-size: 15px; font-weight: 750; line-height: 1.25; }
.mobile-story-detail-invitation p { margin-top: 4px; max-width: 34ch; color: var(--mobile-ledger-muted); font-size: 13px; line-height: 1.4; }
.story-share-card-mobile-theme { --story-export-card-bg: var(--mobile-ledger-card); --story-export-heading: var(--mobile-ledger-heading); --story-export-text: var(--mobile-ledger-text); --story-export-muted: var(--mobile-ledger-muted); }
</style>
