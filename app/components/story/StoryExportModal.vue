<script setup lang="ts">
import type { StoryEvent, StoryPhase } from '~~/lib/domain/story'
import { formatStoryDate } from '~~/lib/domain/storyDates'
import { storyExportExcerpt, type StoryExportCoverMode, type StoryExportNoteSize } from '~~/lib/domain/storyExport'
import { downloadBlob, safeDownloadFileName } from '~/utils/fileDownload'
import { formatStoryPhaseDurationLongLabel, formatStoryPhaseRangeLabel, hasExactStoryPhaseDuration } from '~/utils/storyPhaseDateDisplay'

const open = defineModel<boolean>('open', { default: false })
const props = defineProps<{
  kind: 'memory' | 'phase'
  item: StoryEvent | StoryPhase
  categoryLabel?: string | null
  categoryColor?: string
}>()

const toast = useToast()
const colorMode = useColorMode()
const coverIndex = ref(0)
const coverMode = ref<StoryExportCoverMode>('fill')
const includeExcerpt = ref(true)
const excerptDraft = ref('')
const noteSize = ref<StoryExportNoteSize>('small')
const exportCard = ref<HTMLElement | null>(null)
const downloading = ref(false)
const media = computed(() => props.item.media ?? [])
const selectedCover = computed(() => media.value[coverIndex.value] ?? media.value[0] ?? null)
const dateLabel = computed(() => {
  if (props.kind === 'memory') {
    const memory = props.item as StoryEvent
    return formatStoryDate({ date: memory.eventDate, precision: memory.eventDatePrecision })
  }
  const phase = props.item as StoryPhase
  return formatStoryPhaseRangeLabel(phase.startDate, phase.endDate, phase)
})
const durationLabel = computed(() => {
  if (props.kind !== 'phase') return ''
  const phase = props.item as StoryPhase
  return hasExactStoryPhaseDuration(phase)
    ? formatStoryPhaseDurationLongLabel(phase.startDate, phase.endDate ?? todayKey())
    : ''
})
const excerpt = computed(() => includeExcerpt.value ? excerptDraft.value.trim() : '')
const fileName = computed(() => `${safeDownloadFileName(props.item.title, 'my-story')}.png`)
const fingerprint = computed(() => JSON.stringify([
  props.item.id,
  props.item.updatedAt,
  props.item.revision,
  selectedCover.value?.id,
  coverMode.value,
  excerpt.value,
  noteSize.value,
  props.categoryLabel,
  props.categoryColor,
  colorMode.value
]))
const { preparing, prepare } = useStoryCardExport({ element: exportCard, fingerprint })

watch(open, async (isOpen) => {
  if (!isOpen) return
  coverIndex.value = 0
  coverMode.value = 'fill'
  includeExcerpt.value = Boolean(props.item.description?.trim())
  excerptDraft.value = storyExportExcerpt(props.item.description, true)
  noteSize.value = 'small'
  await nextTick()
  void prepare().catch(() => undefined)
})

async function download() {
  if (downloading.value || preparing.value) return
  downloading.value = true
  try {
    await downloadBlob(await prepare(), fileName.value)
    toast.add({ title: 'Download complete', icon: 'i-lucide-check', color: 'success' })
    open.value = false
  } catch (error) {
    toast.add({ title: 'Download failed', description: error instanceof Error ? error.message : 'Please try again.', color: 'error' })
  } finally {
    downloading.value = false
  }
}
</script>

<template>
  <UModal v-model:open="open" title="Download story card" :ui="{ content: 'max-h-[min(90dvh,52rem)] sm:max-w-xl', body: 'min-h-0 space-y-5 overflow-y-auto' }">
    <template #body>
      <div class="border-b border-default/40 pb-5">
        <StoryShareCardPreview class="mx-auto w-full max-w-[480px]">
          <StoryShareCard preview :kind="kind" :title="item.title" :date-label="dateLabel" :duration-label="durationLabel" :category-label="categoryLabel" :category-color="categoryColor" :excerpt="excerpt" :cover="selectedCover" :cover="selectedCover" :cover-mode="coverMode" :note-size="noteSize" />
        </StoryShareCardPreview>
      </div>

      <div v-if="media.length" class="space-y-3">
        <div v-if="media.length > 1" class="flex gap-2 overflow-x-auto p-1">
          <button v-for="(entry, index) in media" :key="entry.id" type="button" class="relative size-14 shrink-0 overflow-hidden rounded-md bg-muted ring-offset-2 ring-offset-default" :class="coverIndex === index ? 'ring-2 ring-primary' : ''" :aria-pressed="coverIndex === index" :aria-label="`Use media ${index + 1} as cover`" @click="coverIndex = index">
            <img :src="entry.thumbUrl" class="size-full object-cover" alt="">
            <UIcon v-if="entry.mediaKind === 'video'" name="i-lucide-play" class="absolute inset-0 m-auto size-4 fill-white text-white drop-shadow" aria-hidden="true" />
          </button>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <span class="text-sm font-semibold text-default">Cover layout</span>
          <div class="inline-flex rounded-lg bg-elevated p-1">
            <UButton color="neutral" :variant="coverMode === 'fill' ? 'soft' : 'ghost'" size="sm" @click="coverMode = 'fill'">Crop</UButton>
            <UButton color="neutral" :variant="coverMode === 'full' ? 'soft' : 'ghost'" size="sm" @click="coverMode = 'full'">Stretch</UButton>
          </div>
        </div>
        <p class="text-xs text-muted">{{ coverMode === 'fill' ? 'Fills the frame and may crop the image edges.' : 'Keeps the whole image inside a bounded frame.' }}</p>
      </div>

      <StoryShareNotesControl
        v-if="item.description"
        v-model:enabled="includeExcerpt"
        v-model:excerpt="excerptDraft"
        v-model:size="noteSize"
        :source="item.description"
      />

      <div ref="exportCard" class="pointer-events-none fixed left-[-10000px] top-0 w-[480px]" aria-hidden="true">
        <StoryShareCard :kind="kind" :title="item.title" :date-label="dateLabel" :duration-label="durationLabel" :category-label="categoryLabel" :category-color="categoryColor" :excerpt="excerpt" :cover="selectedCover" :cover-mode="coverMode" :note-size="noteSize" />
      </div>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" @click="open = false">Cancel</UButton>
        <UButton color="primary" icon="i-lucide-download" :loading="downloading || preparing" @click="download">Download image</UButton>
      </div>
    </template>
  </UModal>
</template>
