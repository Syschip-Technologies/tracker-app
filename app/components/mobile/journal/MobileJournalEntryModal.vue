<!--
  Invariants:
  T0051 archive (trial ended, no purchase): readOnly covers examples and the archive; editing, uploads and reordering stop, a one-line notice opens the Pro offer, and removing media stays available.
  Owns the header-only drawer/page gesture (journal content never expands or collapses the drawer).
  Autosave is revisioned: one save in flight, a follow-up save if edits arrived meanwhile; syncDraft from the stored entry never triggers a save, except for text handed over unsaved from Today (baseEntry). Saves carry only the fields changed since the confirmed baseline, which moves only by what a successful save sent (T0056). prepareForDateChange refuses while an upload runs, flushes the draft first and blocks if that save failed.
  Writing font/size apply to the whole entry: 10-24px, default 16px, mobile line height 1.5; padding after the document (incl. safe area) and the editor scroll inset keep the active line above the lower edge. Font menu is the fixed JOURNAL_FONT_OPTIONS list; triggers size from their longest label.
  The formatting bar (incl. font and size) is one horizontally touch-scrollable row with a transient scrollbar; never split it vertically. Portaled controls layer above the journal surface.
-->
<script setup lang="ts">
import { appIcons } from '~/utils/appIcons'
import type { EditorToolbarItem } from '@nuxt/ui'
import type { DayEntry } from '~~/lib/domain/appData'
import type { ExampleMedia } from '~~/lib/domain/firstLoadExamples'
import type { MediaKind, MediaOriginalNormalization } from '~~/lib/domain/media'
import { MAX_DAY_MEDIA_ITEMS, MediaSizeLimitError, formatMediaDuration } from '~~/lib/domain/media'
import type { JournalDayFieldPatch, JournalDayFields, JournalStatusSelections, JournalTag } from '~~/lib/domain/journal'
import {
  changedJournalDayFields, findJournalStatusOption, getEnabledJournalStatusSeries, journalDayFields, resolveJournalTags,
  semanticJournalPlainText
} from '~~/lib/domain/journal'
import { createJournalSaveTracker } from '~/utils/journalSaveTracker'
import {
  readJournalDraft, removeJournalDraft, restoreJournalDraft, settleJournalDraft, writeJournalDraft,
  type JournalDraftWriteResult, type StoredJournalDraft
} from '~/utils/journalDraftStore'
import { useToast } from '@nuxt/ui/composables/useToast'
import type { JournalFont, JournalFontSize } from '~~/lib/domain/userPreferences'
import { extForType, MEDIA_UPLOAD_ACCEPT, normalizeMediaFile } from '~/utils/mediaClient'
import { chooseAndroidMediaFiles, usesAndroidNativeMediaPicker } from '~/utils/nativeMediaPicker'
import { formatCalendarDateLabel } from '~/utils/dates'
import { JOURNAL_EDITOR_STARTER_KIT } from '~/utils/journalEditor'
import { journalFontFamily } from '~/utils/journalTypography'
import type { MobileJournalEntryPresentation, MobileJournalEntryTab } from '~/types/mobileJournal'
import type { MediaUploadProgress as MediaUploadProgressState } from '~/types/mediaUpload'

const mediaUrl = useMediaUrl()

type DayMediaItem = {
  id: string
  mediaKind: MediaKind
  source: 'desktop' | 'phone'
  createdAt: string
  originalContentType: string
  originalFilename?: string | null
  originalUrl: string
  thumbUrl: string
  width: number | null
  height: number | null
  aspectRatio: number | null
  durationMs: number | null
  posterTimeMs: number | null
}
type UploadFailureStage = 'preparation' | 'upload' | 'attach'

type UploadFailure = {
  file: File
  stage: UploadFailureStage
  reason: string
}

type PreparedMediaUpload = {
  index: number
  file: File
  mediaId: string
  mediaKind: MediaKind
  original: File
  display: File | null
  preview: File
  originalWidth: number | null
  originalHeight: number | null
  displayWidth: number | null
  displayHeight: number | null
  previewWidth: number | null
  previewHeight: number | null
  durationMs: number | null
  posterTimeMs: number | null
  originalNormalization: MediaOriginalNormalization | null
  prefix: string
}

type UploadedMediaBlobs = PreparedMediaUpload & {
  originalPathname: string
  displayPathname: string | null
  thumbPathname: string
}
type BlobUploadResult =
  | { status: 'success', uploaded: UploadedMediaBlobs }
  | { status: 'failure', failure: PreparedMediaUpload, error: unknown }

type MediaDragPoint = {
  x: number
  y: number
}

type HeaderSwipeDirection = 'up' | 'down'

type HeaderSwipeStart = {
  x: number
  y: number
  id: number
  scrollContainer: HTMLElement | null
  previewMovement: boolean
}

const props = defineProps<{
  open: boolean
  dateKey: string
  entry?: DayEntry
  /** The confirmed day when `entry` carries unsaved text handed over from Today (T0056); otherwise `entry` is confirmed. */
  baseEntry?: DayEntry
  example?: boolean
  exampleMedia?: ExampleMedia[]
  loading?: boolean
  presentation: MobileJournalEntryPresentation
  tab: MobileJournalEntryTab
  saveEntry: (patch: Partial<DayEntry>) => Promise<void>
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
  navigate: [direction: -1 | 1]
  requestPage: [tab: MobileJournalEntryTab]
  requestDrawer: []
  requestTab: [tab: MobileJournalEntryTab]
  createEntry: []
  dismissExample: []
  'media-change': [payload: { count: number; firstThumbUrl: string | null; firstThumbKind: MediaKind | null; firstThumbDurationMs: number | null }]
}>()

const {
  journalFont,
  journalFontSizeMobile,
  journalStatusSeries,
  journalTags,
  setJournalFont,
  setJournalFontSizeMobile,
  persistNow
} = useUserPreferences()
const supabaseUser = useSupabaseUser()
const todayKey = useTodayKeyState()
const createMultipartUploader = useAppMultipartUpload()
const appApi = useAppApi()
const billingPaywall = useBillingPaywall()
const { status: billingStatus } = useBilling()
const { visible: keyboardVisible } = useNativeKeyboardState()
// The launcher row folds as soon as a text field in the overview takes focus (native only), so it moves with the
// keyboard's slide-in instead of after it: Android reports the keyboard only once it is fully up. It returns when
// focus leaves, or when the keyboard is dismissed while the field keeps focus (Android back).
const overviewFieldFocused = ref(false)
const keyboardDismissedWhileFocused = ref(false)
const launcherFolded = computed(() => keyboardVisible.value || (overviewFieldFocused.value && !keyboardDismissedWhileFocused.value))
const isTextField = (target: EventTarget | null) => target instanceof HTMLElement && target.matches('input, textarea, [contenteditable="true"]')
function handleOverviewFocusIn(event: FocusEvent) {
  if (!isCapacitorNativeRuntime() || !isTextField(event.target)) return
  overviewFieldFocused.value = true
  keyboardDismissedWhileFocused.value = false
}
function handleOverviewFocusOut(event: FocusEvent) {
  if (isTextField(event.relatedTarget) && (event.currentTarget as HTMLElement).contains(event.relatedTarget as Node)) return
  overviewFieldFocused.value = false
}
watch(keyboardVisible, (visible, wasVisible) => {
  if (wasVisible && !visible && overviewFieldFocused.value) keyboardDismissedWhileFocused.value = true
})
// The overview can unmount with focus inside (no focusout), so each open or day change starts unfolded.
watch(() => [props.open, props.dateKey, props.presentation], () => {
  overviewFieldFocused.value = false
  keyboardDismissedWhileFocused.value = false
})
const haptics = useNativeHaptics()
const { content: mobileSelectContent } = useMobileFloatingContent({ sideOffset: 6, mobile: true })
const summary = ref('')
const journalEntry = ref('')
const journalFontModel = computed<JournalFont>({
  get: () => journalFont.value,
  set: (value) => {
    setJournalFont(value)
    void persistNow({ journalFont: value })
  }
})
const journalFontSizeModel = computed<JournalFontSize>({
  get: () => journalFontSizeMobile.value,
  set: (value) => {
    setJournalFontSizeMobile(value)
    void persistNow({ journalFontSizeMobile: value })
  }
})
const journalEditorStyle = computed(() => ({
  '--journal-editor-font': journalFontFamily(journalFont.value),
  '--journal-editor-font-size': `${journalFontSizeMobile.value}px`
}))
const statusSelections = ref<JournalStatusSelections>({})
const tagIds = ref<string[]>([])
const picker = ref<{ type: 'status'; seriesId: string } | { type: 'tags' } | null>(null)
const saveState = ref<'saving' | 'failed' | null>(null)
const saveError = ref('')
const mediaItems = ref<DayMediaItem[]>([])
// T0051: the archive (trial ended, no purchase) keeps entries viewable; editing needs Pro. Deleting media stays.
const accessArchived = useAccessState().archived
const readOnly = computed(() => props.example || accessArchived.value)
const exampleMediaItems = computed<DayMediaItem[]>(() => (props.exampleMedia ?? []).map(item => ({
  id: item.id,
  mediaKind: item.mediaKind,
  source: 'desktop',
  createdAt: props.entry?.createdAt ?? '',
  originalContentType: item.contentType ?? 'image/jpeg',
  originalUrl: item.originalUrl,
  thumbUrl: item.thumbUrl,
  width: item.width,
  height: item.height,
  aspectRatio: item.aspectRatio,
  durationMs: item.durationMs,
  posterTimeMs: null
})))
const mediaLoading = ref(false)
const mediaError = ref('')
const uploading = ref(false)
const selectingMedia = ref(false)
const uploadProgress = ref({ current: 0, total: 0, completed: 0, failed: 0 })
// Fraction (0–1) of each in-flight file, by its index: preparing → 15%, blob upload (byte-weighted across the
// original, display and preview copies) → 90%, attach → done. Without it a single file sits at 0% until it finishes.
const inFlightProgress = ref<Record<number, number>>({})
const setFileProgress = (index: number, fraction: number | null) => {
  const others = Object.entries(inFlightProgress.value).filter(([key]) => Number(key) !== index)
  inFlightProgress.value = Object.fromEntries(fraction === null
    ? others
    : [...others, [index, Math.max(inFlightProgress.value[index] ?? 0, fraction)]])
}
const mediaUploadProgress = computed<MediaUploadProgressState>(() => ({
  completed: uploadProgress.value.completed,
  total: uploadProgress.value.total,
  percent: uploadProgress.value.total
    ? Math.min(100, Math.round(((uploadProgress.value.completed
      + Object.values(inFlightProgress.value).reduce((sum, fraction) => sum + fraction, 0)) / uploadProgress.value.total) * 100))
    : 0,
  stage: uploadProgress.value.total > 0 && uploadProgress.value.completed === uploadProgress.value.total
    ? 'complete' : 'uploading'
}))
const failedUploadFiles = ref<UploadFailure[]>([])
const fileInput = ref<HTMLInputElement | null>(null)
const summaryInput = ref<HTMLTextAreaElement | null>(null)
const SUMMARY_BASE_HEIGHT_PX = 36
const summaryHeight = ref(SUMMARY_BASE_HEIGHT_PX)
const metadataControls = ref<HTMLElement | null>(null)
const METADATA_SINGLE_ROW_HEIGHT_PX = 36
const metadataControlsHeight = ref(METADATA_SINGLE_ROW_HEIGHT_PX)
const exampleGuide = ref<HTMLElement | null>(null)
const exampleGuideHeight = ref(0)
const mediaDragId = ref<string | null>(null)
const mediaDragPreview = ref<{ item: DayMediaItem; x: number; y: number } | null>(null)
const mediaDragSnapshot = ref<DayMediaItem[] | null>(null)
const overviewPanel = ref<HTMLElement | null>(null)
const workspaceNav = ref<HTMLElement | null>(null)
const gestureSurface = ref<HTMLElement | null>(null)
const toolbarScrollActive = ref(false)
let toolbarScrollTimer: ReturnType<typeof setTimeout> | null = null
const slideshowOpen = ref(false)
const slideshowIndex = ref(0)
let autosaveTimer: ReturnType<typeof setTimeout> | null = null
let syncDraft = false
let draftRevision = 0
let savedRevision = 0
let savePromise: Promise<void> | null = null
let mediaLoadRevision = 0
let mediaLongPressTimer: ReturnType<typeof setTimeout> | null = null
let mediaPointerStart: { x: number; y: number; id: number } | null = null
let mediaDragPointerId: number | null = null
let mediaDragHitTestFrame: number | null = null
let mediaDragPoint: MediaDragPoint | null = null
let mediaDragTargetId: string | null = null
let summaryResizeFrame: number | null = null
let metadataResizeObserver: ResizeObserver | null = null
let exampleGuideResizeObserver: ResizeObserver | null = null
let suppressMediaClick = false
let suppressMediaClickTimer: ReturnType<typeof setTimeout> | null = null
let mediaDragUsesTouchFallback = false
let mediaDragTouchId: number | null = null
let headerSwipeStart: HeaderSwipeStart | null = null
let headerSwipeLocked = false
let suppressHeaderClick = false
let suppressHeaderClickTimer: ReturnType<typeof setTimeout> | null = null
let headerSwipeCaptureTarget: HTMLElement | null = null
const headerSwipeDirection = ref<HeaderSwipeDirection | null>(null)
const headerSwipeOffset = ref(0)

