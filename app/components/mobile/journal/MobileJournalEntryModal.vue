<script setup lang="ts">
import type { EditorToolbarItem } from '@nuxt/ui'
import type { DayEntry } from '~~/lib/domain/appData'
import type { MediaKind } from '~~/lib/domain/media'
import { MAX_DAY_MEDIA_ITEMS, formatMediaDuration } from '~~/lib/domain/media'
import type { JournalStatusSelections, JournalTag } from '~~/lib/domain/journal'
import { findJournalStatusOption, getEnabledJournalStatusSeries, resolveJournalTags } from '~~/lib/domain/journal'
import { extForType, MEDIA_UPLOAD_ACCEPT, normalizeMediaFile } from '~/utils/mediaClient'
import { journalSwatchColorValue } from '~/utils/journalUi'

type DayMediaItem = {
  id: string
  mediaKind: MediaKind
  source: 'desktop' | 'phone'
  createdAt: string
  originalContentType: string
  originalUrl: string
  thumbUrl: string
  width: number | null
  height: number | null
  aspectRatio: number | null
  durationMs: number | null
  posterTimeMs: number | null
}

const props = defineProps<{
  open: boolean
  dateKey: string
  entry?: DayEntry
  example?: boolean
  saveEntry: (patch: Partial<DayEntry>) => Promise<void>
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  navigate: [direction: -1 | 1]
  'media-change': [payload: { count: number; firstThumbUrl: string | null; firstThumbKind: MediaKind | null; firstThumbDurationMs: number | null }]
}>()

const { journalStatusSeries, journalTags } = useUserPreferences()
const supabaseUser = useSupabaseUser()
const summary = ref('')
const journalEntry = ref('')
const statusSelections = ref<JournalStatusSelections>({})
const tagIds = ref<string[]>([])
const activeTab = ref<'journal' | 'media'>('journal')
const picker = ref<'status' | 'tags' | null>(null)
const saveState = ref<'saving' | 'failed' | null>(null)
const saveError = ref('')
const mediaItems = ref<DayMediaItem[]>([])
const mediaLoading = ref(false)
const mediaError = ref('')
const uploading = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const slideshowOpen = ref(false)
const slideshowIndex = ref(0)
let autosaveTimer: ReturnType<typeof setTimeout> | null = null
let syncDraft = false
let draftRevision = 0
let savedRevision = 0
let savePromise: Promise<void> | null = null

