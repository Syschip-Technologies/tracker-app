<script setup lang="ts">
import { Share } from '@capacitor/share'
import type { StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { formatStoryPhaseDateSummary } from '~/utils/storyPhaseDateDisplay'
import { cacheBlobForSharing, safeDownloadFileName } from '~/utils/fileDownload'
import { renderElementToPngBlob } from '~/utils/exportElementImage'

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
const sharePreviewOpen = ref(false)
const sharing = ref(false)
const slideshowOpen = ref(false)
const slideshowIndex = ref(0)
const exportCard = ref<HTMLElement | null>(null)
const todayDate = computed(() => todayKey())
const memory = computed(() => props.kind === 'memory' ? props.item as StoryEvent | null : null)
const phase = computed(() => props.kind === 'phase' ? props.item as StoryPhase | null : null)
const title = computed(() => props.item?.title ?? (props.kind === 'phase' ? 'Phase' : 'Memory'))
const dateFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const dateLabel = computed(() => {
  if (memory.value) return dateFormatter.format(new Date(`${memory.value.eventDate}T00:00:00.000Z`))
  if (phase.value) return formatStoryPhaseDateSummary(phase.value, todayDate.value).rangeLabel
  return ''
})
const media = computed(() => props.item?.media ?? [])
const slideshowItems = computed(() => media.value.map(item => ({ id: item.id, url: item.originalUrl, posterUrl: item.thumbUrl, kind: item.mediaKind, contentType: item.originalContentType, downloadName: item.originalFilename, durationMs: item.durationMs, alt: `${title.value} media` })))
const fileName = computed(() => `${safeDownloadFileName(title.value, 'my-story')}.png`)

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
  <MobileFullscreenSurface v-model:open="open" :title="title" header-tone="ledger" layer="raised">
    <template #close>
      <UButton class="mobile-icon-button mobile-icon-button--header" color="neutral" variant="soft" size="xs" square icon="i-lucide-chevron-left" aria-label="Back to My Story" @click="open = false" />
    </template>
    <template #done>
      <UButton v-if="!readonly" class="mobile-icon-button mobile-icon-button--header" color="neutral" variant="soft" size="xs" square icon="i-lucide-pencil" :aria-label="`Edit ${kind}`" @click="emit('edit')" />
    </template>

    <div v-if="item" class="mobile-page space-y-5 py-5">
      <section class="space-y-2">
        <div class="flex items-center justify-between gap-3">
          <p class="text-sm font-semibold text-[color:var(--mobile-ledger-muted)]">{{ dateLabel }}</p>
          <span v-if="categoryLabel" class="inline-flex shrink-0 items-center gap-1.5 text-xs font-bold" :style="{ color: categoryColor }">
            <span class="size-2 rounded-full" :style="{ backgroundColor: categoryColor }" />
            {{ categoryLabel }}
          </span>
        </div>
      </section>

      <section v-if="media.length" class="grid grid-cols-2 gap-1.5 overflow-hidden rounded-md">
        <button v-for="(entry, index) in media" :key="entry.id" type="button" class="relative min-h-28 overflow-hidden bg-[color:var(--mobile-ledger-field)]" :class="index === 0 && media.length % 2 === 1 ? 'col-span-2 aspect-[16/9]' : 'aspect-square'" @click="openMedia(index)">
          <img :src="entry.thumbUrl" class="size-full object-cover" :alt="`${title} media ${index + 1}`">
          <UIcon v-if="entry.mediaKind === 'video'" name="i-lucide-play" class="absolute inset-0 m-auto size-8 text-white drop-shadow-lg" />
        </button>
      </section>

      <section v-if="item.description" class="space-y-2">
        <h3 class="text-[11px] font-extrabold uppercase tracking-[0.12em] text-[color:var(--mobile-ledger-muted)]">{{ kind === 'phase' ? 'About' : 'Notes' }}</h3>
        <p class="whitespace-pre-wrap text-[15px] leading-relaxed text-[color:var(--mobile-ledger-text)]">{{ item.description }}</p>
      </section>

      <div class="grid gap-2 pt-1" :class="readonly ? 'grid-cols-1' : 'grid-cols-2'">
        <UButton color="neutral" variant="soft" icon="i-lucide-share-2" class="min-h-11 justify-center rounded-full" @click="sharePreviewOpen = true">Share</UButton>
        <UButton v-if="!readonly" color="error" variant="soft" icon="i-lucide-trash-2" class="min-h-11 justify-center rounded-full" @click="emit('delete')">Delete</UButton>
      </div>
    </div>

    <MobileBottomSheet v-model:open="sharePreviewOpen" title="Share card" description="Preview the image that will be shared." :layer="120">
      <div class="py-3">
        <article ref="exportCard" class="overflow-hidden rounded-md bg-[color:var(--mobile-ledger-card)] p-5 text-[color:var(--mobile-ledger-text)]" :style="{ borderTop: `4px solid ${categoryColor || 'var(--ui-primary)'}` }">
          <p class="text-xs font-bold text-[color:var(--mobile-ledger-muted)]">All My Days · My Story</p>
          <h2 class="mt-3 font-display text-2xl font-black leading-tight text-[color:var(--mobile-ledger-heading)]">{{ title }}</h2>
          <p class="mt-1 text-sm font-semibold text-[color:var(--mobile-ledger-muted)]">{{ dateLabel }}</p>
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