const authUserId = computed(() => {
  const user = supabaseUser.value as { sub?: string; id?: string } | null
  return user?.sub ?? user?.id ?? null
})
const enabledSeries = computed(() => getEnabledJournalStatusSeries(journalStatusSeries.value))
const visibleMetadataSeries = computed(() => props.example
  ? enabledSeries.value.filter(series => Boolean(statusSelections.value[series.id] && findJournalStatusOption(enabledSeries.value, series.id, statusSelections.value[series.id])))
  : enabledSeries.value)
const resolvedTags = computed(() => resolveJournalTags(journalTags.value, tagIds.value))
const selectedTags = computed(() => tagIds.value.map(id => resolvedTags.value.find(tag => tag.id === id)).filter((tag): tag is JournalTag => Boolean(tag)))
const primarySelectedTag = computed(() => selectedTags.value[0] ?? null)
const dateValue = computed(() => new Date(`${props.dateKey}T12:00:00Z`))
const calendarDateLabel = computed(() => formatCalendarDateLabel(props.dateKey, { month: 'long', currentDateKey: todayKey.value }))
const compactCalendarDateLabel = computed(() => formatCalendarDateLabel(props.dateKey, { month: 'short', currentDateKey: todayKey.value }))
const weekdayLabel = computed(() => new Intl.DateTimeFormat(undefined, { weekday: 'long', timeZone: 'UTC' }).format(dateValue.value))
const dateLabel = computed(() => `${weekdayLabel.value}, ${calendarDateLabel.value}`)
const canMoveNext = computed(() => props.dateKey < todayKey.value)
const slideshowItems = computed(() => mediaItems.value.map(item => ({ id: item.id, url: item.originalUrl, posterUrl: item.thumbUrl, kind: item.mediaKind, contentType: item.originalContentType, downloadName: item.originalFilename, durationMs: item.durationMs, alt: `Media from ${dateLabel.value}` })))
const composerExpanded = computed(() => props.presentation === 'page')
const activeWorkspace = computed(() => composerExpanded.value ? props.tab : null)
const summaryDrawerHeight = computed(() => {
  const summaryGrowth = Math.max(0, summaryHeight.value - SUMMARY_BASE_HEIGHT_PX)
  const metadataGrowth = Math.max(0, metadataControlsHeight.value - METADATA_SINGLE_ROW_HEIGHT_PX)
  // The launcher row (5.5rem + bottom safe area) collapses while the keyboard is up, so the drawer gives that space back.
  if (launcherFolded.value) return `calc(12.5rem + ${summaryGrowth}px + ${metadataGrowth}px + ${exampleGuideHeight.value}px)`
  return `calc(18rem + ${summaryGrowth}px + ${metadataGrowth}px + ${exampleGuideHeight.value}px + var(--native-safe-area-bottom))`
})
const hasJournalContent = computed(() => journalEntry.value.trim().length > 0)
const workspaceOptions = [
  { label: 'Summary', value: 'summary', icon: 'i-lucide-align-left' },
  { label: 'Media', value: 'media', icon: appIcons.media },
  { label: 'Journal', value: 'journal', icon: appIcons.journalEntry }
] satisfies Array<{ label: string; value: MobileJournalEntryTab; icon: string }>
const journalLauncherDescription = computed(() => props.example ? 'Read the sample entry' : 'Write a diary entry')
const mediaLauncherDescription = computed(() => {
  if (mediaLoading.value) return 'Loading media…'
  if (mediaError.value && !mediaItems.value.length) return 'Could not load media'
  if (!mediaItems.value.length) return 'Add photos or videos'
  const photoCount = mediaItems.value.filter(item => item.mediaKind === 'image').length
  const videoCount = mediaItems.value.length - photoCount
  const labels = [
    photoCount ? `${photoCount} ${photoCount === 1 ? 'photo' : 'photos'}` : '',
    videoCount ? `${videoCount} ${videoCount === 1 ? 'video' : 'videos'}` : ''
  ].filter(Boolean)
  return labels.join(' · ')
})
const uploadFailureSummary = computed(() => {
  const count = failedUploadFiles.value.length
  return count === 1 ? 'One upload could not be added.' : `${count} uploads could not be added.`
})
const tagControlLabel = computed(() => {
  if (!selectedTags.value.length) {
    return journalTags.value.some(tag => tag.enabled) ? 'Add tags' : 'Create tags'
  }
  const visible = selectedTags.value.slice(0, 2).map(tag => tag.label).join(', ')
  const remaining = selectedTags.value.length - 2
  return remaining > 0 ? `${visible} +${remaining}` : visible
})

const editorToolbarItems = [
  [
    { kind: 'undo', icon: 'i-lucide-undo-2', tooltip: { text: 'Undo' } },
    { kind: 'redo', icon: 'i-lucide-redo-2', tooltip: { text: 'Redo' } }
  ],
  [
    { kind: 'paragraph', label: 'P', tooltip: { text: 'Paragraph' } },
    { kind: 'heading', level: 1, label: 'H1', tooltip: { text: 'Heading 1' } },
    { kind: 'heading', level: 2, label: 'H2', tooltip: { text: 'Heading 2' } }
  ],
  [
    { kind: 'mark', mark: 'bold', icon: 'i-lucide-bold', tooltip: { text: 'Bold' } },
    { kind: 'mark', mark: 'italic', icon: 'i-lucide-italic', tooltip: { text: 'Italic' } },
    { kind: 'mark', mark: 'strike', icon: 'i-lucide-strikethrough', tooltip: { text: 'Strikethrough' } },
    { kind: 'link', icon: 'i-lucide-link', tooltip: { text: 'Add or remove link' } }
  ],
  [
    { kind: 'bulletList', icon: 'i-lucide-list', tooltip: { text: 'Bullet list' } },
    { kind: 'orderedList', icon: 'i-lucide-list-ordered', tooltip: { text: 'Numbered list' } },
    { kind: 'blockquote', icon: 'i-lucide-text-quote', tooltip: { text: 'Quote' } },
    { kind: 'horizontalRule', icon: 'i-lucide-separator-horizontal', tooltip: { text: 'Divider' } }
  ]
] satisfies EditorToolbarItem[][]

// T0056: a save sends only what changed since the confirmed baseline (app/utils/journalSaveTracker.ts).
const saveTracker = createJournalSaveTracker()
const draftFields = (): JournalDayFields => journalDayFields({ text: summary.value, journalEntry: journalEntry.value, statusSelections: statusSelections.value, tagIds: tagIds.value })

// T0058: unsaved text is kept on the device per account and day (app/utils/journalDraftStore.ts) until a save confirms it.
const toast = useToast()
const draftStorage = ref<JournalDraftWriteResult | null>(null)
// The server refuses this entry as too large (413): retrying cannot help until it is shortened.
const saveTooLarge = ref(false)
const draftOwner = () => {
  const user = supabaseUser.value as { id?: string; sub?: string } | null
  return user?.id || user?.sub || null
}
const storeDraft = () => {
  const userId = draftOwner()
  if (!userId || props.example || readOnly.value) return
  draftStorage.value = writeJournalDraft({
    userId, dateKey: props.dateKey, revision: draftRevision, baseline: saveTracker.confirmed(), draft: draftFields()
  })
}
const errorStatus = (cause: unknown) => {
  const value = cause as { statusCode?: number; status?: number; response?: { status?: number } } | null
  return value?.statusCode ?? value?.status ?? value?.response?.status
}

