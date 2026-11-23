<!--
  Invariants:
  Header shows the type label (Memory / Life Phase); the item title is a centered body h1 that wraps freely. A context band holds period, duration (phases only) and category ("Uncategorized" fallback).
  Categorized items extend the category color through header and status bar; the previous status-bar color is saved and restored on close/unmount.
  Share card, Edit and Delete live in the overflow menu; menu actions wait for the dropdown to close plus one frame, and a pending action blocks repeats.
  Media gallery (four first, then View more/less) is MobileStoryDetailGallery. Sparse editable records offer Add notes/media prompts that scroll to the editor without opening keyboard or picker (MobileStoryEditor); dismissing persists on the record as detailPromptDismissed. Examples are made read-only by MobileStoryView.
  Share opens a preview-first raised page with one scrolling body and equal-height Save and Share actions.
-->
<script setup lang="ts">
import { Share } from '@capacitor/share'
import type { StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { formatStoryDate } from '~~/lib/domain/storyDates'
import { storyExportExcerpt, type StoryExportCoverMode, type StoryExportNoteSize } from '~~/lib/domain/storyExport'
import type { MobileStoryEditorFocusTarget } from '~/types/mobileStory'
import { cacheBlobForSharing, downloadBlob, safeDownloadFileName } from '~/utils/fileDownload'
import { formatStoryPhaseDurationLongLabel, formatStoryPhaseRangeLabel, hasExactStoryPhaseDuration } from '~/utils/storyPhaseDateDisplay'

const mediaUrl = useMediaUrl()

const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{
  kind: 'memory' | 'phase'
  item: StoryEvent | StoryPhase | null
  categoryLabel?: string | null
  categoryColor?: string
  readonly?: boolean
  example?: boolean
  dismissingDetailPrompt?: boolean
}>()
const emit = defineEmits<{ edit: [target?: MobileStoryEditorFocusTarget]; delete: []; dismissDetailPrompt: []; create: []; dismissExample: []; 'after:leave': [] }>()

const toast = useToast()
const downloadConfirmation = ref<{ show: () => void } | null>(null)
const authUser = useSupabaseUser()
const authUserId = computed(() => {
  const user = authUser.value as { id?: string; sub?: string } | null
  return user?.id ?? user?.sub ?? ''
})
const colorMode = useColorMode()
const actionMenuOpen = ref(false)
const pendingHeaderAction = ref<'share' | 'edit' | 'delete' | null>(null)
const sharePreviewOpen = ref(false)
const shareCoverIndex = ref(0)
const shareCoverMode = ref<StoryExportCoverMode>('fill')
const shareIncludeExcerpt = ref(true)
const shareExcerptDraft = ref('')
const shareNoteSize = ref<StoryExportNoteSize>('small')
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
const surfaceTitle = computed(() => props.kind === 'phase' ? 'Life Phase' : 'Memory')
const dateLabel = computed(() => {
  if (memory.value) return formatStoryDate({ date: memory.value.eventDate, precision: memory.value.eventDatePrecision })
  if (phase.value) return formatStoryPhaseRangeLabel(phase.value.startDate, phase.value.endDate, phase.value)
  return ''
})
const durationLabel = computed(() => phase.value
  && hasExactStoryPhaseDuration(phase.value)
  ? formatStoryPhaseDurationLongLabel(phase.value.startDate, phase.value.endDate ?? todayDate.value)
  : '')
const media = computed(() => props.item?.media ?? [])
const hasMedia = computed(() => media.value.length > 0)
const hasDescription = computed(() => Boolean(props.item?.description?.trim()))
const selectedShareMedia = computed(() => media.value[shareCoverIndex.value] ?? media.value[0] ?? null)
const slideshowItems = computed(() => media.value.map(item => ({ id: item.id, url: item.originalUrl, posterUrl: item.thumbUrl, kind: item.mediaKind, contentType: item.originalContentType, downloadName: item.originalFilename, durationMs: item.durationMs, alt: `${title.value} media` })))
const fileName = computed(() => `${safeDownloadFileName(title.value, 'my-story')}.png`)
const shareExcerpt = computed(() => shareIncludeExcerpt.value ? shareExcerptDraft.value.trim() : '')
const exportFingerprint = computed(() => JSON.stringify([
  props.item?.id,
  props.item?.updatedAt,
  props.item?.revision,
  selectedShareMedia.value?.id,
  shareCoverMode.value,
  shareExcerpt.value,
  shareNoteSize.value,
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
  { label: 'Crop', value: 'fill' as const },
  { label: 'Stretch', value: 'full' as const },
  { label: 'No image', value: 'hidden' as const }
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
  shareExcerptDraft.value = storyExportExcerpt(props.item?.description, true)
  shareNoteSize.value = 'small'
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
  main.push({ label: `Edit ${props.kind}`, icon: 'i-lucide-square-pen', onSelect: () => { void dispatchHeaderAction('edit') } })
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
    if ((await downloadBlob(blob, fileName.value)).destination !== 'cancelled') downloadConfirmation.value?.show()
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
      const file = await cacheBlobForSharing(blob, fileName.value, authUserId.value)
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
  <MobileFullscreenSurface v-model:open="open" :title="surfaceTitle" header-tone="ledger" header-layout="centered-actions" :header-style="detailHeaderStyle" :footer-visible="false" @after:leave="emit('after:leave')">
    <template #leading>
      <UButton class="mobile-icon-button mobile-icon-button--header directional-chevron-button" color="neutral" variant="soft" square icon="i-lucide-chevron-left" aria-label="Back to My Story" @click="open = false" />
    </template>
    <template #done>
      <UDropdownMenu v-model:open="actionMenuOpen" :items="actionItems" :content="{ align: 'end', sideOffset: 6 }">
        <UButton class="mobile-icon-button mobile-icon-button--header" color="neutral" variant="soft" size="xs" square icon="i-lucide-ellipsis-vertical" :aria-label="`${surfaceTitle} actions`" />
      </UDropdownMenu>
    </template>

    <div v-if="item" class="mobile-page space-y-4 py-4">
      <MobileExampleGuide
        v-if="example"
        :label="kind === 'memory' ? 'Example memory' : 'Example phase'"
        :description="kind === 'memory' ? 'A dated moment with photos and notes.' : 'A chapter spanning part of your life.'"
        :action-label="kind === 'memory' ? 'Add memory' : 'Add phase'"
        placement="standalone"
        dismissible
        @create="emit('create')"
        @dismiss="emit('dismissExample')"
      />
      <!-- Story Title & Metadata Banner in Body -->
      <section class="space-y-3">
        <h1 class="px-1 text-center text-lg font-bold tracking-tight text-[color:var(--mobile-ledger-heading)] text-balance [overflow-wrap:anywhere]">
          {{ title }}
        </h1>

        <!-- Secondary detail header -->
        <div class="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-card border border-[color:var(--mobile-ledger-border)] bg-[var(--mobile-ledger-header)] px-3.5 py-2.5 text-[color:var(--mobile-ledger-header-text)] shadow-[var(--mobile-ledger-shadow)]" :style="detailHeaderStyle">
          <div class="flex min-w-0 items-center gap-2.5">
            <UIcon name="i-lucide-calendar-days" class="size-4 shrink-0 text-[color:var(--mobile-ledger-header-muted)]" aria-hidden="true" />
            <div class="flex min-w-0 flex-col gap-0.5">
              <span class="font-display text-xs font-bold leading-snug">{{ dateLabel }}</span>
              <span v-if="phase && durationLabel" class="text-caption font-medium leading-none text-[color:var(--mobile-ledger-header-muted)]">{{ durationLabel }}</span>
            </div>
          </div>
          <div class="ml-auto flex min-w-0 items-center text-right">
            <span class="max-w-full text-xs font-bold leading-snug text-[color:var(--mobile-ledger-header-text)]">{{ categoryLabel || 'Uncategorized' }}</span>
          </div>
        </div>
      </section>

      <MobileStoryDetailGallery v-if="hasMedia" :media="media" :title="title" @activate="openMedia" />
      <section v-if="hasDescription" class="min-w-0 overflow-hidden rounded-card border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] p-3.5 shadow-[var(--mobile-ledger-shadow)]">
        <p class="mobile-section-label !mb-0">Notes</p>
        <p class="mt-1.5 max-w-full whitespace-pre-wrap break-words text-sm leading-relaxed text-[color:var(--mobile-ledger-text)] [overflow-wrap:anywhere]">{{ item.description }}</p>
      </section>

      <!-- Subtle CTA when both notes and media are empty -->
      <template v-if="!readonly && !hasDescription && !hasMedia && !item.detailPromptDismissed && !dismissingDetailPrompt">
        <div class="py-1">
          <hr class="border-t border-[color:var(--mobile-ledger-border)]" aria-hidden="true">
        </div>

        <section class="relative rounded-card border-2 border-dashed border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] p-4 text-center">
          <UButton
            color="neutral"
            variant="ghost"
            square
            icon="i-lucide-x"
            class="mobile-icon-button mobile-icon-button--plain absolute right-2.5 top-2.5"
            :aria-label="`Dismiss suggestions for this ${kind}`"
            @click="emit('dismissDetailPrompt')"
          />
          <p class="px-7 text-xs font-medium text-[color:var(--mobile-ledger-muted)]">
            Add photos, videos, or notes to bring this {{ kind === 'phase' ? 'phase' : 'memory' }} to life.
          </p>
          <div class="mt-3 flex items-center justify-center gap-2.5">
            <AppButton
              tone="secondary"
              size="sm"
              icon="i-lucide-plus"
              @click="emit('edit', 'media')"
            >
              Add media
            </AppButton>
            <AppButton
              tone="secondary"
              size="sm"
              icon="i-lucide-plus"
              @click="emit('edit', 'description')"
            >
              Add notes
            </AppButton>
          </div>
        </section>
      </template>
    </div>

    <MobileFullscreenSurface
      v-model:open="sharePreviewOpen"
      title="Share card"
      header-tone="ledger"
      header-layout="centered-actions"
      :header-style="detailHeaderStyle"
      layer="raised"
    >
      <template #leading>
        <UButton class="mobile-icon-button mobile-icon-button--header directional-chevron-button" color="neutral" variant="soft" square icon="i-lucide-chevron-left" aria-label="Back to story details" @click="sharePreviewOpen = false" />
      </template>

      <div class="mobile-page mx-auto w-full max-w-lg space-y-4 py-4">
        <StoryShareCardPreview class="story-share-card-mobile-theme">
          <StoryShareCard preview :kind="kind" :title="title" :date-label="dateLabel" :duration-label="durationLabel" :category-label="categoryLabel" :category-color="categoryColor" :excerpt="shareExcerpt" :cover="selectedShareMedia" :cover-mode="shareCoverMode" :note-size="shareNoteSize" />
        </StoryShareCardPreview>

        <div v-if="media.length || hasDescription" class="py-1">
          <hr class="border-t border-[color:var(--mobile-ledger-border)]" aria-hidden="true">
        </div>

        <section v-if="media.length || hasDescription" class="space-y-3">
          <p class="mobile-section-label px-0 text-center">Card options</p>

          <div v-if="media.length" class="space-y-2.5">
            <p class="text-xs font-semibold text-[color:var(--mobile-ledger-muted)]">Cover image</p>
            <div v-if="media.length > 1" class="flex gap-2 overflow-x-auto p-1">
              <button v-for="(entry, index) in media" :key="entry.id" type="button" class="relative size-14 shrink-0 overflow-hidden rounded-lg bg-[color:var(--mobile-ledger-field)] ring-offset-2 ring-offset-[color:var(--mobile-ledger-page)]" :class="shareCoverIndex === index ? 'ring-2 ring-primary' : ''" :aria-pressed="shareCoverIndex === index" :aria-label="`Use media ${index + 1} as cover`" @click="shareCoverIndex = index">
                <img :src="mediaUrl(entry.thumbUrl)" class="size-full object-cover" alt="">
                <UIcon v-if="entry.mediaKind === 'video'" name="i-lucide-play" class="absolute inset-0 m-auto size-4 fill-white text-white drop-shadow" aria-hidden="true" />
              </button>
            </div>
            <MobileSegmentedControl v-model="shareCoverMode" :items="coverModeItems" aria-label="Cover image fit" block compact />
          </div>

          <StoryShareNotesControl
            v-if="hasDescription"
            v-model:enabled="shareIncludeExcerpt"
            v-model:excerpt="shareExcerptDraft"
            v-model:size="shareNoteSize"
            :source="item?.description"
            mobile
          />
        </section>

        <div ref="exportCard" class="story-share-card-mobile-theme pointer-events-none fixed left-[-10000px] top-0 w-[480px]" aria-hidden="true">
          <StoryShareCard :kind="kind" :title="title" :date-label="dateLabel" :duration-label="durationLabel" :category-label="categoryLabel" :category-color="categoryColor" :excerpt="shareExcerpt" :cover="selectedShareMedia" :cover-mode="shareCoverMode" :note-size="shareNoteSize" />
        </div>
      </div>
      <template #footer>
        <div class="grid w-full gap-2" :class="nativeShareSupported ? 'grid-cols-2' : 'grid-cols-1'">
          <UButton
            :color="nativeShareSupported ? 'neutral' : 'primary'"
            :variant="nativeShareSupported ? 'soft' : 'solid'"
            block
            icon="i-lucide-download"
            class="min-h-11 justify-center rounded-full font-bold"
            :loading="savingImage"
            :disabled="exportBusy && !savingImage"
            @click="saveCardImage"
          >
            Save image
          </UButton>
          <UButton
            v-if="nativeShareSupported"
            color="primary"
            variant="solid"
            block
            icon="i-lucide-share-2"
            class="min-h-11 justify-center rounded-full font-bold"
            :loading="sharing || preparingCard"
            :disabled="exportBusy && !sharing"
            @click="shareCard"
          >
            Share
          </UButton>
        </div>
      </template>
    </MobileFullscreenSurface>
  </MobileFullscreenSurface>

  <AppPhotoSlideshowModal v-model:open="slideshowOpen" v-model:index="slideshowIndex" :items="slideshowItems" mobile title="Story media" description="View photos and videos from this story." />
  <MobileDownloadConfirmation ref="downloadConfirmation" />
</template>

<style scoped>
.story-share-card-mobile-theme { --story-export-card-bg: var(--mobile-ledger-card); --story-export-heading: var(--mobile-ledger-heading); --story-export-text: var(--mobile-ledger-text); --story-export-muted: var(--mobile-ledger-muted); }
</style>
