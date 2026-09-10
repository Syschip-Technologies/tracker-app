<script setup lang="ts">
import { Share } from '@capacitor/share'
import type { StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { renderElementToPngBlob } from '~/utils/exportElementImage'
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
const emit = defineEmits<{ edit: []; delete: [] }>()

const toast = useToast()
const actionMenuOpen = ref(false)
const pendingHeaderAction = ref<'share' | 'edit' | 'delete' | null>(null)
const sharePreviewOpen = ref(false)
const shareCoverIndex = ref(0)
const shareIncludeExcerpt = ref(true)
const webShareSupported = ref(true)
const sharing = ref(false)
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
const selectedShareMedia = computed(() => media.value[shareCoverIndex.value] ?? media.value[0] ?? null)
const slideshowItems = computed(() => media.value.map(item => ({ id: item.id, url: item.originalUrl, posterUrl: item.thumbUrl, kind: item.mediaKind, contentType: item.originalContentType, downloadName: item.originalFilename, durationMs: item.durationMs, alt: `${title.value} media` })))
const fileName = computed(() => `${safeDownloadFileName(title.value, 'my-story')}.png`)
const shareActionLabel = computed(() => webShareSupported.value ? 'Share image' : 'Download image')
const shareActionIcon = computed(() => webShareSupported.value ? 'i-lucide-share-2' : 'i-lucide-download')
const shareExcerpt = computed(() => {
  if (!shareIncludeExcerpt.value) return ''
  const value = props.item?.description?.trim() ?? ''
  if (value.length <= 420) return value
  const clipped = value.slice(0, 420)
  const boundary = clipped.lastIndexOf(' ')
  return `${clipped.slice(0, boundary > 320 ? boundary : 420).trimEnd()}…`
})
const exportSurfaceStyle = computed(() => ({
  background: `radial-gradient(130% 120% at 50% 24%, color-mix(in srgb, ${props.categoryColor || 'var(--story-phase-neutral-500)'} 18%, var(--mobile-ledger-card)) 0%, var(--mobile-ledger-card) 72%)`
}))
const hasCategory = computed(() => Boolean(props.categoryLabel && props.categoryColor))
const tintedHeaderColor = computed(() => props.categoryColor
  ? `color-mix(in srgb, ${props.categoryColor} var(--story-category-card-tint), var(--mobile-ledger-card))`
  : 'var(--mobile-ledger-card)')
const detailHeaderStyle = computed(() => hasCategory.value
  ? {
      '--mobile-ledger-header': tintedHeaderColor.value,
      '--mobile-ledger-header-solid': tintedHeaderColor.value,
      '--mobile-ledger-header-text': 'var(--mobile-ledger-heading)',
      '--mobile-ledger-header-muted': 'var(--mobile-ledger-muted)',
      '--mobile-ledger-header-border': 'var(--mobile-surface-boundary)',
      '--mobile-header-top-boundary': 'var(--mobile-surface-boundary)'
    }
  : {
      '--mobile-ledger-header': 'var(--mobile-ledger-card)',
      '--mobile-ledger-header-solid': 'var(--mobile-ledger-card)',
      '--mobile-ledger-header-text': 'var(--mobile-ledger-heading)',
      '--mobile-ledger-header-muted': 'var(--mobile-ledger-muted)',
      '--mobile-ledger-header-border': 'var(--mobile-surface-boundary)',
      '--mobile-header-top-boundary': 'var(--mobile-surface-boundary)'
    })

const native = useNativeCapabilities()
let previousStatusBarBackground: { value: string; priority: string } | null = null
let statusBarOverrideActive = false

function restoreStatusBarSurface() {
  if (!import.meta.client || !statusBarOverrideActive) return
  const root = document.documentElement
  if (previousStatusBarBackground?.value) {
    root.style.setProperty('--mobile-native-status-bar-bg', previousStatusBarBackground.value, previousStatusBarBackground.priority)
  } else {
    root.style.removeProperty('--mobile-native-status-bar-bg')
  }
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
    previousStatusBarBackground = {
      value: root.style.getPropertyValue('--mobile-native-status-bar-bg'),
      priority: root.style.getPropertyPriority('--mobile-native-status-bar-bg')
    }
    statusBarOverrideActive = true
  }
  root.style.setProperty('--mobile-native-status-bar-bg', hasCategory.value ? tintedHeaderColor.value : 'var(--mobile-ledger-card)')
  await native.syncStatusBarStyle()
}

onMounted(() => {
  webShareSupported.value = isCapacitorNativeRuntime() || typeof navigator.share === 'function'
  void syncDetailStatusBar()
})

watch([open, hasCategory, () => props.categoryColor], () => { void syncDetailStatusBar() }, { flush: 'post' })
onBeforeUnmount(() => {
  restoreStatusBarSurface()
  void native.syncStatusBarStyle()
})