const persistDraft = async () => {
  if (readOnly.value || savedRevision >= draftRevision) return
  if (savePromise) return savePromise
  const revision = draftRevision
  const dateKey = props.dateKey
  const userId = draftOwner()
  if (!unverifiedRestore && !saveTracker.hasPending(draftFields())) {
    // Edited back to what is saved: nothing to send, and the drain in prepareForDateChange must end.
    savedRevision = Math.max(savedRevision, revision)
    saveState.value = null
    if (userId) settleJournalDraft({ userId, dateKey, revision, confirmed: saveTracker.confirmed() })
    return
  }
  let activeSave: ReturnType<typeof saveTracker.begin> = null
  let failed = false
  saveState.value = 'saving'
  // A restored draft is checked against the server's current day before its first save (T0058).
  savePromise = verifyRestoredDraft()
    .then(() => {
      const checked = saveTracker.begin(draftFields())
      if (!checked) return null
      activeSave = checked
      return props.saveEntry(checked.patch).then(() => checked)
    })
    .then((sent) => {
      activeSave = null
      sent?.confirm()
      savedRevision = Math.max(savedRevision, revision)
      saveState.value = null
      saveError.value = ''
      saveTooLarge.value = false
      if (userId) settleJournalDraft({ userId, dateKey, revision, confirmed: saveTracker.confirmed() })
    })
    .catch((cause) => {
      activeSave?.fail()
      failed = true
      saveState.value = 'failed'
      saveTooLarge.value = errorStatus(cause) === 413
      saveError.value = saveTooLarge.value
        ? 'This entry is too long to save. Shorten it, then try again.'
        : cause instanceof Error ? cause.message : 'Your changes could not be saved.'
      throw cause
    })
    .finally(() => { savePromise = null })
  try { await savePromise } finally {
    // The follow-up's failure shows as the failed state; it must not escape as an unhandled rejection.
    if (savedRevision < draftRevision && !failed) void persistDraft().catch(() => undefined)
  }
}
const scheduleSave = () => {
  if (syncDraft || props.example) return
  draftRevision += 1
  saveTooLarge.value = false
  storeDraft()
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
  picker.value = null
  if (props.example) mediaItems.value = exampleMediaItems.value
  mediaError.value = ''
  failedUploadFiles.value = []
  saveState.value = null
  saveError.value = ''
  draftRevision = 0
  savedRevision = 0
  draftStorage.value = null
  saveTooLarge.value = false
  const confirmedFields = journalDayFields(props.baseEntry ?? props.entry)
  saveTracker.reset(confirmedFields)
  restoreStoredDraft(confirmedFields)
  await nextTick()
  scheduleSummaryResize()
  syncDraft = false
  // Text handed over unsaved from Today is a pending change: save it like an edit.
  if (!props.example && saveTracker.hasPending(draftFields())) scheduleSave()
}
// T0058: a draft kept on this device for this day goes back into the editor. A field the server changed since the
// draft was written keeps the server's value (owner, 2026-11-16); the unapplied text can be copied from a toast.
// The stored draft put back into the editor, until its first save has checked it against the server's current day:
// the editor's entry comes from the device cache, which can be older than what another device saved.
let unverifiedRestore: { draft: StoredJournalDraft; applied: JournalDayFieldPatch } | null = null

function applyDraftFields(patch: JournalDayFieldPatch) {
  if (patch.text !== undefined) summary.value = patch.text
  if (patch.journalEntry !== undefined) journalEntry.value = patch.journalEntry
  if (patch.statusSelections) statusSelections.value = { ...patch.statusSelections }
  if (patch.tagIds) tagIds.value = [...patch.tagIds]
}

function restoreStoredDraft(confirmedFields: JournalDayFields) {
  unverifiedRestore = null
  const userId = draftOwner()
  if (!userId || props.example || readOnly.value) return
  const stored = readJournalDraft(userId, props.dateKey)
  if (!stored) return
  const { apply, dropped } = restoreJournalDraft(stored, confirmedFields)
  applyDraftFields(apply)
  notifyDroppedDraft(dropped)
  // Nothing left to put back: the record has done its job.
  if (!Object.keys(apply).length) {
    removeJournalDraft(userId, props.dateKey)
    return
  }
  unverifiedRestore = { draft: stored, applied: apply }
  toast.add({
    id: `journal-draft-restored-${props.dateKey}`,
    title: 'Unsaved changes restored',
    description: 'Your changes from last time are back and will save once checked.',
    icon: 'i-lucide-history'
  })
}

// Re-reads the day from the server and keeps its value for every field it changed since the draft was written
// (owner, 2026-11-16), unless the person edited that field again after the restore. Throws when the server cannot
// be reached, so the save fails and the draft stays stored.
async function verifyRestoredDraft() {
  const pending = unverifiedRestore
  if (!pending) return
  const dateKey = props.dateKey
  const data = await appApi.fetchApi<{ days?: DayEntry[] }>(`/api/app-data?from=${dateKey}&to=${dateKey}`)
  if (unverifiedRestore !== pending || props.dateKey !== dateKey) return
  const server = journalDayFields(data.days?.find(day => day.date === dateKey) ?? null)
  const { dropped } = restoreJournalDraft(pending.draft, server)
  const current = draftFields()
  const revert: JournalDayFieldPatch = {}
  for (const key of Object.keys(dropped) as Array<keyof JournalDayFields>) {
    // Still showing the restored value: the server's newer value wins. Edited since: the person's new text stands.
    if (!(key in changedJournalDayFields(journalDayFields({ ...current, ...pending.applied }), current))) {
      (revert as Record<string, unknown>)[key] = server[key]
    }
  }
  syncDraft = true
  applyDraftFields(revert)
  await nextTick()
  syncDraft = false
  saveTracker.reset(server)
  unverifiedRestore = null
  // Every restored change lost to a newer server value: there is nothing restored left to announce.
  if (Object.keys(pending.applied).every(key => key in revert)) toast.remove(`journal-draft-restored-${dateKey}`)
  notifyDroppedDraft(Object.fromEntries(Object.keys(revert).map(key => [key, (dropped as Record<string, unknown>)[key]])) as JournalDayFieldPatch)
  storeDraft()
}

function notifyDroppedDraft(dropped: JournalDayFieldPatch) {
  if (!Object.keys(dropped).length) return
  const droppedText = [dropped.text, semanticJournalPlainText(dropped.journalEntry)].filter(Boolean).join('\n\n')
  toast.add({
    id: `journal-draft-dropped-${props.dateKey}`,
    title: 'An offline edit was not applied',
    description: 'This entry changed on another device, so that version was kept.',
    color: 'warning',
    duration: 0,
    actions: droppedText && navigator.clipboard
      ? [{ label: 'Copy text', onClick: () => { void navigator.clipboard.writeText(droppedText).catch(() => undefined) } }]
      : []
  })
}

// T0058: a failed save is retried when the connection returns while the entry is open.
const retryAfterReconnect = () => {
  if (!props.open || readOnly.value || saveState.value !== 'failed' || saveTooLarge.value) return
  void persistDraft().catch(() => undefined)
}
const { reconnectTick } = useNativeNetworkState()
watch(reconnectTick, retryAfterReconnect)
onMounted(() => window.addEventListener('online', retryAfterReconnect))
onBeforeUnmount(() => window.removeEventListener('online', retryAfterReconnect))

const loadMedia = async () => {
  const revision = ++mediaLoadRevision
  if (!props.open || props.example) {
    mediaLoading.value = false
    return
  }
  const dateKey = props.dateKey
  mediaItems.value = []
  mediaLoading.value = true
  mediaError.value = ''
  try {
    const response = await appApi.fetchApi<{ items: DayMediaItem[] }>(`/api/day/${dateKey}/media`)
    if (revision === mediaLoadRevision && dateKey === props.dateKey) mediaItems.value = response.items ?? []
  } catch (cause) {
    if (revision === mediaLoadRevision) mediaError.value = cause instanceof Error ? cause.message : 'Could not load media.'
  } finally {
    if (revision === mediaLoadRevision) mediaLoading.value = false
  }
}
watch(
  () => ({ open: props.open, dateKey: props.dateKey, loading: props.loading, example: props.example }),
  async (current) => {
    if (!current.open) {
      mediaLoadRevision += 1
      mediaLoading.value = false
      failedUploadFiles.value = []
      return
    }
    if (current.loading) {
      mediaLoadRevision += 1
      mediaLoading.value = false
      return
    }
    await syncFromEntry()
    await loadMedia()
  },
  { immediate: true }
)

const prepareForDateChange = async () => {
  if (uploading.value) return false
  if (autosaveTimer) clearTimeout(autosaveTimer)
  // Drain until the latest draft revision is acknowledged: a running save can be followed by another one.
  while (!readOnly.value && saveState.value !== 'failed' && (savePromise || savedRevision < draftRevision)) {
    await (savePromise ?? persistDraft()).catch(() => undefined)
  }
  // T0058: a failed save may be left once its text is kept on this device; it saves when the day is opened again.
  return saveState.value !== 'failed' || draftStorage.value === 'stored'
}
defineExpose({ prepareForDateChange })

const close = async () => {
  if (!await prepareForDateChange()) return
  emit('update:open', false)
}
const navigate = async (direction: -1 | 1) => {
  if (props.example) return
  if (direction === 1 && !canMoveNext.value) return
  if (!await prepareForDateChange()) return
  emit('navigate', direction)
}

const emitMediaSummary = () => emit('media-change', { count: mediaItems.value.length, firstThumbUrl: mediaItems.value[0]?.thumbUrl ?? null, firstThumbKind: mediaItems.value[0]?.mediaKind ?? null, firstThumbDurationMs: mediaItems.value[0]?.durationMs ?? null })
const cleanupBlob = async (pathname: string | null | undefined) => { if (!pathname) return; const encoded = pathname.split('/').filter(Boolean).map(encodeURIComponent).join('/'); await appApi.fetchApi(`/api/media/blob/remove/${encoded}`, { method: 'DELETE' }).catch(() => undefined) }
const friendlyUploadFailure = (stage: UploadFailureStage) => {
  if (stage === 'preparation') return 'This file could not be prepared. Try a different photo or video.'
  if (stage === 'upload') return 'This media could not be uploaded. Check your connection and try again.'
  return 'This uploaded media could not be added to this day. Please try again.'
}

const prepareMediaUpload = async (file: File, index: number): Promise<PreparedMediaUpload> => {
  if (!authUserId.value) throw new Error('Uploads are unavailable.')
  const normalized = await normalizeMediaFile(file)
  const mediaId = crypto.randomUUID()
  const originalType = normalized.originalFile.type || 'image/jpeg'
  return {
    index,
    file,
    mediaId,
    mediaKind: normalized.mediaKind,
    original: new File([normalized.originalFile], `original.${extForType(originalType)}`, { type: originalType }),
    display: normalized.displayFile
      ? new File([normalized.displayFile], 'display.jpg', { type: 'image/jpeg' })
      : null,
    preview: new File([normalized.previewFile], 'thumb.jpg', { type: 'image/jpeg' }),
    originalWidth: normalized.originalWidth,
    originalHeight: normalized.originalHeight,
    displayWidth: normalized.displayWidth,
    displayHeight: normalized.displayHeight,
    previewWidth: normalized.previewWidth,
    previewHeight: normalized.previewHeight,
    durationMs: normalized.durationMs,
    posterTimeMs: normalized.posterTimeMs,
    originalNormalization: normalized.originalNormalization,
    prefix: `users/${authUserId.value}/media/${mediaId}`
  }
}