const authUserId = computed(() => {
  const user = supabaseUser.value as { sub?: string; id?: string } | null
  return user?.sub ?? user?.id ?? null
})
const enabledSeries = computed(() => getEnabledJournalStatusSeries(journalStatusSeries.value))
const resolvedTags = computed(() => resolveJournalTags(journalTags.value, tagIds.value))
const selectedTags = computed(() => tagIds.value.map(id => resolvedTags.value.find(tag => tag.id === id)).filter((tag): tag is JournalTag => Boolean(tag)))
const dateLabel = computed(() => new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${props.dateKey}T12:00:00Z`)))
const canMoveNext = computed(() => props.dateKey < useTodayKeyState().value)
const slideshowItems = computed(() => mediaItems.value.map(item => ({ id: item.id, url: item.originalUrl, posterUrl: item.thumbUrl, kind: item.mediaKind, contentType: item.originalContentType, durationMs: item.durationMs, alt: `Capture from ${dateLabel.value}` })))

const editorToolbarItems = [
  [{ kind: 'undo', icon: 'i-lucide-undo-2' }, { kind: 'redo', icon: 'i-lucide-redo-2' }],
  [{ kind: 'mark', mark: 'bold', icon: 'i-lucide-bold' }, { kind: 'mark', mark: 'italic', icon: 'i-lucide-italic' }],
  [{ kind: 'bulletList', icon: 'i-lucide-list' }, { kind: 'orderedList', icon: 'i-lucide-list-ordered' }, { kind: 'blockquote', icon: 'i-lucide-text-quote' }]
] satisfies EditorToolbarItem[][]

const draftPatch = (): Partial<DayEntry> => ({ text: summary.value, journalEntry: journalEntry.value, statusSelections: { ...statusSelections.value }, tagIds: [...tagIds.value] })

const persistDraft = async () => {
  if (props.example || savedRevision >= draftRevision) return
  if (savePromise) return savePromise
  const revision = draftRevision
  saveState.value = 'saving'
  savePromise = props.saveEntry(draftPatch())
    .then(() => { savedRevision = Math.max(savedRevision, revision); saveState.value = null; saveError.value = '' })
    .catch((cause) => { saveState.value = 'failed'; saveError.value = cause instanceof Error ? cause.message : 'Your changes could not be saved.'; throw cause })
    .finally(() => { savePromise = null })
  try { await savePromise } finally {
    if (savedRevision < draftRevision && saveState.value !== 'failed') void persistDraft()
  }
}
const scheduleSave = () => {
  if (syncDraft || props.example) return
  draftRevision += 1
  if (autosaveTimer) clearTimeout(autosaveTimer)
  autosaveTimer = setTimeout(() => void persistDraft().catch(() => undefined), 650)
}
watch([summary, journalEntry, statusSelections, tagIds], scheduleSave, { deep: true })

const syncFromEntry = async () => {
  syncDraft = true
  summary.value = props.entry?.text ?? ''
  journalEntry.value = props.entry?.journalEntry ?? ''
  statusSelections.value = { ...(props.entry?.statusSelections ?? {}) }
  tagIds.value = [...(props.entry?.tagIds ?? [])]
  activeTab.value = 'journal'
  picker.value = null
  saveState.value = null
  saveError.value = ''
  draftRevision = 0
  savedRevision = 0
  await nextTick()
  syncDraft = false
}
const loadMedia = async () => {
  if (!props.open || props.example) return
  mediaLoading.value = true
  mediaError.value = ''
  try { mediaItems.value = (await $fetch<{ items: DayMediaItem[] }>(`/api/day/${props.dateKey}/media`)).items ?? [] }
  catch (cause) { mediaError.value = cause instanceof Error ? cause.message : 'Could not load captures.' }
  finally { mediaLoading.value = false }
}
watch(() => [props.open, props.dateKey] as const, async ([open]) => { if (open) { await syncFromEntry(); await loadMedia() } }, { immediate: true })

const close = async () => { if (autosaveTimer) clearTimeout(autosaveTimer); await persistDraft().catch(() => undefined); if (saveState.value !== 'failed') emit('update:open', false) }
const done = async () => { if (autosaveTimer) clearTimeout(autosaveTimer); await persistDraft().catch(() => undefined); if (saveState.value !== 'failed') emit('update:open', false) }
const navigate = async (direction: -1 | 1) => { if (direction === 1 && !canMoveNext.value) return; if (autosaveTimer) clearTimeout(autosaveTimer); await persistDraft().catch(() => undefined); if (saveState.value !== 'failed') emit('navigate', direction) }

const emitMediaSummary = () => emit('media-change', { count: mediaItems.value.length, firstThumbUrl: mediaItems.value[0]?.thumbUrl ?? null, firstThumbKind: mediaItems.value[0]?.mediaKind ?? null, firstThumbDurationMs: mediaItems.value[0]?.durationMs ?? null })
const cleanupBlob = async (pathname: string | null | undefined) => { if (!pathname) return; const encoded = pathname.split('/').filter(Boolean).map(encodeURIComponent).join('/'); await $fetch(`/api/media/blob/remove/${encoded}`, { method: 'DELETE' }).catch(() => undefined) }
const uploadFile = async (file: File) => {
  if (!authUserId.value) throw new Error('Uploads are unavailable.')
  const prepared = await normalizeMediaFile(file)
  const mediaId = crypto.randomUUID()
  const prefix = `users/${authUserId.value}/media/${mediaId}`
  const original = new File([prepared.originalFile], `original.${extForType(prepared.originalFile.type || 'image/jpeg')}`, { type: prepared.originalFile.type || 'image/jpeg' })
  const preview = new File([prepared.previewFile], 'thumb.jpg', { type: 'image/jpeg' })
  const uploader = useMultipartUpload('/api/media/blob', { concurrent: prepared.mediaKind === 'video' ? 1 : 2, maxRetry: 3, prefix })
  const [originalResult, thumbResult] = await Promise.all([uploader(original).completed, uploader(preview).completed])
  try {
    mediaItems.value = (await $fetch<{ items: DayMediaItem[] }>(`/api/day/${props.dateKey}/media`, { method: 'POST', body: { mediaId, mediaKind: prepared.mediaKind, originalPathname: originalResult.pathname, thumbPathname: thumbResult.pathname, originalWidth: prepared.originalWidth, originalHeight: prepared.originalHeight, thumbWidth: prepared.previewWidth, thumbHeight: prepared.previewHeight, durationMs: prepared.durationMs, posterTimeMs: prepared.posterTimeMs } })).items ?? []
    emitMediaSummary()
  } catch (cause) { await Promise.all([cleanupBlob(originalResult.pathname), cleanupBlob(thumbResult.pathname)]); throw cause }
}
const handleFiles = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const remaining = Math.max(0, MAX_DAY_MEDIA_ITEMS - mediaItems.value.length)
  const files = Array.from(input.files ?? []).slice(0, remaining)
  input.value = ''
  if (!remaining) return
  uploading.value = true; mediaError.value = ''
  try { for (const file of files) await uploadFile(file) }
  catch (cause) { mediaError.value = cause instanceof Error ? cause.message : 'Could not upload this capture.' }
  finally { uploading.value = false }
}
const removeMedia = async (item: DayMediaItem) => {
  const previous = mediaItems.value
  mediaItems.value = previous.filter(candidate => candidate.id !== item.id); emitMediaSummary()
  try { await $fetch(`/api/day/${props.dateKey}/media/${item.id}`, { method: 'DELETE' }) }
  catch (cause) { mediaItems.value = previous; emitMediaSummary(); mediaError.value = cause instanceof Error ? cause.message : 'Could not remove this capture.' }
}
const openViewer = (index: number) => { slideshowIndex.value = index; slideshowOpen.value = true }
const selectedOption = (seriesId: string) => { const series = enabledSeries.value.find(item => item.id === seriesId); return series ? findJournalStatusOption(series, statusSelections.value[seriesId] ?? '') : null }
</script>

<template>
  <MobileFullscreenModal :open="props.open" :title="dateLabel" description="Journal entry" :dismissible="false" @update:open="value => { if (!value) close() }">
    <template #close>
      <UButton
        icon="i-lucide-x"
        size="sm"
        color="neutral"
        variant="ghost"
        class="size-11 text-[color:var(--mobile-ledger-faint)]"
        aria-label="Close"
        @click="close"
      />
    </template>
    <template #done>
      <div class="flex items-center gap-1">
        <UButton
          icon="i-lucide-chevron-left"
          size="sm"
          color="neutral"
          variant="ghost"
          class="size-11 text-[color:var(--mobile-ledger-faint)]"
          aria-label="Previous day"
          @click="navigate(-1)"
        />
        <UButton
          icon="i-lucide-chevron-right"
          size="sm"
          color="neutral"
          variant="ghost"
          class="size-11 text-[color:var(--mobile-ledger-faint)]"
          :disabled="!canMoveNext"
          aria-label="Next day"
          @click="navigate(1)"
        />
        <UButton size="sm" label="Done" @click="done" />
      </div>
    </template>

    <div v-if="saveState === 'failed'" class="flex items-center gap-3 border-b border-error/20 bg-error/10 px-3.5 py-2 text-xs text-error">
      <UIcon name="i-lucide-cloud-alert" class="size-4 shrink-0" />
      <span class="min-w-0 flex-1">{{ saveError }}</span>
      <UButton
        label="Retry"
        size="xs"
        color="error"
        variant="ghost"
        class="font-extrabold"
        @click="persistDraft().catch(() => undefined)"
      />
    </div>
    <section class="border-b border-[color:var(--mobile-ledger-divider)] bg-[color:var(--mobile-ledger-card)] px-[var(--mobile-page-x)] py-4"><label class="text-[10px] font-extrabold uppercase tracking-[0.15em] text-[color:var(--mobile-ledger-muted)]">Day summary</label><textarea v-model="summary" rows="2" maxlength="500" class="mt-1.5 w-full resize-none bg-transparent font-display text-xl font-bold leading-snug text-[color:var(--mobile-ledger-heading)] outline-none placeholder:text-[color:var(--mobile-ledger-faint)]" placeholder="What mattered today?" /></section>
    <section class="border-b border-[color:var(--mobile-ledger-divider)] bg-[color:var(--mobile-ledger-card)]">
      <button
        type="button"
        class="flex min-h-[54px] w-full items-center gap-2 px-[var(--mobile-page-x)] text-left"
        @click="picker = 'status'"
      >
        <UIcon name="i-lucide-gauge" class="size-4 text-primary" />
        <span class="w-14 text-[10px] font-extrabold uppercase tracking-wide text-[color:var(--mobile-ledger-muted)]">Status</span>
        <div class="flex min-w-0 flex-1 gap-1.5 overflow-hidden">
          <span
            v-for="series in enabledSeries"
            :key="series.id"
            class="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] px-2.5 py-1 text-[11px] font-bold"
          >
            <span
              v-if="selectedOption(series.id)"
              class="size-1.5 rounded-full"
              :style="{ backgroundColor: journalSwatchColorValue(selectedOption(series.id)!.swatch) }"
            />
            {{ series.label }}
            <template v-if="selectedOption(series.id)"> · {{ selectedOption(series.id)!.label }}</template>
            <UIcon v-else name="i-lucide-plus" class="size-3 text-primary" />
          </span>
        </div>
        <UIcon name="i-lucide-chevron-right" class="size-4 text-[color:var(--mobile-ledger-faint)]" />
      </button>
      <button
        type="button"
        class="flex min-h-[54px] w-full items-center gap-2 border-t border-[color:var(--mobile-ledger-divider)] px-[var(--mobile-page-x)] text-left"
        @click="picker = 'tags'"
      >
        <UIcon name="i-lucide-tags" class="size-4 text-primary" />
        <span class="w-14 text-[10px] font-extrabold uppercase tracking-wide text-[color:var(--mobile-ledger-muted)]">Tags</span>
        <div class="flex min-w-0 flex-1 gap-1.5 overflow-hidden">
          <span
            v-for="tag in selectedTags"
            :key="tag.id"
            class="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[color:var(--mobile-ledger-field)] px-2.5 py-1 text-[11px] font-bold"
          >
            <span class="size-1.5 rounded-full" :style="{ backgroundColor: journalSwatchColorValue(tag.swatch) }" />
            {{ tag.label }}
          </span>
          <span v-if="!selectedTags.length" class="inline-flex items-center gap-1 text-xs font-bold text-primary">
            <UIcon name="i-lucide-plus-circle" class="size-4" />
            Add tags
          </span>
        </div>
        <UIcon name="i-lucide-chevron-right" class="size-4 text-[color:var(--mobile-ledger-faint)]" />
      </button>
    </section>
    <div class="sticky top-0 z-10 border-b border-[color:var(--mobile-ledger-divider)] bg-[color:var(--mobile-ledger-page)] px-[var(--mobile-page-x)] py-2">
      <div class="grid grid-cols-2 rounded-xl bg-[color:var(--mobile-ledger-field)] p-1">
        <button
          v-for="tab in ['journal', 'media'] as const"
          :key="tab"
          type="button"
          class="flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-extrabold capitalize text-[color:var(--mobile-ledger-muted)]"
          :class="activeTab === tab ? 'bg-[color:var(--mobile-ledger-card)] text-[color:var(--mobile-ledger-heading)] shadow-sm' : ''"
          :aria-pressed="activeTab === tab"
          @click="activeTab = tab"
        >
          {{ tab }}
          <span v-if="tab === 'media' && mediaItems.length" class="rounded-full bg-primary/10 px-1.5 py-0.5 text-[9px] text-primary">{{ mediaItems.length }}</span>
        </button>
      </div>
    </div>

    <ClientOnly v-if="activeTab === 'journal'"><UEditor v-slot="{ editor }" v-model="journalEntry" content-type="markdown" :editable="!props.example" :placeholder="{ placeholder: 'Write more…', mode: 'firstLine' }" class="min-h-[48dvh] bg-[color:var(--mobile-ledger-card)]" :ui="{ content: 'bg-transparent', base: 'min-h-[42dvh] px-[var(--mobile-page-x)] py-4 text-[15px] leading-7 outline-none' }"><UEditorToolbar :editor="editor" :items="editorToolbarItems" size="sm" variant="ghost" class="sticky top-[57px] z-10 border-b border-[color:var(--mobile-ledger-divider)] bg-[color:var(--mobile-ledger-card)] px-2 py-1" :ui="{ base: 'flex-nowrap overflow-x-auto justify-start gap-1' }" /></UEditor></ClientOnly>
    <section v-else class="min-h-[48dvh] px-[var(--mobile-page-x)] py-4">
      <input ref="fileInput" type="file" class="hidden" multiple :accept="MEDIA_UPLOAD_ACCEPT" @change="handleFiles">
      <div class="mb-3 flex items-center justify-between">
        <h3 class="text-sm font-extrabold text-[color:var(--mobile-ledger-heading)]">Captures</h3>
        <span v-if="uploading" class="inline-flex items-center gap-1.5 text-xs font-bold text-primary" aria-live="polite">
          <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin" />
          Uploading
        </span>
      </div>
      <div v-if="mediaLoading" class="grid grid-cols-3 gap-2">
        <USkeleton v-for="index in 6" :key="index" class="aspect-square rounded-xl" />
      </div>
      <div v-else class="grid grid-cols-3 gap-2">
        <button
          type="button"
          class="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-primary/40 bg-primary/5 text-primary disabled:opacity-40"
          :disabled="uploading || mediaItems.length >= MAX_DAY_MEDIA_ITEMS"
          aria-label="Add capture"
          @click="fileInput?.click()"
        >
          <UIcon name="i-lucide-plus" class="size-5" />
          <span class="text-[10px] font-extrabold">Add</span>
        </button>
        <div v-for="(item, index) in mediaItems" :key="item.id" class="relative aspect-square overflow-hidden rounded-xl bg-black/5">
          <button
            type="button"
            class="h-full w-full"
            :aria-label="`Open capture ${index + 1}`"
            @click="openViewer(index)"
          >
            <img :src="item.thumbUrl" alt="" class="h-full w-full object-cover">
            <span v-if="item.mediaKind === 'video'" class="absolute inset-0 flex items-center justify-center bg-black/15">
              <UIcon name="i-lucide-play" class="size-6 fill-white text-white" />
            </span>
            <span v-if="item.durationMs" class="absolute bottom-1 left-1 rounded bg-black/65 px-1 py-0.5 text-[8px] font-bold text-white">
              {{ formatMediaDuration(item.durationMs) }}
            </span>
          </button>
          <UButton
            icon="i-lucide-x"
            size="xs"
            color="neutral"
            variant="ghost"
            class="absolute right-1 top-1 size-6 rounded-full bg-black/65 p-0 text-white hover:bg-black/75 active:bg-black/80"
            :ui="{ leadingIcon: 'size-3.5' }"
            :aria-label="`Remove capture ${index + 1}`"
            @click.stop="removeMedia(item)"
          />
        </div>
      </div>
      <p v-if="mediaError" class="mt-3 text-sm font-semibold text-error" role="alert">{{ mediaError }}</p>
    </section>
  </MobileFullscreenModal>
  <MobileJournalPickerSheets :picker="picker" :status-selections="statusSelections" :tag-ids="tagIds" @close="picker = null" @update:status-selections="statusSelections = $event" @update:tag-ids="tagIds = $event" />
  <AppPhotoSlideshowModal v-model:open="slideshowOpen" v-model:index="slideshowIndex" :items="slideshowItems" mobile title="Media viewer" description="Review captures for this day." />
</template>
