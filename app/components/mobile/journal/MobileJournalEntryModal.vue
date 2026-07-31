<script setup lang="ts">
import type { EditorToolbarItem } from '@nuxt/ui'
import type { DayEntry } from '~~/lib/domain/appData'
import type { MediaKind } from '~~/lib/domain/media'
import { MAX_DAY_MEDIA_ITEMS, formatMediaDuration } from '~~/lib/domain/media'
import type { JournalStatusSelections, JournalTag } from '~~/lib/domain/journal'
import { findJournalStatusOption, getEnabledJournalStatusSeries, resolveJournalStatusTint, resolveJournalTags } from '~~/lib/domain/journal'
import { extForType, MEDIA_UPLOAD_ACCEPT, normalizeMediaFile } from '~/utils/mediaClient'
import { journalDotStyle, journalSelectedStyle, journalSwatchColorValue } from '~/utils/journalUi'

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

const { journalStatusSeries, journalTags, journalCardTintStatusSeriesId } = useUserPreferences()
const supabaseUser = useSupabaseUser()
const summary = ref('')
const journalEntry = ref('')
const statusSelections = ref<JournalStatusSelections>({})
const tagIds = ref<string[]>([])
const activeTab = ref<'journal' | 'media'>('journal')
const activeStatusSeriesId = ref<string | null>(null)
const tagsPickerOpen = ref(false)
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
const dateValue = computed(() => new Date(`${props.dateKey}T12:00:00Z`))
const weekdayLabel = computed(() => new Intl.DateTimeFormat(undefined, { weekday: 'long', timeZone: 'UTC' }).format(dateValue.value))
const calendarDateLabel = computed(() => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(dateValue.value))
const dateLabel = computed(() => `${weekdayLabel.value}, ${calendarDateLabel.value}`)
const canMoveNext = computed(() => props.dateKey < useTodayKeyState().value)
const slideshowItems = computed(() => mediaItems.value.map(item => ({ id: item.id, url: item.originalUrl, posterUrl: item.thumbUrl, kind: item.mediaKind, contentType: item.originalContentType, durationMs: item.durationMs, alt: `Media from ${dateLabel.value}` })))
const tagControlLabel = computed(() => {
  if (!selectedTags.value.length) {
    return journalTags.value.some(tag => tag.enabled) ? 'Add tags' : 'Create tags'
  }
  const visible = selectedTags.value.slice(0, 2).map(tag => tag.label).join(', ')
  const remaining = selectedTags.value.length - 2
  return remaining > 0 ? `${visible} +${remaining}` : visible
})
const activeStatusSeries = computed(() => (
  enabledSeries.value.find(series => series.id === activeStatusSeriesId.value) ?? null
))
const pageStatusOption = computed(() => resolveJournalStatusTint({
  statusSeries: enabledSeries.value,
  statusSelections: statusSelections.value,
  preferredSeriesId: journalCardTintStatusSeriesId.value
}))
const pageAccentStyle = computed<Record<string, string>>(() => {
  if (!pageStatusOption.value) {
    return { '--mobile-journal-accent-border': 'var(--mobile-ledger-border)' }
  }
  const color = journalSwatchColorValue(pageStatusOption.value.swatch)
  return {
    '--mobile-journal-accent': color,
    '--mobile-journal-accent-border': `color-mix(in srgb, ${color} 42%, var(--mobile-ledger-border))`
  }
})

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
  activeStatusSeriesId.value = null
  tagsPickerOpen.value = false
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
  catch (cause) { mediaError.value = cause instanceof Error ? cause.message : 'Could not load media.' }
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
  catch (cause) { mediaError.value = cause instanceof Error ? cause.message : 'Could not upload this media.' }
  finally { uploading.value = false }
}
const removeMedia = async (item: DayMediaItem) => {
  const previous = mediaItems.value
  mediaItems.value = previous.filter(candidate => candidate.id !== item.id); emitMediaSummary()
  try { await $fetch(`/api/day/${props.dateKey}/media/${item.id}`, { method: 'DELETE' }) }
  catch (cause) { mediaItems.value = previous; emitMediaSummary(); mediaError.value = cause instanceof Error ? cause.message : 'Could not remove this media.' }
}
const openViewer = (index: number) => { slideshowIndex.value = index; slideshowOpen.value = true }
const selectedOption = (seriesId: string) => findJournalStatusOption(
  enabledSeries.value,
  seriesId,
  statusSelections.value[seriesId]
)
const toggleStatusTray = (seriesId: string) => {
  activeStatusSeriesId.value = activeStatusSeriesId.value === seriesId ? null : seriesId
}
const openTagsPicker = () => {
  activeStatusSeriesId.value = null
  tagsPickerOpen.value = true
}
const selectContentTab = (tab: 'journal' | 'media') => {
  activeStatusSeriesId.value = null
  activeTab.value = tab
}
const selectInlineStatus = (seriesId: string, optionId: string) => {
  const next = { ...statusSelections.value }
  if (next[seriesId] === optionId) delete next[seriesId]
  else next[seriesId] = optionId
  statusSelections.value = next
  activeStatusSeriesId.value = null
}
const clearInlineStatus = (seriesId: string) => {
  const next = { ...statusSelections.value }
  delete next[seriesId]
  statusSelections.value = next
  activeStatusSeriesId.value = null
}
</script>