watch(sharePreviewOpen, (isOpen) => {
  if (!isOpen) return
  shareCoverIndex.value = 0
  shareIncludeExcerpt.value = Boolean(props.item?.description?.trim())
})
watch(slideshowOpen, (isOpen) => {
  if (!isOpen && open.value) void syncDetailStatusBar()
})

async function dispatchHeaderAction(action: 'share' | 'edit' | 'delete') {
  if (pendingHeaderAction.value) return
  pendingHeaderAction.value = action
  actionMenuOpen.value = false

  // Let the menu portal release focus before opening the editor or confirmation.
  await nextTick()
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))

  const pendingAction = pendingHeaderAction.value
  pendingHeaderAction.value = null
  if (pendingAction === 'share') sharePreviewOpen.value = true
  else if (pendingAction === 'edit') emit('edit')
  else if (pendingAction === 'delete') emit('delete')
}

const actionItems = computed(() => {
  const main = [
    { label: 'Share card', icon: 'i-lucide-share-2', onSelect: () => { void dispatchHeaderAction('share') } }
  ]
  if (props.readonly) return [main]
  main.push({ label: `Edit ${props.kind}`, icon: 'i-lucide-pencil', onSelect: () => { void dispatchHeaderAction('edit') } })
  return [main, [
    { label: `Delete ${props.kind}`, icon: 'i-lucide-trash-2', color: 'error' as const, onSelect: () => { void dispatchHeaderAction('delete') } }
  ]]
})

const openMedia = (index: number) => {
  slideshowIndex.value = index
  slideshowOpen.value = true
}

async function renderShareCard() {
  if (!exportCard.value) return null
  return renderElementToPngBlob(exportCard.value, { pixelRatio: Math.min(3, Math.max(2, window.devicePixelRatio || 1)) })
}

const shareCard = async () => {
  if (!exportCard.value || sharing.value) return
  sharing.value = true
  try {
    const blob = await renderShareCard()
    if (!blob) throw new Error('The card could not be rendered.')
    if (isCapacitorNativeRuntime()) {
      const file = await cacheBlobForSharing(blob, fileName.value)
      await Share.share({ title: title.value, dialogTitle: 'Share from My Story', files: [file.uri] })
    } else {
      const file = new File([blob], fileName.value, { type: 'image/png' })
      if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: title.value, files: [file] })
      } else {
        await downloadBlob(blob, fileName.value)
        toast.add({ title: 'Download complete', icon: 'i-lucide-check', color: 'success' })
      }
    }
  } catch (error) {
    const canceled = error instanceof DOMException && error.name === 'AbortError'
      || error instanceof Error && /cancel/i.test(error.message)
    if (!canceled) toast.add({ title: 'Share failed', description: error instanceof Error ? error.message : 'Please try again.', color: 'error' })
  } finally {
    sharing.value = false
  }
}
</script>