const uploadMediaBlobs = async (prepared: PreparedMediaUpload): Promise<UploadedMediaBlobs> => {
  const uploader = createMultipartUploader('/api/media/blob', { concurrent: prepared.mediaKind === 'video' ? 1 : 2, maxRetry: 3, prefix: prepared.prefix })
  const originalUpload = uploader(prepared.original)
  const displayUpload = prepared.display ? uploader(prepared.display) : null
  const previewUpload = uploader(prepared.preview)
  const operations = [originalUpload, ...(displayUpload ? [displayUpload] : []), previewUpload]
  const weighted = [[originalUpload, prepared.original.size], ...(displayUpload && prepared.display ? [[displayUpload, prepared.display.size] as const] : []), [previewUpload, prepared.preview.size]] as const
  const totalBytes = weighted.reduce((sum, [, bytes]) => sum + bytes, 0) || 1
  const stopProgress = watchEffect(() => {
    const uploaded = weighted.reduce((sum, [operation, bytes]) => sum + bytes * operation.progress.value / 100, 0)
    setFileProgress(prepared.index, 0.15 + 0.75 * (uploaded / totalBytes))
  })
  const [originalResult, displayResult, thumbResult] = await Promise.allSettled([
    originalUpload.completed, displayUpload?.completed ?? Promise.resolve(null), previewUpload.completed
  ].map(completed => completed.catch(error => {
    for (const operation of operations) void operation.abort().catch(() => undefined)
    throw error
  })))
  stopProgress()
  const originalPathname = originalResult.status === 'fulfilled' ? originalResult.value?.pathname ?? null : null
  const displayPathname = displayResult.status === 'fulfilled' ? displayResult.value?.pathname ?? null : null
  const thumbPathname = thumbResult.status === 'fulfilled' ? thumbResult.value?.pathname ?? null : null
  if (!originalPathname || (prepared.display && !displayPathname) || !thumbPathname) {
    await Promise.all([cleanupBlob(originalPathname), cleanupBlob(displayPathname), cleanupBlob(thumbPathname)])
    if (originalResult.status === 'rejected') throw originalResult.reason
    if (displayResult.status === 'rejected') throw displayResult.reason
    if (thumbResult.status === 'rejected') throw thumbResult.reason
    throw new Error('Media upload did not complete.')
  }
  return { ...prepared, originalPathname, displayPathname, thumbPathname }
}

const mapWithConcurrency = async <Input, Output>(items: Input[], concurrency: number, operation: (item: Input) => Promise<Output>) => {
  const results = new Array<Output>(items.length)
  let nextIndex = 0
  const worker = async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++
      results[index] = await operation(items[index]!)
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker))
  return results
}

const refreshCanonicalMedia = async () => {
  const response = await appApi.fetchApi<{ items: DayMediaItem[] }>(`/api/day/${props.dateKey}/media`)
  mediaItems.value = response.items ?? []
  emitMediaSummary()
}

const uploadFiles = async (files: File[]) => {
  const failures: UploadFailure[] = []
  const prepared: PreparedMediaUpload[] = []
  const recordFailure = (file: File, stage: UploadFailureStage, error?: unknown) => {
    const failedIndex = files.indexOf(file)
    if (failedIndex >= 0) setFileProgress(failedIndex, null)
    failures.push({ file, stage, reason: error instanceof MediaSizeLimitError ? error.message : friendlyUploadFailure(stage) })
    uploadProgress.value.failed += 1
    uploadProgress.value.current = uploadProgress.value.completed + uploadProgress.value.failed
  }

  for (const [index, file] of files.entries()) {
    try {
      prepared.push(await prepareMediaUpload(file, index))
      setFileProgress(index, 0.15)
    } catch (error) {
      recordFailure(file, 'preparation', error)
    }
  }

  const requiredBytes = prepared.reduce((sum, item) => sum
    + item.original.size + (item.display?.size ?? 0) + item.preview.size, 0)
  if (requiredBytes && !await billingPaywall.admit({
    resource: 'storage_bytes', action: 'media', requestedDelta: requiredBytes,
    onUnlocked: retryFailedUploads
  })) {
    for (const item of prepared) recordFailure(item.file, 'upload')
    return failures
  }

  const blobConcurrency = prepared.every(item => item.mediaKind === 'image') ? 2 : 1
  const blobResults = await mapWithConcurrency<PreparedMediaUpload, BlobUploadResult>(prepared, blobConcurrency, async (item): Promise<BlobUploadResult> => {
    try {
      return { status: 'success', uploaded: await uploadMediaBlobs(item) }
    } catch (error) {
      return { status: 'failure', failure: item, error }
    }
  })
  const uploaded: UploadedMediaBlobs[] = []
  for (const result of blobResults) {
    if (result.status === 'success') uploaded.push(result.uploaded)
    else {
      billingPaywall.handleMutationError(result.error, { action: 'media', onUnlocked: retryFailedUploads })
      recordFailure(result.failure.file, 'upload')
    }
  }

  // Each attach answers with the day's whole list, so the latest answer is the canonical list unless an attach
  // ended in an unknown state; only then is it fetched again.
  let canonicalItems: DayMediaItem[] | null = null
  let canonicalUncertain = false
  for (const item of uploaded.sort((left, right) => left.index - right.index)) {
    try {
      const attached = await appApi.fetchApi<{ items: DayMediaItem[] }>(`/api/day/${props.dateKey}/media`, {
        method: 'POST',
        body: {
          mediaId: item.mediaId,
          mediaKind: item.mediaKind,
          originalFilename: item.file.name || null,
          originalPathname: item.originalPathname,
          displayPathname: item.displayPathname,
          thumbPathname: item.thumbPathname,
          originalWidth: item.originalWidth,
          originalHeight: item.originalHeight,
          displayWidth: item.displayWidth,
          displayHeight: item.displayHeight,
          thumbWidth: item.previewWidth,
          thumbHeight: item.previewHeight,
          durationMs: item.durationMs,
          posterTimeMs: item.posterTimeMs,
          originalNormalization: item.originalNormalization
        }
      })
      canonicalItems = attached.items ?? null
      setFileProgress(item.index, null)
      uploadProgress.value.completed += 1
      uploadProgress.value.current = uploadProgress.value.completed + uploadProgress.value.failed
    } catch {
      try {
        const response = await appApi.fetchApi<{ items: DayMediaItem[] }>(`/api/day/${props.dateKey}/media`)
        canonicalItems = response.items ?? null
        if ((response.items ?? []).some(candidate => candidate.id === item.mediaId)) {
          setFileProgress(item.index, null)
          uploadProgress.value.completed += 1
          uploadProgress.value.current = uploadProgress.value.completed + uploadProgress.value.failed
          continue
        }
      } catch {
        // Unknown whether it attached: keep the blobs (they may be in use) but tell the user it may need retrying.
        canonicalUncertain = true
        recordFailure(item.file, 'attach')
        continue
      }
      await Promise.all([cleanupBlob(item.originalPathname), cleanupBlob(item.displayPathname), cleanupBlob(item.thumbPathname)])
      recordFailure(item.file, 'attach')
    }
  }

  if (canonicalItems && !canonicalUncertain) {
    mediaItems.value = canonicalItems
    emitMediaSummary()
    return failures
  }
  try {
    await refreshCanonicalMedia()
  } catch {
    mediaError.value = 'Media was uploaded, but the updated media list could not be refreshed.'
  }
  return failures
}

const runUploads = async (files: File[], retainedFailures: UploadFailure[] = []) => {
  if (readOnly.value || !files.length || uploading.value) return
  uploading.value = true
  mediaError.value = ''
  failedUploadFiles.value = retainedFailures
  uploadProgress.value = { current: 0, total: files.length, completed: 0, failed: 0 }
  inFlightProgress.value = {}
  try {
    failedUploadFiles.value = [...retainedFailures, ...await uploadFiles(files)]
  } finally {
    uploading.value = false
    uploadProgress.value.current = 0
    inFlightProgress.value = {}
  }
}

const handleFiles = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const remaining = Math.max(0, MAX_DAY_MEDIA_ITEMS - mediaItems.value.length)
  const files = Array.from(input.files ?? []).slice(0, remaining)
  input.value = ''
  if (!files.length) return
  await runUploads(files)
}

const openMediaPicker = async () => {
  if (readOnly.value || uploading.value || selectingMedia.value) return
  if (billingStatus.value?.quotaEnforcementEnabled
    && billingStatus.value.usage.storageBytes.totalChargedBytes >= billingStatus.value.usage.storageBytes.limitBytes) {
    void billingPaywall.admit({ resource: 'storage_bytes', action: 'media' })
    return
  }
  const remaining = Math.max(0, MAX_DAY_MEDIA_ITEMS - mediaItems.value.length)
  if (remaining <= 0) return
  if (!usesAndroidNativeMediaPicker()) {
    fileInput.value?.click()
    return
  }

  selectingMedia.value = true
  mediaError.value = ''
  try {
    const files = await chooseAndroidMediaFiles(remaining)
    if (files.length) await runUploads(files)
  } catch {
    mediaError.value = 'Media could not be opened. Please try again.'
  } finally {
    selectingMedia.value = false
  }
}

const retryFailedUploads = async () => {
  if (!failedUploadFiles.value.length || uploading.value) return
  const remaining = Math.max(0, MAX_DAY_MEDIA_ITEMS - mediaItems.value.length)
  const retryFailures = failedUploadFiles.value.slice(0, remaining)
  if (!retryFailures.length) return
  await runUploads(retryFailures.map(failure => failure.file), failedUploadFiles.value.slice(retryFailures.length))
}

const clearUploadFailures = () => {
  failedUploadFiles.value = []
}
const removeMedia = async (item: DayMediaItem) => {
  if (props.example) return
  const previous = mediaItems.value
  mediaItems.value = previous.filter(candidate => candidate.id !== item.id); emitMediaSummary()
  try { await appApi.fetchApi(`/api/day/${props.dateKey}/media/${item.id}`, { method: 'DELETE' }) }
  catch (cause) { mediaItems.value = previous; emitMediaSummary(); mediaError.value = cause instanceof Error ? cause.message : 'Could not remove this media.' }
}

