<script setup lang="ts">
import { Share } from '@capacitor/share'
import type { StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { renderElementToPngBlob } from '~/utils/exportElementImage'
import { cacheBlobForSharing, safeDownloadFileName } from '~/utils/fileDownload'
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
const sharePreviewOpen = ref(false)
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
const slideshowItems = computed(() => media.value.map(item => ({ id: item.id, url: item.originalUrl, posterUrl: item.thumbUrl, kind: item.mediaKind, contentType: item.originalContentType, downloadName: item.originalFilename, durationMs: item.durationMs, alt: `${title.value} media` })))
const fileName = computed(() => `${safeDownloadFileName(title.value, 'my-story')}.png`)
const exportSurfaceStyle = computed(() => ({
  background: `radial-gradient(130% 120% at 50% 24%, color-mix(in srgb, ${props.categoryColor || 'var(--story-phase-neutral-500)'} 18%, var(--mobile-ledger-card)) 0%, var(--mobile-ledger-card) 72%)`
}))
const actionItems = computed(() => [[
  { label: `Delete ${props.kind}`, icon: 'i-lucide-trash-2', color: 'error' as const, onSelect: () => { actionMenuOpen.value = false; emit('delete') } }
]])

const openMedia = (index: number) => {
  slideshowIndex.value = index
  slideshowOpen.value = true
}

const shareCard = async () => {
  if (!exportCard.value || sharing.value) return
  sharing.value = true
  try {
    const blob = await renderElementToPngBlob(exportCard.value, { pixelRatio: Math.min(3, Math.max(2, window.devicePixelRatio || 1)) })
    if (!blob) throw new Error('The card could not be rendered.')
    if (isCapacitorNativeRuntime()) {
      const file = await cacheBlobForSharing(blob, fileName.value)
      await Share.share({ title: title.value, dialogTitle: 'Share from My Story', files: [file.uri] })
    } else {
      const file = new File([blob], fileName.value, { type: 'image/png' })
      if (!navigator.canShare?.({ files: [file] })) throw new Error('Image sharing is unavailable in this browser.')
      await navigator.share({ title: title.value, files: [file] })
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
  <MobileFullscreenSurface v-model:open="open" :title="surfaceTitle" header-tone="ledger">
    <template #close>
      <UButton class="mobile-icon-button mobile-icon-button--header" color="neutral" variant="soft" size="xs" square icon="i-lucide-chevron-left" aria-label="Back to My Story" @click="open = false" />
    </template>
    <template #done>
      <UButton v-if="!readonly" class="mobile-icon-button mobile-icon-button--header" color="neutral" variant="soft" size="xs" square icon="i-lucide-pencil" :aria-label="`Edit ${kind}`" @click="emit('edit')" />
      <span v-else />
    </template>
    <div v-if="item" class="mobile-page space-y-5 py-5">
      <section>
        <h1 class="text-balance font-display text-[clamp(1.5rem,7vw,2rem)] font-black leading-tight text-[color:var(--mobile-ledger-heading)]">{{ title }}</h1>
        <div class="mt-3 flex flex-col gap-2 text-sm font-semibold text-[color:var(--mobile-ledger-muted)]">
          <span class="inline-flex items-center gap-2"><UIcon name="i-lucide-calendar-days" class="size-4 shrink-0" aria-hidden="true" />{{ dateLabel }}</span>
          <span v-if="phase && durationLabel" class="inline-flex items-center gap-2"><UIcon name="i-lucide-hourglass" class="size-4 shrink-0" aria-hidden="true" />{{ durationLabel }}</span>
          <span v-if="categoryLabel" class="inline-flex items-center gap-2" :style="{ color: categoryColor }">
            <span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: categoryColor }" />{{ categoryLabel }}
          </span>
        </div>
      </section>

      <section v-if="media.length" class="grid grid-cols-2 gap-1.5 overflow-hidden rounded-md">
        <button v-for="(entry, index) in media" :key="entry.id" type="button" class="relative min-h-28 overflow-hidden bg-[color:var(--mobile-ledger-field)]" :class="index === 0 && media.length % 2 === 1 ? 'col-span-2 aspect-[16/9]' : 'aspect-[4/5]'" @click="openMedia(index)">
          <img :src="entry.thumbUrl" class="size-full object-cover" :alt="`${title} media ${index + 1}`" loading="lazy">
          <UIcon v-if="entry.mediaKind === 'video'" name="i-lucide-play" class="absolute inset-0 m-auto size-8 text-white drop-shadow-lg" />
        </button>
      </section>

      <MobileRowGroup v-if="item.description" :label="kind === 'phase' ? 'About this phase' : 'Notes'">
        <p class="whitespace-pre-wrap p-4 text-[15px] leading-relaxed text-[color:var(--mobile-ledger-text)]">{{ item.description }}</p>
      </MobileRowGroup>

      <section v-else class="mobile-group px-4 py-5 text-center">
        <p class="text-sm text-[color:var(--mobile-ledger-muted)]">No description was added.</p>
      </section>
    </div>

    <template #footer>
      <div v-if="item" class="grid gap-2" :class="readonly ? 'grid-cols-1' : 'grid-cols-[minmax(0,1fr)_44px]'">
        <UButton color="primary" variant="solid" icon="i-lucide-share-2" class="min-h-11 justify-center rounded-full" @click="sharePreviewOpen = true">Share</UButton>
        <UDropdownMenu v-if="!readonly" v-model:open="actionMenuOpen" :items="actionItems" :content="{ align: 'end' }">
          <UButton color="neutral" variant="soft" square icon="i-lucide-ellipsis-vertical" class="size-11 rounded-full" :aria-label="`${surfaceTitle} actions`" />
        </UDropdownMenu>
      </div>
    </template>

    <MobileBottomSheet v-model:open="sharePreviewOpen" title="Share card" description="Preview the image before sharing." :layer="120" roomy-bottom>
      <div class="py-3">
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
          <img v-if="media[0]" :src="media[0].thumbUrl" class="mt-4 aspect-video w-full rounded-md object-cover" alt="">
          <p v-if="item?.description" class="mt-4 line-clamp-6 whitespace-pre-wrap text-sm leading-relaxed">{{ item.description }}</p>
        </article>
      </div>
      <template #footer>
        <UButton color="primary" variant="solid" block icon="i-lucide-share-2" class="min-h-11 justify-center rounded-full" :loading="sharing" @click="shareCard">Share image</UButton>
      </template>
    </MobileBottomSheet>
  </MobileFullscreenSurface>

  <AppPhotoSlideshowModal v-model:open="slideshowOpen" v-model:index="slideshowIndex" :items="slideshowItems" mobile title="Story media" description="View photos and videos from this story." />
</template>