<template>
  <MobileFullscreenSurface v-model:open="open" :title="title || surfaceTitle" header-tone="ledger" header-layout="centered-actions" :header-style="detailHeaderStyle" :footer-visible="false">
    <template #close>
      <UButton
        class="mobile-icon-button mobile-icon-button--header directional-chevron-button"
        color="neutral"
        variant="soft"
        size="xs"
        square
        icon="i-lucide-chevron-left"
        aria-label="Back to My Story"
        @click="open = false"
      />
    </template>
    <template #done>
      <UDropdownMenu v-model:open="actionMenuOpen" :items="actionItems" :content="{ align: 'end', sideOffset: 6 }">
        <UButton class="mobile-icon-button mobile-icon-button--header" color="neutral" variant="soft" size="xs" square icon="i-lucide-ellipsis-vertical" :aria-label="`${surfaceTitle} actions`" />
      </UDropdownMenu>
    </template>
    <template #content-header>
      <section
        class="border-b border-[color:var(--mobile-ledger-header-border)] bg-[var(--mobile-ledger-header)] px-[max(var(--mobile-page-x),var(--native-safe-area-left))] py-2.5 text-[color:var(--mobile-ledger-header-text)]"
        :style="detailHeaderStyle"
      >
        <div class="flex min-w-0 items-center justify-between gap-4">
          <!-- Left: Icon spanning vertically + Date & Duration stacked -->
          <div class="flex min-w-0 items-center gap-2">
            <UIcon name="i-lucide-calendar-days" class="size-4 shrink-0 text-[color:var(--mobile-ledger-header-muted)]" aria-hidden="true" />
            <div class="flex min-w-0 flex-col gap-1.5">
              <span class="truncate text-xs font-bold leading-none">{{ dateLabel }}</span>
              <span v-if="phase && durationLabel" class="text-[11px] font-medium leading-none text-[color:var(--mobile-ledger-header-muted)]">
                {{ durationLabel }}
              </span>
            </div>
          </div>

          <!-- Right: Kind (Phase/Memory) & Category stacked -->
          <div class="flex shrink-0 flex-col items-end gap-1.5 text-right">
            <span class="text-[10px] font-bold uppercase tracking-wider leading-none text-[color:var(--mobile-ledger-header-muted)]">
              {{ surfaceTitle }}
            </span>
            <span class="truncate text-xs font-bold leading-none text-[color:var(--mobile-ledger-header-text)]">
              {{ categoryLabel || 'Uncategorized' }}
            </span>
          </div>
        </div>
      </section>
    </template>
    <div v-if="item" class="mobile-page space-y-5 py-4">
      <MobileStoryDetailGallery v-if="media.length" :media="media" :title="title" @activate="openMedia" />

      <section v-if="item.description?.trim()" class="px-1">
        <p class="mobile-section-label px-0 text-left">{{ kind === 'phase' ? 'About this phase' : 'Notes' }}</p>
        <p class="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed text-[color:var(--mobile-ledger-text)]">{{ item.description }}</p>
      </section>
    </div>

    <MobileBottomSheet v-model:open="sharePreviewOpen" title="Share card" description="Preview the image before sharing." :layer="120" roomy-bottom>
      <div class="space-y-4 py-3">
        <section v-if="media.length > 1" class="space-y-2">
          <p class="mobile-section-label px-0 text-left">Cover</p>
          <div class="flex gap-2 overflow-x-auto pb-1">
            <button
              v-for="(entry, index) in media"
              :key="entry.id"
              type="button"
              class="relative size-14 shrink-0 overflow-hidden rounded-lg bg-[color:var(--mobile-ledger-field)] ring-offset-2 ring-offset-[color:var(--mobile-ledger-page)]"
              :class="shareCoverIndex === index ? 'ring-2 ring-primary' : ''"
              :aria-pressed="shareCoverIndex === index"
              :aria-label="`Use media ${index + 1} as cover`"
              @click="shareCoverIndex = index"
            >
              <img :src="entry.thumbUrl" class="size-full object-cover" alt="">
              <UIcon v-if="entry.mediaKind === 'video'" name="i-lucide-play" class="absolute inset-0 m-auto size-4 fill-white text-white drop-shadow" aria-hidden="true" />
            </button>
          </div>
        </section>

        <label v-if="item?.description" class="mobile-group flex min-h-11 items-center justify-between gap-4 px-3.5 py-2.5 text-sm font-semibold text-[color:var(--mobile-ledger-text)]">
          <span>Include excerpt</span>
          <USwitch v-model="shareIncludeExcerpt" color="primary" aria-label="Include description excerpt" />
        </label>

        <article ref="exportCard" class="overflow-hidden rounded-[var(--mobile-surface-radius)] border border-[color:var(--mobile-ledger-border)] p-5 text-[color:var(--mobile-ledger-text)] shadow-[var(--mobile-ledger-shadow)]" :style="exportSurfaceStyle">
          <div class="flex items-center gap-2 text-xs font-bold text-[color:var(--mobile-ledger-muted)]">
            <UIcon name="ri:signpost-line" class="size-4" aria-hidden="true" />
            <span>All My Days · My Story</span>
          </div>
          <h2 class="mt-3 text-balance font-display text-2xl font-black leading-tight text-[color:var(--mobile-ledger-heading)]">{{ title }}</h2>
          <div class="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-[color:var(--mobile-ledger-muted)]">
            <span>{{ dateLabel }}</span>
            <span v-if="categoryLabel" class="inline-flex items-center gap-1.5" :style="{ color: categoryColor }"><span class="size-2 rounded-full" :style="{ backgroundColor: categoryColor }" />{{ categoryLabel }}</span>
          </div>
          <img v-if="selectedShareMedia" :src="selectedShareMedia.thumbUrl" class="mt-4 aspect-video w-full rounded-md bg-[color:var(--mobile-ledger-field)] object-contain" alt="">
          <p v-if="shareExcerpt" class="mt-4 whitespace-pre-wrap text-sm leading-relaxed">{{ shareExcerpt }}</p>
        </article>
      </div>
      <template #footer>
        <UButton color="primary" variant="solid" block :icon="shareActionIcon" class="min-h-11 justify-center rounded-full" :loading="sharing" @click="shareCard">{{ shareActionLabel }}</UButton>
      </template>
    </MobileBottomSheet>
  </MobileFullscreenSurface>

  <AppPhotoSlideshowModal v-model:open="slideshowOpen" v-model:index="slideshowIndex" :items="slideshowItems" mobile title="Story media" description="View photos and videos from this story." />
</template>