const persistMediaOrder = async (previous: DayMediaItem[]) => {
  if (readOnly.value) return
  const next = [...mediaItems.value]
  if (next.every((item, index) => item.id === previous[index]?.id)) return
  emitMediaSummary()
  try {
    const response = await appApi.fetchApi<{ items: DayMediaItem[] }>(`/api/day/${props.dateKey}/media/order`, {
      method: 'PUT',
      body: { mediaIds: next.map(item => item.id) }
    })
    mediaItems.value = response.items ?? next
    emitMediaSummary()
  } catch (cause) {
    mediaItems.value = previous
    emitMediaSummary()
    mediaError.value = cause instanceof Error ? cause.message : 'Could not save media order. Your previous order was restored.'
  }
}

const reorderMedia = async (fromId: string, toId: string) => {
  if (fromId === toId) return
  const fromIndex = mediaItems.value.findIndex(item => item.id === fromId)
  const toIndex = mediaItems.value.findIndex(item => item.id === toId)
  if (fromIndex < 0 || toIndex < 0) return
  const previous = [...mediaItems.value]
  const next = [...mediaItems.value]
  const [moved] = next.splice(fromIndex, 1)
  if (!moved) return
  next.splice(toIndex, 0, moved)
  mediaItems.value = next
  await persistMediaOrder(previous)
}

const moveDraggedMediaTo = (targetId: string | null) => {
  const fromId = mediaDragId.value
  if (!fromId || !targetId || targetId === fromId) {
    mediaDragTargetId = null
    return
  }
  if (targetId === mediaDragTargetId) return
  const fromIndex = mediaItems.value.findIndex(item => item.id === fromId)
  const toIndex = mediaItems.value.findIndex(item => item.id === targetId)
  if (fromIndex < 0 || toIndex < 0) return
  const next = [...mediaItems.value]
  const [moved] = next.splice(fromIndex, 1)
  if (moved) next.splice(toIndex, 0, moved)
  mediaItems.value = next
  mediaDragTargetId = targetId
}

const queueMediaDragHitTest = (point: MediaDragPoint) => {
  mediaDragPoint = point
  if (mediaDragHitTestFrame !== null) return
  mediaDragHitTestFrame = requestAnimationFrame(() => {
    mediaDragHitTestFrame = null
    const currentPoint = mediaDragPoint
    mediaDragPoint = null
    if (!currentPoint || !mediaDragId.value) return
    const target = document.elementFromPoint(currentPoint.x, currentPoint.y)?.closest<HTMLElement>('[data-media-id]')
    moveDraggedMediaTo(target?.dataset.mediaId ?? null)
  })
}

const updateMediaDragAt = (x: number, y: number) => {
  mediaDragPreview.value = mediaDragPreview.value ? { ...mediaDragPreview.value, x, y } : null
  queueMediaDragHitTest({ x, y })
}

const touchForMediaDrag = (event: TouchEvent, includeChanged = false) => {
  const touches = [...Array.from(event.touches), ...(includeChanged ? Array.from(event.changedTouches) : [])]
  return mediaDragTouchId === null
    ? touches[0] ?? null
    : touches.find(touch => touch.identifier === mediaDragTouchId) ?? null
}

const updateMediaDragOver = (event: PointerEvent) => {
  if (!mediaDragId.value || event.pointerId !== mediaDragPointerId) return
  event.preventDefault()
  updateMediaDragAt(event.clientX, event.clientY)
}

const updateMediaDragTouch = (event: TouchEvent) => {
  if (!mediaDragId.value || !mediaDragUsesTouchFallback) return
  const touch = touchForMediaDrag(event)
  if (!touch) return
  mediaDragTouchId ??= touch.identifier
  event.preventDefault()
  updateMediaDragAt(touch.clientX, touch.clientY)
}

const endMediaDragTouch = (event: TouchEvent) => {
  if (!mediaDragId.value || !mediaDragUsesTouchFallback) return
  const touch = touchForMediaDrag(event, true)
  if (mediaDragTouchId !== null && touch?.identifier !== mediaDragTouchId) return
  event.preventDefault()
  clearMediaDrag(true)
}

const cancelMediaDragTouch = (event: TouchEvent) => {
  if (!mediaDragId.value || !mediaDragUsesTouchFallback) return
  const touch = touchForMediaDrag(event, true)
  if (mediaDragTouchId !== null && touch?.identifier !== mediaDragTouchId) return
  clearMediaDrag(false)
}

const clearMediaDrag = (commit: boolean) => {
  const previous = mediaDragSnapshot.value
  if (mediaDragHitTestFrame !== null) cancelAnimationFrame(mediaDragHitTestFrame)
  mediaDragHitTestFrame = null
  mediaDragPoint = null
  mediaDragTargetId = null
  window.removeEventListener('touchmove', updateMediaDragTouch)
  window.removeEventListener('touchend', endMediaDragTouch)
  window.removeEventListener('touchcancel', cancelMediaDragTouch)
  mediaDragId.value = null
  mediaDragPreview.value = null
  mediaDragSnapshot.value = null
  mediaPointerStart = null
  mediaDragPointerId = null
  mediaDragUsesTouchFallback = false
  mediaDragTouchId = null
  if (!commit && previous) mediaItems.value = previous
  if (commit && previous) {
    if (suppressMediaClickTimer) clearTimeout(suppressMediaClickTimer)
    suppressMediaClick = true
    suppressMediaClickTimer = setTimeout(() => { suppressMediaClick = false }, 0)
    void persistMediaOrder(previous)
  }
}

const activateMediaDrag = (event: PointerEvent, id: string) => {
  const item = mediaItems.value.find(candidate => candidate.id === id)
  if (!item || mediaPointerStart?.id !== event.pointerId) return
  mediaLongPressTimer = null
  mediaDragId.value = id
  mediaDragTargetId = id
  mediaDragSnapshot.value = [...mediaItems.value]
  mediaDragPreview.value = { item, x: event.clientX, y: event.clientY }
  mediaDragUsesTouchFallback = event.pointerType === 'touch'
  if (mediaDragUsesTouchFallback) {
    window.addEventListener('touchmove', updateMediaDragTouch, { passive: false })
    window.addEventListener('touchend', endMediaDragTouch, { passive: false })
    window.addEventListener('touchcancel', cancelMediaDragTouch, { passive: false })
  }
  void haptics.impact('light')
}

const startMediaPress = (event: PointerEvent, id: string) => {
  if (readOnly.value || mediaPointerStart || uploading.value || mediaItems.value.length < 2 || event.button > 0) return
  mediaPointerStart = { x: event.clientX, y: event.clientY, id: event.pointerId }
  mediaDragPointerId = event.pointerId
  mediaLongPressTimer = setTimeout(() => activateMediaDrag(event, id), 360)
}

const moveMediaPress = (event: PointerEvent) => {
  if (mediaDragId.value) {
    updateMediaDragOver(event)
    return
  }
  const start = mediaPointerStart
  if (!start || start.id !== event.pointerId) return
  if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 9 && mediaLongPressTimer) {
    clearTimeout(mediaLongPressTimer)
    mediaLongPressTimer = null
  }
}

const endMediaPress = (event: PointerEvent) => {
  if (mediaLongPressTimer) clearTimeout(mediaLongPressTimer)
  mediaLongPressTimer = null
  if (mediaDragId.value && event.pointerId === mediaDragPointerId) clearMediaDrag(true)
  else if (mediaPointerStart?.id === event.pointerId) {
    mediaPointerStart = null
    mediaDragPointerId = null
  }
}

const cancelMediaPress = (event: PointerEvent) => {
  if (mediaLongPressTimer) clearTimeout(mediaLongPressTimer)
  mediaLongPressTimer = null
  if (mediaDragId.value && event.pointerId === mediaDragPointerId) {
    if (!mediaDragUsesTouchFallback) clearMediaDrag(false)
  } else if (mediaPointerStart?.id === event.pointerId) {
    mediaPointerStart = null
    mediaDragPointerId = null
  }
}

const openMediaFromTile = (index: number) => {
  if (suppressMediaClick) {
    suppressMediaClick = false
    return
  }
  openViewer(index)
}