<template>
  <MobileFullscreenModal :open="props.open" :title="dateLabel" description="Edit this day." :dismissible="false" @update:open="value => { if (!value) close() }">
    <template #header>
      <header
        class="grid min-h-[64px] shrink-0 grid-cols-[3.25rem_minmax(0,1fr)_3.25rem] items-center border-b px-2 pt-[var(--native-safe-area-top)] text-[color:var(--mobile-ledger-header-text)] shadow-[0_8px_22px_rgba(15,23,42,0.14)]"
        :style="{ ...pageAccentStyle, background: 'var(--mobile-ledger-header)', borderColor: 'var(--mobile-journal-accent-border, transparent)' }"
      >
        <span aria-hidden="true" />
        <div class="mx-auto flex min-w-0 max-w-full items-center justify-center gap-1">
          <UButton
            icon="i-lucide-chevron-left"
            size="xs"
            color="neutral"
            variant="soft"
            class="shrink-0 justify-center rounded-lg bg-white/10 text-white hover:bg-white/15 active:bg-white/20"
            aria-label="Previous day"
            @click="navigate(-1)"
          />
          <div class="w-[clamp(7rem,34vw,8.5rem)] min-w-0 text-center">
            <p class="truncate text-[10px] font-bold uppercase tracking-[0.14em] text-[color:var(--mobile-ledger-header-muted)]">{{ weekdayLabel }}</p>
            <h2 class="truncate font-display text-[15px] font-extrabold leading-tight text-white">{{ calendarDateLabel }}</h2>
          </div>
          <UButton
            icon="i-lucide-chevron-right"
            size="xs"
            color="neutral"
            variant="soft"
            class="shrink-0 justify-center rounded-lg bg-white/10 text-white hover:bg-white/15 active:bg-white/20 disabled:opacity-35"
            :disabled="!canMoveNext"
            aria-label="Next day"
            @click="navigate(1)"
          />
        </div>
        <UButton
          label="Done"
          size="xs"
          color="primary"
          variant="solid"
          class="h-8 min-w-[2.75rem] justify-self-end justify-center rounded-lg px-2 font-extrabold shadow-sm"
          @click="done"
        />
      </header>
    </template>

    <div class="flex min-h-full flex-col" :style="pageAccentStyle">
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
    <section class="border-b border-[color:var(--mobile-ledger-divider)] bg-[color:var(--mobile-ledger-card)]">
      <div class="bg-[color:var(--mobile-ledger-page)] px-[var(--mobile-page-x)] py-2">
        <div class="flex min-h-9 items-center rounded-xl border border-[color:var(--mobile-journal-accent-border)] bg-[color:var(--mobile-ledger-field)] px-3">
          <h3 class="text-xs font-extrabold text-[color:var(--mobile-ledger-heading)]">Day summary</h3>
        </div>
      </div>
      <textarea
        v-model="summary"
        maxlength="500"
        class="mobile-journal-summary h-[clamp(4.5rem,12dvh,7rem)] w-full resize-none bg-transparent px-[var(--mobile-page-x)] py-3 font-display text-xl font-bold leading-snug text-[color:var(--mobile-ledger-heading)] outline-none"
        placeholder="How was your day?"
      />
    </section>
    <section class="border-b border-[color:var(--mobile-ledger-divider)] bg-[color:var(--mobile-ledger-card)] px-[var(--mobile-page-x)] py-3">
      <div class="flex flex-wrap items-center justify-center gap-2">
        <UButton
          v-for="series in enabledSeries"
          :key="series.id"
          size="sm"
          color="neutral"
          variant="soft"
          class="min-h-9 rounded-full border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] px-3 text-[11px] font-extrabold text-[color:var(--mobile-ledger-heading)] shadow-none transition-[background-color,border-color,color,box-shadow] duration-150"
          :style="selectedOption(series.id) ? journalSelectedStyle(selectedOption(series.id)!.swatch) : undefined"
          :aria-label="selectedOption(series.id) ? `${series.label}: ${selectedOption(series.id)!.label}` : `Choose ${series.label}`"
          :aria-expanded="activeStatusSeriesId === series.id"
          @click="toggleStatusTray(series.id)"
        >
          <span
            v-if="selectedOption(series.id)"
            class="size-3 shrink-0 rounded-full border border-black/10 dark:border-white/15"
            :style="journalDotStyle(selectedOption(series.id)!.swatch)"
          />
          <span>{{ series.label }}</span>
          <span v-if="selectedOption(series.id)" class="font-extrabold">· {{ selectedOption(series.id)!.label }}</span>
          <UIcon v-if="activeStatusSeriesId === series.id" name="i-lucide-chevron-up" class="size-3.5 shrink-0 text-primary" />
          <UIcon v-else-if="!selectedOption(series.id)" name="i-lucide-plus" class="size-3.5 shrink-0 text-primary" />
          <UIcon v-else name="i-lucide-check" class="size-3.5 shrink-0 text-primary" />
        </UButton>
        <UButton
          icon="i-lucide-tags"
          :label="tagControlLabel"
          size="sm"
          color="neutral"
          variant="soft"
          class="min-h-9 max-w-full rounded-full border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] px-3 text-[11px] font-extrabold text-[color:var(--mobile-ledger-heading)] shadow-none"
          :ui="{ label: 'truncate', leadingIcon: 'size-3.5 text-primary' }"
          :aria-label="selectedTags.length ? `Tags: ${selectedTags.map(tag => tag.label).join(', ')}` : tagControlLabel"
          @click="openTagsPicker"
        />
      </div>
      <div v-if="activeStatusSeries" class="mt-3 border-t border-[color:var(--mobile-ledger-divider)] pt-3">
        <div class="grid grid-cols-2 gap-2">
          <button
            v-for="option in activeStatusSeries.options"
            :key="option.id"
            type="button"
            class="flex min-h-10 min-w-0 items-center gap-2 rounded-md border px-3 text-left text-sm font-semibold transition-transform active:scale-[0.98]"
            :class="statusSelections[activeStatusSeries.id] === option.id ? 'text-[color:var(--mobile-ledger-heading)]' : 'border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] text-[color:var(--mobile-ledger-text)]'"
            :style="statusSelections[activeStatusSeries.id] === option.id ? journalSelectedStyle(option.swatch) : undefined"
            :aria-pressed="statusSelections[activeStatusSeries.id] === option.id"
            @click="selectInlineStatus(activeStatusSeries.id, option.id)"
          >
            <span class="size-3 shrink-0 rounded-full border border-black/10 dark:border-white/15" :style="journalDotStyle(option.swatch)" />
            <span class="min-w-0 flex-1 truncate">{{ option.label }}</span>
            <UIcon v-if="statusSelections[activeStatusSeries.id] === option.id" name="i-lucide-check" class="size-4 shrink-0 text-primary" />
          </button>
        </div>
        <div v-if="statusSelections[activeStatusSeries.id]" class="mt-1 flex justify-center">
          <UButton
            label="Clear"
            size="xs"
            color="neutral"
            variant="ghost"
            class="min-h-8 text-[color:var(--mobile-ledger-text)]"
            :aria-label="`Clear ${activeStatusSeries.label}`"
            @click="clearInlineStatus(activeStatusSeries.id)"
          />
        </div>
      </div>
    </section>
    <nav class="sticky top-0 z-10 shrink-0 border-b border-[color:var(--mobile-ledger-divider)] bg-[color:var(--mobile-ledger-page)] px-[var(--mobile-page-x)] py-2" aria-label="Journal entry content">
      <div class="grid grid-cols-2 rounded-xl border border-[color:var(--mobile-journal-accent-border)] bg-[color:var(--mobile-ledger-field)] p-1">
        <button
          v-for="tab in ['journal', 'media'] as const"
          :key="tab"
          type="button"
          class="flex min-h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-extrabold capitalize text-[color:var(--mobile-ledger-text)]"
          :class="activeTab === tab ? 'bg-[color:var(--mobile-ledger-card)] text-[color:var(--mobile-ledger-heading)] shadow-sm' : ''"
          :aria-pressed="activeTab === tab"
          @click="selectContentTab(tab)"
        >
          {{ tab }}
          <span v-if="tab === 'media' && mediaItems.length" class="rounded-full bg-primary/10 px-1.5 py-0.5 text-[9px] text-primary">{{ mediaItems.length }}</span>
        </button>
      </div>
    </nav>

    <ClientOnly v-if="activeTab === 'journal'"><UEditor v-slot="{ editor }" v-model="journalEntry" content-type="markdown" :editable="!props.example" :placeholder="{ placeholder: 'Write more…', mode: 'firstLine' }" class="mobile-journal-editor min-h-[clamp(18rem,46dvh,36rem)] flex-1 bg-[color:var(--mobile-ledger-card)]" :ui="{ content: 'bg-transparent', base: 'min-h-[clamp(15rem,40dvh,32rem)] px-[var(--mobile-page-x)] py-4 text-[15px] leading-7 text-[color:var(--mobile-ledger-text)] outline-none' }"><UEditorToolbar :editor="editor" :items="editorToolbarItems" size="sm" variant="ghost" class="sticky top-[57px] z-10 border-b border-[color:var(--mobile-ledger-divider)] bg-[color:var(--mobile-ledger-card)] px-2 py-1" :ui="{ base: 'flex-nowrap overflow-x-auto justify-center gap-1' }" /></UEditor></ClientOnly>
    <section v-else class="min-h-[clamp(18rem,46dvh,36rem)] flex-1 px-[var(--mobile-page-x)] py-4">
      <input ref="fileInput" type="file" class="hidden" multiple :accept="MEDIA_UPLOAD_ACCEPT" @change="handleFiles">
      <div v-if="uploading" class="mb-3 flex justify-center">
        <span class="inline-flex items-center gap-1.5 text-xs font-bold text-primary" aria-live="polite">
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
          aria-label="Add media"
          @click="fileInput?.click()"
        >
          <UIcon name="i-lucide-plus" class="size-5" />
          <span class="text-[10px] font-extrabold">Add</span>
        </button>
        <div v-for="(item, index) in mediaItems" :key="item.id" class="relative aspect-square overflow-hidden rounded-xl bg-black/5">
          <button
            type="button"
            class="h-full w-full"
            :aria-label="`Open media ${index + 1}`"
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
            :aria-label="`Remove media ${index + 1}`"
            @click.stop="removeMedia(item)"
          />
        </div>
      </div>
      <p v-if="mediaError" class="mt-3 text-sm font-semibold text-error" role="alert">{{ mediaError }}</p>
    </section>
    </div>
  </MobileFullscreenModal>
  <MobileJournalPickerSheets :open="tagsPickerOpen" :tag-ids="tagIds" @close="tagsPickerOpen = false" @update:tag-ids="tagIds = $event" />
  <AppPhotoSlideshowModal v-model:open="slideshowOpen" v-model:index="slideshowIndex" :items="slideshowItems" mobile title="Media viewer" description="Review media for this day." />
</template>