const keyboardReorderMedia = (event: KeyboardEvent, id: string) => {
  if (readOnly.value) return
  if (!['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(event.key)) return
  event.preventDefault()
  const index = mediaItems.value.findIndex(item => item.id === id)
  const delta = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1
  const target = mediaItems.value[index + delta]
  if (target) void reorderMedia(id, target.id)
}

onBeforeUnmount(() => {
  if (mediaLongPressTimer) clearTimeout(mediaLongPressTimer)
  if (mediaDragId.value) clearMediaDrag(false)
  if (mediaDragHitTestFrame !== null) cancelAnimationFrame(mediaDragHitTestFrame)
  if (summaryResizeFrame !== null) cancelAnimationFrame(summaryResizeFrame)
  metadataResizeObserver?.disconnect()
  exampleGuideResizeObserver?.disconnect()
  window.removeEventListener('touchmove', updateMediaDragTouch)
  window.removeEventListener('touchend', endMediaDragTouch)
  window.removeEventListener('touchcancel', cancelMediaDragTouch)
  if (toolbarScrollTimer) clearTimeout(toolbarScrollTimer)
  if (suppressMediaClickTimer) clearTimeout(suppressMediaClickTimer)
  if (suppressHeaderClickTimer) clearTimeout(suppressHeaderClickTimer)
})

const revealToolbarScrollbar = () => {
  toolbarScrollActive.value = true
  if (toolbarScrollTimer) clearTimeout(toolbarScrollTimer)
  toolbarScrollTimer = setTimeout(() => { toolbarScrollActive.value = false }, 1100)
}
const openViewer = (index: number) => { slideshowIndex.value = index; slideshowOpen.value = true }
const selectedOption = (seriesId: string) => findJournalStatusOption(
  enabledSeries.value,
  seriesId,
  statusSelections.value[seriesId]
)
const openWorkspace = async (tab: 'journal' | 'media') => {
  emit('requestPage', tab)
  if (tab === 'media' && mediaError.value && !mediaItems.value.length) void loadMedia()
  await nextTick()
  workspaceNav.value?.focus()
}
const selectContentTab = (tab: string | number) => {
  if (tab === 'summary' || tab === 'journal' || tab === 'media') {
    emit('requestTab', tab)
  }
}
const expandLastWorkspace = () => {
  emit('requestPage', 'summary')
}
const returnToOverview = async () => {
  emit('requestDrawer')
  await nextTick()
  scheduleSummaryResize()
  overviewPanel.value?.focus()
}

const canSwipeEntryHeader = () => !keyboardVisible.value && !uploading.value && !picker.value && !slideshowOpen.value
const gestureControlSelector = 'input, textarea, select, video, [role="slider"], [data-media-id], [data-journal-toolbar]'
const stationaryGestureSelector = '[data-drawer-gesture-stationary]'
const findGestureScrollContainer = (target: EventTarget | null) => {
  const boundary = gestureSurface.value
  let element = target instanceof HTMLElement ? target : null
  while (element && element !== boundary) {
    const overflowY = window.getComputedStyle(element).overflowY
    if ((overflowY === 'auto' || overflowY === 'scroll') && element.scrollHeight > element.clientHeight + 1) return element
    element = element.parentElement
  }
  return null
}
const resetHeaderSwipe = () => {
  const captureTarget = headerSwipeCaptureTarget
  const pointerId = headerSwipeStart?.id
  headerSwipeCaptureTarget = null
  headerSwipeStart = null
  headerSwipeLocked = false
  headerSwipeDirection.value = null
  headerSwipeOffset.value = 0
  if (captureTarget && pointerId !== undefined && captureTarget.hasPointerCapture(pointerId)) {
    try {
      captureTarget.releasePointerCapture(pointerId)
    } catch {
      // The browser already released the captured pointer.
    }
  }
}
const cancelHeaderSwipe = () => {
  resetHeaderSwipe()
}
const startHeaderSwipe = (event: PointerEvent) => {
  if (event.pointerType === 'touch' || !event.isPrimary || event.button !== 0 || !canSwipeEntryHeader()) return
  if (event.target instanceof Element && event.target.closest(gestureControlSelector)) return
  headerSwipeStart = {
    x: event.clientX,
    y: event.clientY,
    id: event.pointerId,
    scrollContainer: findGestureScrollContainer(event.target),
    previewMovement: !(event.target instanceof Element && event.target.closest(stationaryGestureSelector))
  }
  const captureTarget = event.currentTarget
  if (captureTarget instanceof HTMLElement) {
    try {
      captureTarget.setPointerCapture(event.pointerId)
      headerSwipeCaptureTarget = captureTarget
    } catch {
      headerSwipeCaptureTarget = null
    }
  }
}
const moveHeaderSwipe = (event: PointerEvent) => {
  const start = headerSwipeStart
  if (!start || start.id !== event.pointerId) return
  if (!canSwipeEntryHeader()) {
    resetHeaderSwipe()
    return
  }
  const x = event.clientX - start.x
  const y = event.clientY - start.y
  if (!headerSwipeLocked) {
    if (Math.hypot(x, y) < 10) return
    if (Math.abs(y) <= Math.abs(x) * 1.25) {
      resetHeaderSwipe()
      return
    }
    const direction: HeaderSwipeDirection = y < 0 ? 'up' : 'down'
    if (direction === 'up' && composerExpanded.value) {
      resetHeaderSwipe()
      return
    }
    const scrollContainer = start.scrollContainer
    const scrollCanConsumeGesture = scrollContainer && (direction === 'down'
      ? scrollContainer.scrollTop > 1
      : scrollContainer.scrollTop + scrollContainer.clientHeight < scrollContainer.scrollHeight - 1)
    if (scrollCanConsumeGesture) {
      resetHeaderSwipe()
      return
    }
    headerSwipeLocked = true
    headerSwipeDirection.value = direction
  }
  if ((headerSwipeDirection.value === 'up' && y >= 0) || (headerSwipeDirection.value === 'down' && y <= 0)) {
    resetHeaderSwipe()
    return
  }
  event.preventDefault()
  headerSwipeOffset.value = !start.previewMovement || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? 0
    : Math.max(-18, Math.min(18, y * 0.22))
}
const endHeaderSwipe = (event: PointerEvent) => {
  const start = headerSwipeStart
  if (!start || start.id !== event.pointerId) return
  if (!canSwipeEntryHeader()) {
    resetHeaderSwipe()
    return
  }
  const direction = headerSwipeDirection.value
  const distance = event.clientY - start.y
  const shouldChangeWorkspace = headerSwipeLocked && direction
    && Math.abs(distance) >= 48
    && (direction === 'down' || !composerExpanded.value)
  const wasExpanded = composerExpanded.value
  resetHeaderSwipe()
  if (!shouldChangeWorkspace) return
  if (suppressHeaderClickTimer) clearTimeout(suppressHeaderClickTimer)
  suppressHeaderClick = true
  suppressHeaderClickTimer = setTimeout(() => { suppressHeaderClick = false }, 250)
  if (direction === 'up') expandLastWorkspace()
  else if (wasExpanded) void returnToOverview()
  else void close()
}
const suppressHeaderClickAfterSwipe = (event: MouseEvent) => {
  if (!suppressHeaderClick) return
  event.preventDefault()
  event.stopPropagation()
  suppressHeaderClick = false
}
const commitTouchEntryGesture = (direction: HeaderSwipeDirection) => {
  if (direction === 'up') {
    expandLastWorkspace()
    return
  }
  if (composerExpanded.value) void returnToOverview()
  else void close()
}
const { direction: touchSwipeDirection, offset: touchSwipeOffset } = useVerticalSheetGesture({
  surface: gestureSurface,
  enabled: computed(canSwipeEntryHeader),
  allowedDirections: computed<HeaderSwipeDirection[]>(() => composerExpanded.value ? ['down'] : ['up', 'down']),
  exclude: gestureControlSelector,
  stationary: stationaryGestureSelector,
  onCommit: commitTouchEntryGesture
})
const entryGestureDirection = computed(() => touchSwipeDirection.value ?? headerSwipeDirection.value)
const entryGestureOffset = computed(() => touchSwipeDirection.value ? touchSwipeOffset.value : headerSwipeOffset.value)

const handleClosePrevent = () => {
  if (picker.value) {
    picker.value = null
    return
  }
  if (slideshowOpen.value) {
    slideshowOpen.value = false
    return
  }
  if (composerExpanded.value) {
    void returnToOverview()
    return
  }
  void close()
}

function resizeSummary() {
  const input = summaryInput.value
  if (!input) return
  input.style.height = 'auto'
  const styles = window.getComputedStyle(input)
  const lineHeight = Number.parseFloat(styles.lineHeight) || 20
  const padding = (Number.parseFloat(styles.paddingTop) || 0) + (Number.parseFloat(styles.paddingBottom) || 0)
  const maxHeight = lineHeight * 5 + padding
  const contentHeight = Math.max(lineHeight, input.scrollHeight - padding)
  const nextHeight = Math.min(Math.max(lineHeight + padding, Math.ceil(contentHeight / lineHeight) * lineHeight + padding), maxHeight)
  input.style.height = `${nextHeight}px`
  input.style.overflowY = input.scrollHeight > maxHeight ? 'auto' : 'hidden'
  summaryHeight.value = nextHeight
}

function scheduleSummaryResize() {
  if (summaryResizeFrame !== null) return
  summaryResizeFrame = requestAnimationFrame(() => {
    summaryResizeFrame = null
    resizeSummary()
  })
}

watch(summaryInput, scheduleSummaryResize, { flush: 'post' })
watch(summary, scheduleSummaryResize, { flush: 'post' })
watch(metadataControls, (element) => {
  metadataResizeObserver?.disconnect()
  metadataResizeObserver = null
  if (!element || !import.meta.client) return

  const measure = () => {
    metadataControlsHeight.value = Math.max(
      METADATA_SINGLE_ROW_HEIGHT_PX,
      Math.ceil(element.scrollHeight)
    )
  }
  measure()
  metadataResizeObserver = new ResizeObserver(measure)
  metadataResizeObserver.observe(element)
}, { flush: 'post' })
watch(exampleGuide, (element) => {
  exampleGuideResizeObserver?.disconnect()
  exampleGuideResizeObserver = null
  if (!element || !import.meta.client) {
    exampleGuideHeight.value = 0
    return
  }

  const measure = () => { exampleGuideHeight.value = Math.ceil(element.getBoundingClientRect().height) }
  measure()
  exampleGuideResizeObserver = new ResizeObserver(measure)
  exampleGuideResizeObserver.observe(element)
}, { flush: 'post' })
</script>

<template>
  <MobileAdaptiveModal
    :open="props.open"
    :expanded="composerExpanded"
    :collapsed-height="summaryDrawerHeight"
    keyboard-top="calc(var(--native-safe-area-top) + var(--mobile-page-header-height))"
    preserve-page-header-on-keyboard
    interactive-background
    :layer="100"
    :dismissible="false"
    :title="dateLabel"
    :description="props.example ? 'Explore an example journal entry.' : 'Edit this day.'"
    @update:open="value => { if (!value) handleClosePrevent() }"
    @close:prevent="handleClosePrevent"
    @after:enter="scheduleSummaryResize"
  >
    <div
      class="flex h-full min-h-0 w-full flex-col"
      :class="entryGestureDirection ? 'transition-none' : 'transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none'"
      :style="entryGestureOffset ? { transform: `translateY(${entryGestureOffset}px)`, opacity: `${1 - Math.abs(entryGestureOffset) / 220}` } : undefined"
    >
    <header
      ref="gestureSurface"
      class="mobile-journal-entry-header shrink-0 bg-[var(--mobile-ledger-header)] text-[color:var(--mobile-ledger-header-text)] [touch-action:pan-x_pan-y]"
      :class="[
        composerExpanded ? 'pt-[var(--native-safe-area-top)]' : 'border-b border-[color:var(--mobile-ledger-header-border)] shadow-[var(--mobile-ledger-header-shadow)]'
      ]"
      @pointerdown.capture="startHeaderSwipe"
      @pointermove.capture="moveHeaderSwipe"
      @pointerup.capture="endHeaderSwipe"
      @pointercancel.capture="cancelHeaderSwipe"
      @lostpointercapture.capture="cancelHeaderSwipe"
      @click.capture="suppressHeaderClickAfterSwipe"
    >
      <div
        class="mobile-journal-entry-header-grid grid h-[var(--mobile-page-header-height)] grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center px-[var(--mobile-page-x)]"
      >
        <UButton
          :icon="entryGestureDirection === 'up' ? 'i-lucide-chevron-up' : entryGestureDirection === 'down' ? 'i-lucide-chevron-down' : composerExpanded ? 'i-lucide-chevron-down' : 'i-lucide-chevron-up'"
          size="xs"
          color="neutral"
          variant="soft"
          :class="['mobile-icon-button mobile-icon-button--header mobile-journal-entry-toggle mobile-vertical-chevron-button justify-self-start transition-transform duration-150 motion-reduce:transition-none', entryGestureDirection ? 'scale-105' : '']"
          :aria-label="composerExpanded ? 'Back to day overview' : 'Open journal workspace'"
          @click="composerExpanded ? returnToOverview() : expandLastWorkspace()"
        />
        <div
          class="flex min-w-0 touch-pan-x items-center justify-center gap-2"
        >
          <UButton
            v-if="!props.example"
            icon="i-lucide-chevron-left"
            size="xs"
            color="neutral"
            variant="ghost"
            class="mobile-icon-button mobile-icon-button--header directional-chevron-button mobile-date-chevron-button mobile-period-chevron-button shrink-0"
            :disabled="uploading"
            aria-label="Previous day"
            @click="navigate(-1)"
          />
          <div class="mobile-journal-entry-header-date flex h-[var(--mobile-page-header-height)] min-w-0 shrink-0 flex-col text-center">
            <span class="min-h-0 flex-1" aria-hidden="true" />
            <p class="mobile-journal-entry-weekday whitespace-nowrap !text-[9px] font-bold uppercase leading-none text-[color:var(--mobile-ledger-header-muted)]"><span>{{ weekdayLabel }}</span></p>
            <span class="min-h-0 flex-[0.5] shrink-0" aria-hidden="true" />
            <h2 class="font-display text-sm font-extrabold leading-none text-[color:var(--mobile-ledger-header-text)]" :aria-label="calendarDateLabel">
              <span class="mobile-journal-entry-date-long" aria-hidden="true">{{ calendarDateLabel }}</span>
              <span class="mobile-journal-entry-date-compact" aria-hidden="true">{{ compactCalendarDateLabel }}</span>
            </h2>
            <span class="min-h-0 flex-1" aria-hidden="true" />
          </div>
          <UButton
            v-if="!props.example"
            icon="i-lucide-chevron-right"
            size="xs"
            color="neutral"
            variant="ghost"
            class="mobile-icon-button mobile-icon-button--header directional-chevron-button mobile-date-chevron-button mobile-period-chevron-button shrink-0"
            :disabled="uploading || !canMoveNext"
            aria-label="Next day"
            @click="navigate(1)"
          />
        </div>
        <UButton
          icon="i-lucide-x"
          color="error"
          variant="soft"
          square
          class="mobile-icon-button mobile-icon-button--header mobile-icon-button--close justify-self-end"
          :loading="uploading"
          aria-label="Close journal entry"
          @click="close"
        />
      </div>
    </header>
    <div
      v-if="composerExpanded"
      ref="workspaceNav"
      class="shrink-0 border-b border-[color:var(--mobile-ledger-header-border)] bg-[var(--mobile-ledger-header)] px-[var(--mobile-page-x)] py-3 shadow-[var(--mobile-ledger-header-shadow)] outline-none"
      tabindex="-1"
    >
        <MobileSegmentedControl
          :model-value="activeWorkspace ?? 'summary'"
          :items="workspaceOptions"
          aria-label="Choose entry workspace"
          kind="tabs"
          block
          class="mx-auto w-full max-w-[17rem]"
          @update:model-value="selectContentTab"
        >
          <template #leading="{ item: option, selected }">
            <span v-if="option.value === 'journal'" class="relative flex size-4 shrink-0 items-center justify-center">
              <UIcon :name="option.icon" class="size-4" aria-hidden="true" />
              <span
                v-if="hasJournalContent"
                class="absolute -right-1 -top-1 size-1.5 rounded-full ring-2"
                :class="selected
                  ? 'bg-[var(--mobile-segmented-selected-text)] ring-[var(--mobile-segmented-selected-bg)]'
                  : 'bg-primary ring-[var(--mobile-segmented-bg)]'"
                aria-hidden="true"
              />
            </span>
            <span
              v-else-if="option.value === 'media' && mediaItems.length"
              class="flex h-5 min-w-5 items-center justify-center rounded-full bg-black/15 px-1 text-micro font-extrabold leading-none text-current tabular-nums ring-1 ring-inset ring-black/10"
              aria-hidden="true"
            >
              {{ mediaItems.length }}
            </span>
            <UIcon v-else :name="option.icon" class="size-4" aria-hidden="true" />
          </template>
        </MobileSegmentedControl>
      </div>

    <div v-if="saveState === 'failed'" class="flex items-center gap-3 border-b border-error/20 bg-error/10 px-[var(--mobile-page-x)] py-2 text-xs text-error">
      <UIcon name="i-lucide-cloud-alert" class="size-4 shrink-0" />
      <span class="min-w-0 flex-1">
        {{ saveError }}
        <template v-if="draftStorage === 'stored' && !saveTooLarge"> Kept on this device until it saves.</template>
        <template v-else-if="draftStorage && draftStorage !== 'stored'"> This device couldn't keep a copy, so keep this entry open until it saves.</template>
      </span>
      <UButton
        label="Retry"
        size="xs"
        color="error"
        variant="ghost"
        class="-my-2 min-h-11 font-bold"
        @click="persistDraft().catch(() => undefined)"
      />
    </div>
    <div v-if="props.loading" class="flex min-h-0 flex-1 flex-col gap-3 px-[var(--mobile-page-x)] py-4" role="status" aria-live="polite">
      <span class="sr-only">Loading this journal day</span>
      <USkeleton class="app-skeleton h-20 w-full rounded-card" />
      <USkeleton class="app-skeleton h-11 w-full rounded-card" />
      <USkeleton class="app-skeleton h-16 w-full rounded-card" />
    </div>
    <div
      v-else-if="!composerExpanded || activeWorkspace === 'summary'"
      ref="overviewPanel"
      class="mobile-journal-overview flex min-h-0 flex-1 flex-col overflow-hidden outline-none"
      tabindex="-1"
      @focusin="handleOverviewFocusIn"
      @focusout="handleOverviewFocusOut"
      aria-label="Day overview"
      data-drawer-gesture-stationary
    >
      <div class="mobile-scroll-surface min-h-0 max-h-full flex-[0_1_auto] overflow-y-auto overscroll-contain">
        <div v-if="props.example" ref="exampleGuide" class="shrink-0">
          <MobileExampleGuide
            label="Example journal entry"
            description="Explore media and long-form writing."
            action-label="Write today"
            placement="internal-header"
            dismissible
            @create="emit('createEntry')"
            @dismiss="emit('dismissExample')"
          />
        </div>
        <div v-else-if="accessArchived" class="shrink-0">
          <MobileExampleGuide
            label="Your free trial has ended"
            description="This entry is read-only."
            action-label="Get Pro"
            placement="internal-header"
            @create="billingPaywall.showArchivedOffer()"
          />
        </div>
        <section class="shrink-0 border-b border-[color:var(--mobile-ledger-divider)] bg-[color:var(--mobile-ledger-card)]">
          <div class="px-[var(--mobile-page-x)] pb-0.5 pt-3 text-center">
            <h3 class="mobile-section-label !text-eyebrow !mb-0">Day summary</h3>
          </div>
          <textarea
            ref="summaryInput"
            v-model="summary"
            :readonly="readOnly"
            rows="1"
            maxlength="500"
            class="mobile-day-summary-input w-full resize-none overflow-hidden bg-transparent px-[var(--mobile-page-x)] py-2 text-base font-medium leading-6 text-[color:var(--mobile-ledger-heading)] outline-none"
            placeholder="How was your day?"
          />
        </section>

        <section v-if="!props.example || visibleMetadataSeries.length || selectedTags.length" class="shrink-0 border-b border-[color:var(--mobile-ledger-divider)] bg-[color:var(--mobile-ledger-card)] px-[var(--mobile-page-x)] py-3">
          <div ref="metadataControls" class="flex flex-wrap items-center justify-center gap-2">
            <MobileJournalMetadataTrigger
              v-for="series in visibleMetadataSeries"
              :key="series.id"
              :label="series.label"
              :value="selectedOption(series.id)?.label"
              :swatch="selectedOption(series.id)?.swatch"
              :disabled="readOnly"
              :aria-label="selectedOption(series.id) ? `${series.label}: ${selectedOption(series.id)!.label}` : `Choose ${series.label}`"
              @click="picker = { type: 'status', seriesId: series.id }"
            />
            <MobileJournalMetadataTrigger
              v-if="!props.example || selectedTags.length"
              label="Tags"
              :value="selectedTags.length ? tagControlLabel : null"
              :swatch="primarySelectedTag?.swatch"
              empty-icon="i-lucide-tags"
              :disabled="readOnly"
              :aria-label="selectedTags.length ? `Tags: ${selectedTags.map(tag => tag.label).join(', ')}` : tagControlLabel"
              @click="picker = { type: 'tags' }"
            />
          </div>
        </section>
      </div>

      <!-- Center within the remaining usable region; reserve system navigation clearance below it once. While typing
           (keyboard up) the row folds away so the summary and Mood/Tags keep the room; it is inert until it returns. -->
      <section
        v-if="!composerExpanded"
        class="flex min-h-[calc(5.5rem+var(--native-safe-area-bottom))] flex-1 items-center justify-center overflow-hidden px-[var(--mobile-page-x)] pb-[calc(0.5rem+var(--native-safe-area-bottom))] pt-2 transition-[flex-grow,min-height,padding,opacity] duration-[250ms] ease-out motion-reduce:transition-none"
        :class="{ '!min-h-0 !grow-0 !py-0 opacity-0': launcherFolded }"
        :inert="launcherFolded || undefined"
      >
        <div
          class="grid h-[4.5rem] w-full shrink-0 grid-cols-2 divide-x divide-[color:var(--mobile-ledger-divider)] overflow-hidden rounded-card border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]"
        >
          <button
            type="button"
            class="flex min-h-0 min-w-0 flex-col items-center justify-center gap-0.5 px-2 py-2 transition-colors hover:bg-[color:var(--mobile-ledger-field)] active:bg-[color:var(--mobile-press-bg)] focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
            :aria-label="mediaItems.length ? `Open media workspace, ${mediaItems.length} items added` : 'Open media workspace'"
            @click="openWorkspace('media')"
          >
            <span class="flex w-full min-w-0 items-center justify-center gap-1.5 text-center">
              <span
                v-if="mediaItems.length"
                class="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full border border-primary/25 bg-primary/15 px-1 text-micro font-extrabold leading-none text-primary"
                aria-hidden="true"
              >
                {{ mediaItems.length }}
              </span>
              <UIcon v-else :name="appIcons.media" class="size-4 shrink-0 text-primary" aria-hidden="true" />
              <span class="truncate text-xs font-bold text-[color:var(--mobile-ledger-heading)]">Media</span>
            </span>
            <span class="block w-full line-clamp-2 text-balance text-center text-micro text-[color:var(--mobile-ledger-muted)]">{{ mediaLauncherDescription }}</span>
          </button>

          <button
            type="button"
            class="flex min-h-0 min-w-0 flex-col items-center justify-center gap-0.5 px-2 py-2 transition-colors hover:bg-[color:var(--mobile-ledger-field)] active:bg-[color:var(--mobile-press-bg)] focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
            :aria-label="hasJournalContent ? 'Open journal workspace, entry added' : 'Open journal workspace'"
            @click="openWorkspace('journal')"
          >
            <span class="flex w-full min-w-0 items-center justify-center gap-1.5 text-center">
              <span class="relative flex size-5 shrink-0 items-center justify-center text-primary">
                <UIcon :name="appIcons.journalEntry" class="size-4" aria-hidden="true" />
                <span
                  v-if="hasJournalContent"
                  class="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-primary ring-2 ring-[color:var(--mobile-ledger-card)]"
                  aria-hidden="true"
                />
              </span>
              <span class="truncate text-xs font-bold text-[color:var(--mobile-ledger-heading)]">Journal</span>
            </span>
            <span class="block w-full line-clamp-2 text-balance text-center text-micro text-[color:var(--mobile-ledger-muted)]">{{ journalLauncherDescription }}</span>
          </button>
        </div>
      </section>
    </div>

    <div v-else class="flex min-h-0 flex-1 flex-col overflow-hidden">
      <ClientOnly v-if="activeWorkspace === 'journal'">
        <div class="flex min-h-0 flex-1 flex-col" :style="journalEditorStyle">
          <UEditor
            v-slot="{ editor }"
            v-model="journalEntry"
            content-type="markdown"
            :starter-kit="JOURNAL_EDITOR_STARTER_KIT"
            :editable="!readOnly"
            :placeholder="{ placeholder: 'What do you want to remember?', mode: 'firstLine' }"
            class="mobile-journal-editor flex min-h-0 flex-1 flex-col bg-[color:var(--mobile-ledger-card)]"
            :ui="{
              root: 'flex min-h-0 flex-1 flex-col',
              content: 'min-h-0 flex-1 overflow-y-auto scroll-pb-[max(5rem,18dvh)] bg-transparent',
              base: 'journal-editor-text min-h-full px-[var(--mobile-page-x)] py-4 pb-[max(2rem,var(--native-safe-area-bottom))] [font-family:var(--journal-editor-font)] [font-size:var(--journal-editor-font-size)] leading-[1.5] text-[color:var(--mobile-ledger-text)] outline-none [&_a]:cursor-pointer [&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_hr]:my-4 [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-[color:var(--journal-editor-divider)]'
            }"
          >
            <div
              v-if="!readOnly"
              data-journal-toolbar
              class="mobile-editor-toolbar-scroll flex shrink-0 items-center overflow-x-auto overscroll-x-contain touch-pan-x border-b border-[color:var(--mobile-ledger-divider)] bg-[color:var(--mobile-ledger-card)]"
              :data-scroll-active="toolbarScrollActive"
              @scroll.passive="revealToolbarScrollbar"
            >
              <div class="flex min-w-max shrink-0 items-center gap-2 px-2 py-2">
                <JournalFontSelect
                  v-model="journalFontModel"
                  :content="mobileSelectContent"
                  :ui="{ content: 'z-[120]' }"
                  size="sm"
                  aria-label="Journal writing font"
                />
                <JournalFontSizeSelect
                  v-model="journalFontSizeModel"
                  :content="mobileSelectContent"
                  :ui="{ content: 'z-[120]' }"
                  size="sm"
                  aria-label="Journal writing font size"
                />
                <UEditorToolbar
                  :editor="editor"
                  :items="editorToolbarItems"
                  size="sm"
                  variant="ghost"
                  class="min-w-max"
                  :ui="{ base: 'w-max flex-nowrap justify-start gap-1 overscroll-x-contain touch-pan-x' }"
                />
              </div>
            </div>
          </UEditor>
        </div>
      </ClientOnly>

      <section v-else class="min-h-0 flex-1 overflow-y-auto bg-[color:var(--mobile-ledger-card)] px-[var(--mobile-page-x)] py-4 pb-[max(1rem,var(--native-safe-area-bottom))]">
        <input v-if="!readOnly" ref="fileInput" type="file" class="hidden" multiple :accept="MEDIA_UPLOAD_ACCEPT" @change="handleFiles">
        <MobileMediaGridHeader
          v-if="!readOnly"
          class="sticky top-0 z-20 mb-3 bg-[color:var(--mobile-ledger-card)] pt-0.5"
          :count="mediaItems.length"
          :limit="MAX_DAY_MEDIA_ITEMS"
          :disabled="uploading || selectingMedia"
          :loading="uploading || selectingMedia"
          @add="openMediaPicker"
        />
        <h3 v-else class="mb-3 text-sm font-semibold text-[color:var(--mobile-ledger-heading)]">Photos and videos · {{ mediaItems.length }}</h3>
        <div v-if="uploading" class="mb-3 rounded-card border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] p-3">
          <MediaUploadProgress :progress="mediaUploadProgress" />
        </div>
        <MobileErrorState v-if="failedUploadFiles.length" class="mb-3" title="Some uploads failed" :message="uploadFailureSummary" role="status" aria-live="polite">
          <div class="col-start-2 min-w-0 text-xs text-error">
            <ul class="space-y-0.5 font-medium">
              <li v-for="(failure, index) in failedUploadFiles" :key="`${failure.file.name}-${failure.stage}-${index}`" class="break-words">
                {{ failure.file.name || 'Unnamed file' }}: {{ failure.reason }}
              </li>
            </ul>
            <div class="mt-1 flex items-center gap-1">
              <UButton label="Retry" size="xs" color="error" variant="ghost" class="min-h-11 font-bold" @click="retryFailedUploads" />
              <UButton label="Clear" size="xs" color="error" variant="ghost" class="min-h-11 font-bold" aria-label="Clear failed uploads" @click="clearUploadFailures" />
            </div>
          </div>
        </MobileErrorState>
        <div v-if="mediaLoading" class="grid grid-cols-2 gap-2.5">
          <USkeleton v-for="index in 4" :key="index" class="aspect-square rounded-card" />
        </div>
        <TransitionGroup v-else tag="div" name="media-grid" move-class="transition-transform duration-200 ease-out motion-reduce:transition-none" class="grid grid-cols-2 gap-2.5">
          <div v-for="(item, index) in mediaItems" :key="item.id" :data-media-id="item.id" class="relative aspect-square overflow-hidden rounded-card bg-[color:var(--mobile-ledger-field)]" :class="mediaDragId === item.id ? 'scale-[0.96] opacity-35 ring-2 ring-primary' : ''">
            <button
              type="button"
              class="h-full w-full touch-pan-y focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
              :aria-label="props.example ? `Open example photo ${index + 1}` : `Open media ${index + 1}. Long press to reorder.`"
              :aria-describedby="!props.example && mediaItems.length > 1 ? 'media-reorder-instructions' : undefined"
              @pointerdown="startMediaPress($event, item.id)"
              @pointermove="moveMediaPress"
              @pointerup="endMediaPress"
              @pointercancel="cancelMediaPress"
              @lostpointercapture="cancelMediaPress"
              @keydown="keyboardReorderMedia($event, item.id)"
              @click="openMediaFromTile(index)"
            >
              <img :src="mediaUrl(item.thumbUrl)" alt="" class="h-full w-full object-cover" loading="lazy" decoding="async">
              <span v-if="item.mediaKind === 'video'" class="absolute inset-0 flex items-center justify-center bg-black/15">
                <UIcon name="i-lucide-play" class="size-6 fill-white text-white" />
              </span>
              <span v-if="item.durationMs" class="absolute bottom-1 left-1 rounded bg-black/65 px-1 py-0.5 text-micro font-bold text-white">
                {{ formatMediaDuration(item.durationMs) }}
              </span>
            </button>
            <UButton
              v-if="!props.example"
              icon="i-lucide-x"
              size="xs"
              color="neutral"
              variant="ghost"
              class="absolute right-1 top-1 size-6 justify-center rounded-full bg-black/65 p-0 text-white before:absolute before:-inset-2.5 hover:bg-black/75"
              :ui="{ base: 'items-center justify-center', leadingIcon: 'size-3.5 shrink-0' }"
              :aria-label="`Remove media ${index + 1}`"
              @click.stop="removeMedia(item)"
            />
          </div>
        </TransitionGroup>
        <div v-if="!mediaLoading && !mediaItems.length" class="flex min-h-24 flex-col items-center justify-center gap-1.5 rounded-card border border-dashed border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] px-4 text-center">
          <UIcon :name="appIcons.media" class="size-5 text-[color:var(--mobile-ledger-muted)]" aria-hidden="true" />
          <p class="text-sm font-semibold text-[color:var(--mobile-ledger-text)]">No media added yet</p>
        </div>
        <p v-if="!props.example && mediaItems.length > 1" id="media-reorder-instructions" class="sr-only">Long press a media item to reorder it. When a media item is focused, use the arrow keys to move it.</p>
        <div v-if="mediaDragPreview" class="pointer-events-none fixed z-[140] aspect-square w-[42vw] max-w-44 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-card border-2 border-primary bg-[color:var(--mobile-ledger-card)] shadow-xl" :style="{ left: `${mediaDragPreview.x}px`, top: `${mediaDragPreview.y}px` }" aria-hidden="true">
          <img :src="mediaUrl(mediaDragPreview.item.thumbUrl)" alt="" class="h-full w-full object-cover">
        </div>
        <MobileErrorState v-if="mediaError" class="relative mt-3 pr-12" title="Media not updated" :message="mediaError" role="alert">
          <UButton icon="i-lucide-x" color="neutral" variant="ghost" square class="mobile-icon-button mobile-icon-button--plain absolute right-3 top-3" aria-label="Dismiss media error" @click="mediaError = ''" />
        </MobileErrorState>
      </section>
    </div>
    </div>
  </MobileAdaptiveModal>
  <MobileJournalPickerSheets v-if="!readOnly" :picker="picker" :status-selections="statusSelections" :tag-ids="tagIds" @close="picker = null" @update:status-selections="statusSelections = $event" @update:tag-ids="tagIds = $event" />
  <AppPhotoSlideshowModal v-model:open="slideshowOpen" v-model:index="slideshowIndex" :items="slideshowItems" mobile title="Media viewer" description="Review media for this day." />
</template>

<style scoped>
.mobile-journal-entry-header-grid { container-type: inline-size; }
.mobile-journal-entry-weekday {
  width: 100%;
}
.mobile-journal-entry-weekday > span {
  display: inline-block;
  letter-spacing: 0.14em;
  margin-inline-end: -0.14em;
}
.mobile-journal-entry-date-compact { display: none; }
@container (max-width: 21.5rem) {
  .mobile-journal-entry-date-long { display: none; }
  .mobile-journal-entry-date-compact { display: inline; }
}
</style>

<style src="./mobile-journal.css"></style>
