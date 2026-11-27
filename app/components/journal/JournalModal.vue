<!--
  Invariants:
  Search/resurfacing links pass webInitialPanel (journal.vue) to open the matching panel; without one the modal infers a default (prefers media). Once the user toggles panels, the initial panel is not reapplied.
  Read-only examples: every mutation, media and save path returns early (isReadonlyExample) and the shared ExampleReadonlyNotice is shown; its Today action opens the real entry.
  T0051 archive (trial ended, no purchase): isReadOnly also covers it, so editing, uploads and reordering stop and a one-line notice opens the Pro offer; removing media stays available (deletes are always allowed).
  Writing font/size apply to the whole long-form entry: 10-24px, default 16px (lib/domain/userPreferences.ts), web line height 1.6; padding after the document and the editor scroll inset keep the active line above the modal edge. Font menu is the fixed JOURNAL_FONT_OPTIONS list (utils/journalTypography.ts); typography triggers size from their longest label (JournalFontSelect/JournalFontSizeSelect).
  Upload progress handed to MediaUploadProgress is a high-water mark: it never moves backwards within a batch.
  Saves go through the saveEntry callback and carry only the fields changed since the confirmed baseline (baseEntry when Today handed over unsaved text, else entry); the baseline moves only by what the server confirmed (T0056).
-->
<script setup lang="ts">
import type { EditorToolbarItem } from '@nuxt/ui';
import { useToast } from '@nuxt/ui/composables/useToast';
import type { DayEntry } from '../../../lib/domain/appData';
import type { ExampleMedia } from '~~/lib/domain/firstLoadExamples';
import { MAX_DAY_MEDIA_ITEMS, dayCoverMedia, formatMediaDuration, type MediaKind, type MediaOriginalNormalization } from '~~/lib/domain/media';
import { mediaItemLimitMessage, mediaSelectionLimitMessage } from '~/utils/mediaItemLimit';
import { createJournalSaveTracker } from '~/utils/journalSaveTracker';
import type { JournalFont, JournalFontSize } from '~~/lib/domain/userPreferences';
import type {
  JournalDayFields, JournalStatusOption, JournalStatusSelections, JournalStatusSeries, JournalSwatch, JournalTag
} from '~~/lib/domain/journal';
import {
  JOURNAL_STATUS_MAX_OPTIONS,
  cloneJournalStatusSeries,
  cloneJournalTags,
  findJournalStatusOption,
  getEnabledJournalStatusSeries,
  journalDayFields,
  normalizeJournalDayMetadata,
  pickAutoJournalTagSwatch,
  resolveJournalTags
} from '~~/lib/domain/journal';
import { journalDotStyle, journalModalSelectedStyle, journalSelectedStyle } from '~~/app/utils/journalUi';
import { appIcons } from '~~/app/utils/appIcons';
import { JOURNAL_EDITOR_STARTER_KIT } from '~~/app/utils/journalEditor';
import { journalFontFamily } from '~~/app/utils/journalTypography';
import { extForType, MEDIA_UPLOAD_ACCEPT, normalizeMediaFile, qrDataUrl } from '~~/app/utils/mediaClient';
import type { MediaUploadProgress as MediaUploadProgressState } from '~/types/mediaUpload';

const MAX_UPLOAD_ATTEMPTS = 3;
const UPLOAD_RETRY_BASE_DELAY_MS = 450;
const UPLOAD_DONE_AUTO_CLEAR_DELAY_MS = 1200;
const MEDIA_STORAGE_KEY_PREFIX = 'tracker.media.v1';
const SLIDESHOW_PRELOAD_LIMIT = 48;
const SLIDESHOW_VIDEO_PRELOAD_LIMIT = 4;
const appApi = useAppApi();
const runtimeConfig = useRuntimeConfig();
const createMultipartUploader = useAppMultipartUpload();
const billingPaywall = useBillingPaywall();
const { status: billingStatus } = useBilling();

const props = defineProps<{
  isOpen: boolean;
  dateKey: string;
  entry?: DayEntry;
  /** The confirmed day when `entry` carries unsaved text handed over from Today (T0056); otherwise `entry` is confirmed. */
  baseEntry?: DayEntry;
  example?: boolean;
  exampleMedia?: ExampleMedia[];
  initialPanel?: 'overview' | 'journal' | 'memories' | null;
  /** Saves the changed fields of a day; resolves true once the server confirmed them, false otherwise. */
  saveEntry?: (patch: Partial<DayEntry>, dateKey: string) => Promise<boolean>;
}>();

const emit = defineEmits<{
  'update:isOpen': [value: boolean];
  close: [];
  createEntry: [];
  clearExample: [];
  'media-count-change': [payload: {
    count: number;
    firstThumbUrl: string | null;
    firstThumbKind: MediaKind | null;
    firstThumbDurationMs: number | null;
    firstThumbWidth: number | null;
    firstThumbHeight: number | null;
  }];
}>();

const summary = ref('');
const journalEntry = ref('');
const statusSelections = ref<JournalStatusSelections>({});
const tagIds = ref<string[]>([]);
const DEFAULT_WORKSPACE_PANEL = 'memories' as const;
const activePanel = ref<'journal' | 'memories' | null>(null);
const lastPanel = ref<'journal' | 'memories'>(DEFAULT_WORKSPACE_PANEL);
const tagPickerOpen = ref(false);
const addMediaPopoverOpen = ref(false);
const suppressCloseSave = ref(false);
const toast = useToast();
const confirmToast = useConfirmationToast();
const supabaseUser = useSupabaseUser();
const { fetchMediaUploadSessionStatus } = useMediaUploadSessionStatus();
const {
  journalFont,
  journalFontSizeWeb,
  journalStatusSeries,
  journalTags,
  setJournalFont,
  setJournalFontSizeWeb,
  setJournalStatusSeries,
  setJournalTags,
  persistNow
} = useUserPreferences();
const { data: journalData, removeMetadataReferences } = useJournalData();

const journalFontModel = computed<JournalFont>({
  get: () => journalFont.value,
  set: (value) => {
    setJournalFont(value);
    void persistNow({ journalFont: value });
  }
});
const journalFontSizeModel = computed<JournalFontSize>({
  get: () => journalFontSizeWeb.value,
  set: (value) => {
    setJournalFontSizeWeb(value);
    void persistNow({ journalFontSizeWeb: value });
  }
});
const journalEditorStyle = computed(() => ({
  '--journal-editor-font': journalFontFamily(journalFont.value),
  '--journal-editor-font-size': `${journalFontSizeWeb.value}px`
}));

type DayMediaItem = {
  id: string;
  mediaKind: MediaKind;
  source: 'desktop' | 'phone';
  createdAt: string;
  originalContentType: string;
  originalFilename?: string | null;
  originalUrl: string;
  thumbUrl: string;
  width: number | null;
  height: number | null;
  aspectRatio: number | null;
  durationMs: number | null;
  posterTimeMs: number | null;
};

type CachedDayMedia = {
  items: DayMediaItem[];
  fetchedAt: number;
};

type UploadStatus = 'queued' | 'preparing' | 'ready' | 'uploading' | 'attaching' | 'done' | 'failed';
type UploadFailureStage = 'preparation' | 'transfer';

type UploadItem = {
  localId: string;
  mediaId: string;
  queueOrder: number;
  file: File;
  originalName: string;
  mediaKind: MediaKind | null;
  status: UploadStatus;
  error: string | null;
  failureStage: UploadFailureStage | null;
  progressOriginal: number;
  progressThumb: number;
  progressOverall: number;
  originalPathname: string | null;
  displayPathname: string | null;
  thumbPathname: string | null;
  preparedOriginal: File | null;
  preparedDisplay: File | null;
  preparedThumb: File | null;
  originalWidth: number | null;
  originalHeight: number | null;
  displayWidth: number | null;
  displayHeight: number | null;
  thumbWidth: number | null;
  thumbHeight: number | null;
  durationMs: number | null;
  posterTimeMs: number | null;
  originalNormalization: MediaOriginalNormalization | null;
  attemptCount: number;
  maxAttempts: number;
};

type PhoneSession = {
  token: string;
  uploadUrl: string;
  absoluteUrl: string;
  expiresAt: number;
  dayDate: string;
};

const authUserId = computed<string | null>(() => {
  const u = supabaseUser.value as any;
  const id = (u?.sub ?? u?.id ?? null) as string | null;
  return typeof id === 'string' && id.length > 0 ? id : null;
});

const isReadonlyExample = computed(() => props.example === true);
// T0051: the archive (trial ended, no purchase) keeps entries viewable; editing and uploads need Pro, media deletes stay.
const accessArchived = useAccessState().archived;
const isReadOnly = computed(() => isReadonlyExample.value || accessArchived.value);
const canUpload = computed(() => !isReadOnly.value && !!authUserId.value && expectedMediaCount.value < MAX_DAY_MEDIA_ITEMS);
const uploadControlsDisabled = computed(() => isReadOnly.value || !authUserId.value);

const exampleMediaItems = computed<DayMediaItem[]>(() => (
  (props.exampleMedia ?? []).map((item) => ({
    id: item.id,
    mediaKind: item.mediaKind,
    source: 'desktop',
    createdAt: props.entry?.createdAt ?? '2024-01-01T00:00:00.000Z',
    originalContentType: item.contentType ?? 'image/jpeg',
    originalUrl: item.originalUrl,
    thumbUrl: item.thumbUrl,
    width: item.width,
    height: item.height,
    aspectRatio: item.aspectRatio,
    durationMs: item.durationMs,
    posterTimeMs: null
  }))
));

const mediaItems = ref<DayMediaItem[]>([]);
const mediaLoading = ref(false);
const mediaError = ref<string | null>(null);

const mediaCache = useState<Record<string, CachedDayMedia>>('journal.media.byDay', () => ({}));
const mediaCacheHydratedUid = useState<string | null>('journal.media.byDay.uid', () => null);

const uploadItems = ref<UploadItem[]>([]);
const uploadQueueRunning = ref(false);
const clearUploadTimers = new Map<string, ReturnType<typeof setTimeout>>();

const phoneSession = ref<PhoneSession | null>(null);
const phoneQr = ref<string | null>(null);
const phoneDialogOpen = ref(false);
const phoneSessionCreating = ref(false);
const phoneSessionError = ref<string | null>(null);
const phoneNowTick = ref(Date.now());
let phoneLocalhostHintShown = false;
let phoneRefreshInFlight = false;
const nextQueueOrder = ref(1);

const slideshowOpen = ref(false);
const slideshowIndex = ref(0);
const slideshowPreloadedUrls = new Set<string>();
const slideshowPreloadImages = new Map<string, HTMLImageElement>();
const slideshowPreloadVideos = new Map<string, HTMLVideoElement>();
const memoryOriginalImageStatus = ref<Record<string, 'loading' | 'ready' | 'failed'>>({});
const memoryRenderedImageStatus = ref<Record<string, 'ready' | 'failed'>>({});
const memoryOriginalPreloadImages = new Map<string, HTMLImageElement>();

const desktopPicker = ref<HTMLInputElement | null>(null);
let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
let syncingFromEntry = false;
const draftTouched = ref(false);
// T0056: saves carry only the fields changed since the confirmed baseline (app/utils/journalSaveTracker.ts).
const saveTracker = createJournalSaveTracker();
// The day the current draft belongs to: saves carry it, so a flush after the date prop changed never lands on the new day.
const draftDateKey = ref(props.dateKey);
const initialPanelSelectionDateKey = ref<string | null>(null);
const initialPanelUserInteracted = ref(false);

const expectedMediaCount = computed(() => Math.max(mediaItems.value.length, props.entry?.mediaCount ?? 0));
const currentMediaSummary = () => mediaSummaryFor(mediaItems.value);
// The day's cover (first photo, else first item) as the list summary shows it.
function mediaSummaryFor(items: DayMediaItem[]) {
  const cover = dayCoverMedia(items);
  return {
    count: items.length,
    firstThumbUrl: cover?.thumbUrl ?? null,
    firstThumbKind: cover?.mediaKind ?? null,
    firstThumbDurationMs: cover?.durationMs ?? null,
    // The cover's dimensions travel with it: they decide the list row's layout.
    firstThumbWidth: cover?.width ?? null,
    firstThumbHeight: cover?.height ?? null
  };
}
const hasJournalContent = computed(() => journalEntry.value.trim().length > 0);
const enabledStatusSeries = computed(() => getEnabledJournalStatusSeries(journalStatusSeries.value));
const resolvedTagLibrary = computed<JournalTag[]>(() => resolveJournalTags(journalTags.value, tagIds.value));
const visibleTagLibrary = computed<JournalTag[]>(() => (
  resolvedTagLibrary.value.filter((tag) => tag.enabled || tagIds.value.includes(tag.id))
));
const tagMenuItems = computed(() => visibleTagLibrary.value.map((tag) => ({
  id: tag.id,
  label: tag.label,
  swatch: tag.swatch
})));
const selectedTagItems = computed<JournalTag[]>(() => (
  tagIds.value
    .map((tagId) => visibleTagLibrary.value.find((tag) => tag.id === tagId) ?? null)
    .filter((tag): tag is JournalTag => Boolean(tag))
));
const panelShellOpen = ref(false);
const panelLeaving = ref(false);
const panelShellActive = computed(() => panelShellOpen.value || panelLeaving.value);
const footerActivePanel = computed(() => (panelShellOpen.value ? activePanel.value : null));
const hasStatusSeries = computed(() => enabledStatusSeries.value.length > 0);
const photoSkeletonCount = computed(() => Math.max(3, Math.min(8, expectedMediaCount.value || 3)));
const slideshowItems = computed(() => mediaItems.value.map((item) => ({
  id: item.id,
  url: withCacheVersion(item.originalUrl, item.createdAt),
  posterUrl: withCacheVersion(item.thumbUrl, item.createdAt),
  kind: item.mediaKind,
  contentType: item.originalContentType,
  downloadName: item.originalFilename,
  durationMs: item.durationMs,
  alt: ''
})));
const modalContentClass = computed(() => (
  `w-[calc(100vw-1.5rem)] max-w-[calc(100vw-1.5rem)] !top-[11dvh] !-translate-y-0 !p-0 !overflow-visible !rounded-none border-0 bg-transparent shadow-none ring-0 transition-[width] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[width] sm:max-w-none ${
    panelShellOpen.value
      ? 'sm:w-[min(76rem,calc(100vw-1.5rem))]'
      : 'sm:w-[min(26.5rem,calc(100vw-1.5rem))]'
  }`
));
const modalViewportClass = computed(() => 'w-full overflow-visible');
const modalShellClass = computed(() => (
  'grid w-full grid-cols-1 gap-0 md:grid-cols-[minmax(22rem,26.5rem)_minmax(18rem,1fr)] md:items-start'
));
const corePaneClass = computed(() => 'relative w-full md:self-start');
const coreSurfaceClass = computed(() => (
  panelShellActive.value
    ? 'relative z-10 overflow-hidden rounded-l-card rounded-r-none bg-[color:var(--habit-modal-flat-bg)] shadow-xl md:shadow-none md:after:pointer-events-none md:after:absolute md:after:bottom-0 md:after:right-0 md:after:top-0 md:after:w-px md:after:bg-[color:var(--app-soft-secondary-bg)]'
    : 'overflow-hidden rounded-card bg-[color:var(--habit-modal-flat-bg)] shadow-xl'
));
const coreBodyClass = computed(() => (
  'flex flex-col px-4 py-3.5 sm:px-5'
));
const extensionPaneClass = computed(() => (
  'min-h-0 w-full self-start md:min-w-0 md:w-full md:self-start'
));
const extensionPanelClass = computed(() => (
  'flex min-h-0 flex-1 flex-col overflow-hidden rounded-card bg-[color:var(--habit-modal-flat-bg)] shadow-xl md:rounded-tl-none md:h-[78dvh] md:max-h-[78dvh] md:shadow-none'
));
const CAPTURE_GRID_GAP_PX = 12;
const CAPTURE_MODAL_EXPANDED_WIDTH_REM = 76;
const CAPTURE_MODAL_CORE_WIDTH_REM = 26.5;
const CAPTURE_MODAL_SIDE_MARGIN_PX = 24;
const CAPTURE_FALLBACK_ASPECT_RATIO = 1;
const CAPTURE_MIN_TILE_ASPECT_RATIO = 0.72;
const CAPTURE_THREE_COLUMN_MIN_COUNT = 9;
const CAPTURE_TWO_COLUMN_MAX_HEIGHT_MULTIPLIER = 1.55;
const captureGridViewportRef = ref<HTMLElement | null>(null);
const captureGridColumns = ref<2 | 3>(2);
const captureGridLayoutReady = ref(false);
const captureGridWrapClass = computed(() => 'overflow-y-auto pr-1');
const captureGridContentClass = computed(() => (
  captureGridLayoutReady.value ? 'opacity-100' : 'pointer-events-none opacity-0'
));
const mediaDragState = ref<{
  id: string;
  overId: string | null;
  after: boolean;
} | null>(null);

let captureGridMeasureRaf: number | null = null;
let activeMediaRequestId = 0;

function originalMediaUrl(item: DayMediaItem) {
  return withCacheVersion(item.originalUrl, item.createdAt);
}

function thumbMediaUrl(item: DayMediaItem) {
  return withCacheVersion(item.thumbUrl, item.createdAt);
}

function resetMemoryOriginalPreloadState() {
  memoryOriginalImageStatus.value = {};
  memoryRenderedImageStatus.value = {};
  memoryOriginalPreloadImages.clear();
}

function rememberMemoryOriginalStatus(url: string, status: 'loading' | 'ready' | 'failed') {
  memoryOriginalImageStatus.value = {
    ...memoryOriginalImageStatus.value,
    [url]: status
  };
}

function preloadMemoryOriginal(item: DayMediaItem) {
  if (!import.meta.client) return;
  if (item.mediaKind === 'video') return;
  const url = originalMediaUrl(item);
  const current = memoryOriginalImageStatus.value[url];
  if (current === 'loading' || current === 'ready') return;

  rememberMemoryOriginalStatus(url, 'loading');
  const image = new Image();
  image.decoding = 'async';
  image.loading = 'eager';
  image.src = url;
  image.onload = () => {
    if (memoryOriginalPreloadImages.get(url) !== image) return;
    rememberMemoryOriginalStatus(url, 'ready');
  };
  image.onerror = () => {
    if (memoryOriginalPreloadImages.get(url) !== image) return;
    rememberMemoryOriginalStatus(url, 'failed');
  };
  memoryOriginalPreloadImages.set(url, image);
}

function primeMemoryOriginalPreload(items: DayMediaItem[] = mediaItems.value) {
  if (!import.meta.client || !items.length) return;
  for (const item of items) {
    preloadMemoryOriginal(item);
  }
  primeMemoryVideoMetadataPreload(items);
}

function renderedMemoryUrl(item: DayMediaItem) {
  return item.mediaKind === 'video' ? thumbMediaUrl(item) : originalMediaUrl(item);
}

function rememberMemoryRenderedStatus(url: string, status: 'ready' | 'failed') {
  memoryRenderedImageStatus.value = {
    ...memoryRenderedImageStatus.value,
    [url]: status
  };
}

function isMemoryOriginalResolved(item: DayMediaItem) {
  const status = memoryRenderedImageStatus.value[renderedMemoryUrl(item)];
  return status === 'ready' || status === 'failed';
}

function memoryGalleryTileSrc(item: DayMediaItem) {
  return renderedMemoryUrl(item);
}

function handleMemoryGalleryTileLoad(item: DayMediaItem) {
  const renderedUrl = renderedMemoryUrl(item);
  if (item.mediaKind !== 'video') {
    rememberMemoryOriginalStatus(originalMediaUrl(item), 'ready');
  }
  if (!import.meta.client) {
    rememberMemoryRenderedStatus(renderedUrl, 'ready');
    return;
  }
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      rememberMemoryRenderedStatus(renderedUrl, 'ready');
    });
  });
}

function handleMemoryGalleryTileError(item: DayMediaItem) {
  const renderedUrl = renderedMemoryUrl(item);
  if (item.mediaKind !== 'video') {
    rememberMemoryOriginalStatus(originalMediaUrl(item), 'failed');
  }
  rememberMemoryRenderedStatus(renderedUrl, 'failed');
}

function isVideoMediaItem(item: DayMediaItem) {
  return item.mediaKind === 'video';
}

function mediaDurationLabel(durationMs: number | null | undefined) {
  return formatMediaDuration(durationMs);
}

function memoryGalleryTilePriority(index: number) {
  return index < 4 ? 'high' : 'auto';
}

function shouldShowMemoryGallerySkeletons() {
  return mediaItems.value.length === 0
    && !mediaError.value
    && (mediaLoading.value || expectedMediaCount.value > 0);
}

function normalizedCaptureAspectRatio(item: DayMediaItem) {
  if (typeof item.aspectRatio === 'number' && Number.isFinite(item.aspectRatio) && item.aspectRatio > 0) {
    return item.aspectRatio;
  }
  if (typeof item.width === 'number' && typeof item.height === 'number' && item.width > 0 && item.height > 0) {
    return item.width / item.height;
  }
  return CAPTURE_FALLBACK_ASPECT_RATIO;
}

function displayedCaptureAspectRatio(item: DayMediaItem) {
  return Math.max(CAPTURE_MIN_TILE_ASPECT_RATIO, normalizedCaptureAspectRatio(item));
}

function captureTileAspectStyle(item: DayMediaItem) {
  return {
    aspectRatio: String(displayedCaptureAspectRatio(item))
  };
}

type CaptureGridItem = { item: DayMediaItem; index: number };

const captureGridItems = computed<CaptureGridItem[]>(() => (
  mediaItems.value.map((item, index) => ({ item, index }))
));

function buildCaptureMasonryColumns(items: CaptureGridItem[], columnCount: number) {
  const columns: CaptureGridItem[][] = Array.from({ length: columnCount }, () => []);
  const columnHeights = Array.from({ length: columnCount }, () => 0);

  items.forEach((item) => {
    const nextColumn = columnHeights.reduce(
      (shortestIndex, height, index) => (height < columnHeights[shortestIndex]! ? index : shortestIndex),
      0
    );
    columns[nextColumn]!.push(item);
    columnHeights[nextColumn] += 1 / displayedCaptureAspectRatio(item.item);
  });

  return columns;
}

const captureMasonryColumns = computed(() => (
  buildCaptureMasonryColumns(captureGridItems.value, captureGridColumns.value)
));

function estimateCaptureMasonryHeight(width: number, columnCount: number) {
  if (!mediaItems.value.length) return 0;

  const columnWidth = (width - CAPTURE_GRID_GAP_PX * (columnCount - 1)) / columnCount;
  const estimatedHeights = Array.from({ length: columnCount }, () => 0);

  mediaItems.value.forEach((item) => {
    const nextColumn = estimatedHeights.reduce(
      (shortestIndex, height, index) => (height < estimatedHeights[shortestIndex]! ? index : shortestIndex),
      0
    );
    const itemHeight = columnWidth / displayedCaptureAspectRatio(item);
    if (estimatedHeights[nextColumn]! > 0) estimatedHeights[nextColumn] += CAPTURE_GRID_GAP_PX;
    estimatedHeights[nextColumn] += itemHeight;
  });

  return Math.max(...estimatedHeights);
}

function captureGridVisible() {
  return props.isOpen && activePanel.value === 'memories' && mediaItems.value.length > 0;
}

function captureMeasurementWidth(viewport: HTMLElement) {
  const currentWidth = viewport.clientWidth;
  if (!panelShellOpen.value || !window.matchMedia('(min-width: 768px)').matches) {
    return currentWidth;
  }

  const rootFontSize = Number.parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
  const finalModalWidth = Math.min(
    CAPTURE_MODAL_EXPANDED_WIDTH_REM * rootFontSize,
    window.innerWidth - CAPTURE_MODAL_SIDE_MARGIN_PX
  );
  const parentStyle = viewport.parentElement ? window.getComputedStyle(viewport.parentElement) : null;
  const parentPaddingX = parentStyle
    ? (Number.parseFloat(parentStyle.paddingLeft) || 0) + (Number.parseFloat(parentStyle.paddingRight) || 0)
    : 0;
  const finalPanelContentWidth = finalModalWidth - (CAPTURE_MODAL_CORE_WIDTH_REM * rootFontSize) - parentPaddingX;

  return Math.max(currentWidth, Math.floor(finalPanelContentWidth));
}

function measureCaptureGridColumns() {
  if (!captureGridVisible()) {
    captureGridColumns.value = 2;
    captureGridLayoutReady.value = false;
    return;
  }

  const viewport = captureGridViewportRef.value;
  if (!viewport) {
    captureGridLayoutReady.value = false;
    return;
  }

  const width = captureMeasurementWidth(viewport);
  const height = viewport.clientHeight;
  if (width <= 0 || height <= 0) {
    captureGridLayoutReady.value = false;
    return;
  }

  const twoColumnHeight = estimateCaptureMasonryHeight(width, 2);
  const shouldUseThreeColumns = mediaItems.value.length >= CAPTURE_THREE_COLUMN_MIN_COUNT
    && twoColumnHeight > height * CAPTURE_TWO_COLUMN_MAX_HEIGHT_MULTIPLIER;

  captureGridColumns.value = shouldUseThreeColumns ? 3 : 2;
  captureGridLayoutReady.value = true;
}

function scheduleCaptureGridMeasure(reset = false) {
  if (!import.meta.client) return;
  if (reset && captureGridVisible()) {
    captureGridLayoutReady.value = false;
  }
  if (captureGridMeasureRaf != null) {
    window.cancelAnimationFrame(captureGridMeasureRaf);
  }
  captureGridMeasureRaf = window.requestAnimationFrame(() => {
    captureGridMeasureRaf = null;
    measureCaptureGridColumns();
  });
}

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
] satisfies EditorToolbarItem[][];

const selectedPanelLabel = computed(() => (
  activePanel.value === 'memories' ? 'Media' : 'Journal'
));

const uploadCounters = computed(() => {
  let queued = 0;
  let active = 0;
  let done = 0;
  let failed = 0;
  for (const item of uploadItems.value) {
    if (item.status === 'queued') queued += 1;
    if (item.status === 'preparing' || item.status === 'ready' || item.status === 'uploading' || item.status === 'attaching') active += 1;
    if (item.status === 'done') done += 1;
    if (item.status === 'failed') failed += 1;
  }
  return { queued, active, done, failed, total: uploadItems.value.length };
});

const rawUploadProgress = computed(() => {
  const total = uploadItems.value.length;
  if (!total) return 0;
  const sum = uploadItems.value.reduce((acc, item) => acc + item.progressOverall, 0);
  return Math.min(100, Math.round(sum / total));
});
// The shared progress bar must never move backwards within a batch (e.g. when an
// item restarts or a new file joins); reset only once the batch is cleared.
const uploadProgressHighWater = ref(0);
watch(rawUploadProgress, (value) => {
  uploadProgressHighWater.value = uploadItems.value.length ? Math.max(uploadProgressHighWater.value, value) : 0;
});
const uploadOverallProgress = computed(() => (uploadItems.value.length ? Math.max(rawUploadProgress.value, uploadProgressHighWater.value) : 0));

const failedUploadItems = computed(() => uploadItems.value.filter((item) => item.status === 'failed'));

const journalMediaUploadProgress = computed<MediaUploadProgressState>(() => {
  const counters = uploadCounters.value;
  const stage = counters.failed > 0 && counters.active === 0 && counters.queued === 0
    ? 'failed'
    : counters.active > 0
      ? 'uploading'
      : counters.queued > 0
        ? 'preparing'
        : 'complete';
  return {
    completed: counters.done,
    total: counters.total,
    percent: uploadOverallProgress.value,
    stage
  };
});

const phoneSessionExpired = computed(() => {
  const now = phoneNowTick.value;
  const s = phoneSession.value;
  if (!s) return false;
  return now >= s.expiresAt;
});

const draftFields = (): JournalDayFields => journalDayFields({
  text: summary.value,
  journalEntry: journalEntry.value,
  statusSelections: statusSelections.value,
  tagIds: tagIds.value
});

const emitSaveIfChanged = () => {
  if (isReadOnly.value || !props.saveEntry) return;
  const save = saveTracker.begin(draftFields());
  if (!save) return;
  // Not saved: those fields count as unsent again, so the next save carries them (the page keeps a Retry toast).
  void props.saveEntry(save.patch, draftDateKey.value).then(saved => (saved ? save.confirm() : save.fail()));
};

const clearAutosaveTimer = () => {
  if (!autosaveTimer) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
};

const scheduleAutosave = () => {
  if (!props.isOpen || syncingFromEntry || isReadOnly.value) return;
  clearAutosaveTimer();
  autosaveTimer = setTimeout(() => {
    autosaveTimer = null;
    emitSaveIfChanged();
  }, 650);
};

const flushAutosave = () => {
  clearAutosaveTimer();
  emitSaveIfChanged();
};

const syncDraftFromEntry = (entry?: DayEntry, opts: { resetPanelShell?: boolean } = {}) => {
  const resetPanelShell = opts.resetPanelShell ?? false;
  syncingFromEntry = true;
  draftDateKey.value = props.dateKey;
  const metadata = normalizeJournalDayMetadata(entry ?? {});
  summary.value = entry?.text ?? '';
  journalEntry.value = entry?.journalEntry ?? '';
  statusSelections.value = { ...metadata.statusSelections };
  tagIds.value = [...metadata.tagIds];
  if (resetPanelShell) {
    activePanel.value = null;
    panelShellOpen.value = false;
    panelLeaving.value = false;
  }
  draftTouched.value = false;
  saveTracker.reset(journalDayFields(props.baseEntry ?? entry));
  queueMicrotask(() => {
    syncingFromEntry = false;
    // Text handed over unsaved from Today is a pending change: save it like an edit.
    if (saveTracker.hasPending(draftFields())) scheduleAutosave();
  });
};

const selectStatus = (seriesId: string, rawValue: unknown) => {
  if (isReadOnly.value) return;
  const optionId = typeof rawValue === 'string'
    ? rawValue
    : rawValue && typeof rawValue === 'object' && 'value' in rawValue
      ? String((rawValue as { value?: unknown }).value ?? '')
      : '';

  if (optionId && optionId !== STATUS_NONE_VALUE) {
    statusSelections.value = {
      ...statusSelections.value,
      [seriesId]: optionId
    };
  } else {
    const { [seriesId]: _removed, ...rest } = statusSelections.value;
    statusSelections.value = rest;
  }
};

const statusOptionForSeries = (seriesId: string) => (
  findJournalStatusOption(enabledStatusSeries.value, seriesId, statusSelections.value[seriesId])
);
const togglePanel = (panel: 'journal' | 'memories') => {
  initialPanelUserInteracted.value = true;
  if (panelShellOpen.value && activePanel.value === panel) {
    panelLeaving.value = true;
    panelShellOpen.value = false;
    return;
  }
  panelLeaving.value = false;
  panelShellOpen.value = true;
  lastPanel.value = panel;
  activePanel.value = panel;
};

const openDefaultPanel = () => {
  panelLeaving.value = false;
  panelShellOpen.value = true;
  activePanel.value = lastPanel.value;
};

const selectInitialPanel = () => {
  if (!props.isOpen || initialPanelUserInteracted.value) return;

  const requestedPanel = props.initialPanel;
  if (requestedPanel === 'overview') {
    activePanel.value = null;
    panelShellOpen.value = false;
    panelLeaving.value = false;
    initialPanelSelectionDateKey.value = props.dateKey;
    return;
  }

  const hasExtendedJournal = journalEntry.value.trim().length > 0;
  const hasExtendedMemories = expectedMediaCount.value > 0;

  if (!requestedPanel && !hasExtendedJournal && !hasExtendedMemories) return;

  const targetPanel: 'journal' | 'memories' = requestedPanel ?? (hasExtendedMemories ? 'memories' : 'journal');
  if (
    initialPanelSelectionDateKey.value === props.dateKey
    && panelShellOpen.value
    && activePanel.value === targetPanel
  ) {
    return;
  }

  lastPanel.value = targetPanel;
  activePanel.value = targetPanel;
  panelShellOpen.value = true;
  panelLeaving.value = false;
  initialPanelSelectionDateKey.value = props.dateKey;
};

const toggleWorkspacePanel = () => {
  initialPanelUserInteracted.value = true;
  if (panelShellOpen.value) {
    panelLeaving.value = true;
    panelShellOpen.value = false;
    return;
  }
  openDefaultPanel();
};

const handlePanelAfterLeave = () => {
  panelLeaving.value = false;
};

const open = computed({
  get: () => props.isOpen,
  set: (value) => emit('update:isOpen', value)
});

const dateInfo = computed(() => {
  const [year, month, day] = props.dateKey.split('-').map((v) => parseInt(v, 10));
  const dateObj = new Date(year ?? 2024, (month ?? 1) - 1, day ?? 1);
  return {
    weekday: dateObj.toLocaleDateString('en-US', { weekday: 'long' }),
    monthName: dateObj.toLocaleDateString('en-US', { month: 'long' }),
    dayNum: day,
    year
  };
});

const STATUS_NONE_VALUE = '__journal-status-none__';
const INLINE_STATUS_MAX_OPTIONS = JOURNAL_STATUS_MAX_OPTIONS;

type InlineDeleteCandidate =
  | { kind: 'status'; seriesId: string; optionId: string; label: string }
  | { kind: 'tag'; tagId: string; label: string };
type InlineDeleteTarget = InlineDeleteCandidate & { used: boolean };

const statusPickerOpenSeriesId = ref<string | null>(null);
const statusEditSeriesId = ref<string | null>(null);
const statusSeriesDraft = ref<JournalStatusSeries | null>(null);
const tagEditMode = ref(false);
const tagDraft = ref<JournalTag[]>([]);
const inlineEditorError = ref<string | null>(null);
const inlineEditorSaving = ref(false);
const deletedStatusOptions = ref<Array<{ seriesId: string; optionId: string }>>([]);
const deletedTagIds = ref<string[]>([]);
const pendingMetadataDelete = ref<InlineDeleteTarget | null>(null);
const draftDrag = ref<{ kind: 'status' | 'tag'; index: number } | null>(null);

const makeInlineId = (prefix: string) => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`.slice(0, 48);
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.round(Math.random() * 1000)}`.slice(0, 48);
};

const normalizeInlineLabel = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 40).trim();

const uniqueLabel = (base: string, existingLabels: string[]) => {
  const existing = new Set(existingLabels.map((label) => normalizeInlineLabel(label).toLocaleLowerCase()).filter(Boolean));
  let index = existingLabels.length + 1;
  let candidate = `${base} ${index}`;
  while (existing.has(candidate.toLocaleLowerCase())) {
    index += 1;
    candidate = `${base} ${index}`;
  }
  return candidate;
};

const autoSwatchForItems = (items: Array<Pick<JournalTag, 'id' | 'swatch'>>, seed: string): JournalSwatch =>
  pickAutoJournalTagSwatch(items, seed);

const resetInlineStatusEdit = () => {
  statusEditSeriesId.value = null;
  statusSeriesDraft.value = null;
  inlineEditorError.value = null;
  deletedStatusOptions.value = [];
  draftDrag.value = null;
};

const resetInlineTagEdit = () => {
  tagEditMode.value = false;
  tagDraft.value = [];
  inlineEditorError.value = null;
  deletedTagIds.value = [];
  draftDrag.value = null;
};

const setStatusPickerOpen = (seriesId: string, value: boolean) => {
  if (isReadOnly.value) return;
  statusPickerOpenSeriesId.value = value ? seriesId : null;
  if (!value && statusEditSeriesId.value === seriesId) {
    resetInlineStatusEdit();
  }
};

const setTagPickerOpen = (value: boolean) => {
  if (isReadOnly.value) return;
  tagPickerOpen.value = value;
  if (!value) {
    resetInlineTagEdit();
  }
};

const beginStatusEdit = (series: JournalStatusSeries) => {
  statusEditSeriesId.value = series.id;
  statusSeriesDraft.value = cloneJournalStatusSeries([series])[0] ?? null;
  inlineEditorError.value = null;
  deletedStatusOptions.value = [];
};

const beginTagEdit = () => {
  tagEditMode.value = true;
  tagDraft.value = cloneJournalTags(journalTags.value);
  inlineEditorError.value = null;
  deletedTagIds.value = [];
};

const addStatusDraftOption = () => {
  const draft = statusSeriesDraft.value;
  if (!draft) return;
  if (draft.options.length >= INLINE_STATUS_MAX_OPTIONS) {
    inlineEditorError.value = `A status group can have at most ${INLINE_STATUS_MAX_OPTIONS} options.`;
    return;
  }
  const label = uniqueLabel('Status', draft.options.map((option) => option.label));
  const option: JournalStatusOption = {
    id: makeInlineId('option'),
    label,
    swatch: autoSwatchForItems(draft.options, label),
    sortOrder: draft.options.length
  };
  draft.options = [...draft.options, option];
  inlineEditorError.value = null;
};

const addTagDraft = () => {
  const label = uniqueLabel('Tag', tagDraft.value.map((tag) => tag.label));
  const tag: JournalTag = {
    id: makeInlineId('tag'),
    label,
    swatch: autoSwatchForItems(tagDraft.value, label),
    enabled: true,
    sortOrder: tagDraft.value.length
  };
  tagDraft.value = [...tagDraft.value, tag];
  inlineEditorError.value = null;
};

const applyMetadataDraftDeletion = (target: InlineDeleteCandidate) => {
  if (target.kind === 'status' && statusSeriesDraft.value?.id === target.seriesId) {
    statusSeriesDraft.value.options = statusSeriesDraft.value.options.filter((option) => option.id !== target.optionId);
    if (!deletedStatusOptions.value.some((item) => item.seriesId === target.seriesId && item.optionId === target.optionId)) {
      deletedStatusOptions.value = [...deletedStatusOptions.value, { seriesId: target.seriesId, optionId: target.optionId }];
    }
  }

  if (target.kind === 'tag') {
    tagDraft.value = tagDraft.value.filter((tag) => tag.id !== target.tagId);
    if (!deletedTagIds.value.includes(target.tagId)) {
      deletedTagIds.value = [...deletedTagIds.value, target.tagId];
    }
  }

  inlineEditorError.value = null;
};

const hasLoadedMetadataUsage = (target: InlineDeleteCandidate) => journalData.value.days.some((day) => {
  if (target.kind === 'status') {
    return day.statusSelections?.[target.seriesId] === target.optionId;
  }
  return Array.isArray(day.tagIds) && day.tagIds.includes(target.tagId);
});

const hasConfirmedMetadataUsage = async (target: InlineDeleteCandidate) => {
  try {
    const query = target.kind === 'status'
      ? { kind: target.kind, seriesId: target.seriesId, optionId: target.optionId }
      : { kind: target.kind, tagId: target.tagId };
    const result = await appApi.fetchApi<{ usedDays: number }>('/api/journal/metadata-usage', { query });
    return Number(result.usedDays) > 0;
  } catch {
    return hasLoadedMetadataUsage(target);
  }
};

const requestMetadataDelete = async (target: InlineDeleteCandidate) => {
  const persisted = target.kind === 'status'
    ? journalStatusSeries.value.some((series) => series.id === target.seriesId && series.options.some((option) => option.id === target.optionId))
    : journalTags.value.some((tag) => tag.id === target.tagId);
  if (persisted) {
    pendingMetadataDelete.value = { ...target, used: await hasConfirmedMetadataUsage(target) };
    return;
  }
  applyMetadataDraftDeletion(target);
};

const requestDeleteStatusOption = async (option: JournalStatusOption) => {
  const draft = statusSeriesDraft.value;
  if (!draft) return;
  if (draft.options.length <= 2) {
    inlineEditorError.value = 'A status group needs at least two options.';
    return;
  }
  await requestMetadataDelete({
    kind: 'status',
    seriesId: draft.id,
    optionId: option.id,
    label: option.label
  });
};

const requestDeleteTag = async (tag: JournalTag) => {
  await requestMetadataDelete({
    kind: 'tag',
    tagId: tag.id,
    label: tag.label
  });
};

const confirmDeleteMetadata = () => {
  const target = pendingMetadataDelete.value;
  if (!target) return;
  applyMetadataDraftDeletion(target);
  pendingMetadataDelete.value = null;
};

const startDraftDrag = (kind: 'status' | 'tag', index: number, event: DragEvent) => {
  draftDrag.value = { kind, index };
  event.dataTransfer?.setData('text/plain', `${kind}:${index}`);
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
  }
};

const reorderList = <T,>(items: T[], from: number, to: number) => {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  const next = items.slice();
  const [moved] = next.splice(from, 1);
  if (!moved) return items;
  next.splice(to, 0, moved);
  return next;
};

const dropDraftItem = (kind: 'status' | 'tag', to: number) => {
  const drag = draftDrag.value;
  draftDrag.value = null;
  if (!drag || drag.kind !== kind) return;

  if (kind === 'status' && statusSeriesDraft.value) {
    statusSeriesDraft.value.options = reorderList(statusSeriesDraft.value.options, drag.index, to)
      .map((option, index) => ({ ...option, sortOrder: index }));
  }

  if (kind === 'tag') {
    tagDraft.value = reorderList(tagDraft.value, drag.index, to)
      .map((tag, index) => ({ ...tag, sortOrder: index }));
  }
};

const validateStatusDraft = () => {
  const draft = statusSeriesDraft.value;
  if (!draft) throw new Error('No status group is being edited.');
  const nextLabel = normalizeInlineLabel(draft.label);
  if (!nextLabel) throw new Error('Status title cannot be empty.');
  const duplicateSeriesLabel = journalStatusSeries.value.some((series) => (
    series.id !== draft.id && normalizeInlineLabel(series.label).toLocaleLowerCase() === nextLabel.toLocaleLowerCase()
  ));
  if (duplicateSeriesLabel) throw new Error(`A status titled ${nextLabel} already exists.`);
  const labels = new Set<string>();
  const options = draft.options.map((option, index) => {
    const label = normalizeInlineLabel(option.label);
    if (!label) throw new Error('Every status needs a name.');
    const key = label.toLocaleLowerCase();
    if (labels.has(key)) throw new Error(`Duplicate status name: ${label}.`);
    labels.add(key);
    return { ...option, label, sortOrder: index };
  });
  if (options.length < 2) throw new Error('A status group needs at least two options.');
  return { ...draft, label: nextLabel, options };
};

const validateTagDraft = () => {
  const labels = new Set<string>();
  return tagDraft.value.map((tag, index) => {
    const label = normalizeInlineLabel(tag.label);
    if (!label) throw new Error('Every tag needs a name.');
    const key = label.toLocaleLowerCase();
    if (labels.has(key)) throw new Error(`Duplicate tag name: ${label}.`);
    labels.add(key);
    return { ...tag, label, enabled: true, sortOrder: index };
  });
};

const applyDeletedMetadataToCurrentDraft = (payload: {
  statusOptions?: Array<{ seriesId: string; optionId: string }>;
  tagIds?: string[];
}) => {
  const statusOptions = payload.statusOptions ?? [];
  if (statusOptions.length > 0) {
    let nextSelections = { ...statusSelections.value };
    for (const item of statusOptions) {
      if (nextSelections[item.seriesId] === item.optionId) {
        const { [item.seriesId]: _removed, ...rest } = nextSelections;
        nextSelections = rest;
      }
    }
    statusSelections.value = nextSelections;
  }

  const tagIdsToRemove = new Set(payload.tagIds ?? []);
  if (tagIdsToRemove.size > 0) {
    tagIds.value = tagIds.value.filter((tagId) => !tagIdsToRemove.has(tagId));
  }
};

const cleanupDeletedMetadata = async (payload: {
  statusOptions?: Array<{ seriesId: string; optionId: string }>;
  tagIds?: string[];
}) => {
  const statusOptions = payload.statusOptions ?? [];
  const tags = payload.tagIds ?? [];
  if (statusOptions.length === 0 && tags.length === 0) return;

  await appApi.fetchApi('/api/journal/metadata-cleanup', {
    method: 'POST',
    body: { statusOptions, tagIds: tags }
  });
  removeMetadataReferences({ statusOptions, tagIds: tags });
  applyDeletedMetadataToCurrentDraft({ statusOptions, tagIds: tags });
};

const saveStatusEditor = async () => {
  inlineEditorError.value = null;
  inlineEditorSaving.value = true;
  try {
    const nextSeries = validateStatusDraft();
    const cleanupPayload = { statusOptions: deletedStatusOptions.value };
    await cleanupDeletedMetadata(cleanupPayload);
    setJournalStatusSeries(journalStatusSeries.value.map((series) => (
      series.id === nextSeries.id ? nextSeries : series
    )));
    await persistNow();
    setStatusPickerOpen(nextSeries.id, false);
  } catch (error) {
    inlineEditorError.value = error instanceof Error ? error.message : 'Could not save statuses.';
  } finally {
    inlineEditorSaving.value = false;
  }
};

const saveTagEditor = async () => {
  inlineEditorError.value = null;
  inlineEditorSaving.value = true;
  try {
    const nextTags = validateTagDraft();
    const cleanupPayload = { tagIds: deletedTagIds.value };
    await cleanupDeletedMetadata(cleanupPayload);
    setJournalTags(nextTags);
    await persistNow();
    setTagPickerOpen(false);
  } catch (error) {
    inlineEditorError.value = error instanceof Error ? error.message : 'Could not save tags.';
  } finally {
    inlineEditorSaving.value = false;
  }
};

const toggleTagSelection = (tagId: string) => {
  if (isReadOnly.value) return;
  if (tagIds.value.includes(tagId)) {
    tagIds.value = tagIds.value.filter((value) => value !== tagId);
    return;
  }
  tagIds.value = [...tagIds.value, tagId];
};

function mediaStorageKey(uid: string) {
  return `${MEDIA_STORAGE_KEY_PREFIX}.${uid}`;
}

function readPersistedMedia(uid: string): Record<string, CachedDayMedia> {
  if (!import.meta.client) return {};
  try {
    const raw = localStorage.getItem(mediaStorageKey(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CachedDayMedia>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, CachedDayMedia> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
      const items = Array.isArray(v?.items) ? v.items : [];
      const fetchedAt = Number(v?.fetchedAt);
      if (!Number.isFinite(fetchedAt)) continue;
      out[k] = { items: items as DayMediaItem[], fetchedAt };
    }
    return out;
  } catch {
    console.warn('[JournalModal] media_cache_read_failed');
    return {};
  }
}

function persistMediaCache() {
  if (!import.meta.client) return;
  const uid = mediaCacheHydratedUid.value;
  if (!uid) return;
  try {
    localStorage.setItem(mediaStorageKey(uid), JSON.stringify(mediaCache.value));
  } catch {
    console.warn('[JournalModal] media_cache_write_failed');
  }
}

function hydrateMediaCache(uid: string | null) {
  if (!uid) {
    mediaCacheHydratedUid.value = null;
    mediaCache.value = {};
    return;
  }
  if (mediaCacheHydratedUid.value === uid) return;
  mediaCacheHydratedUid.value = uid;
  mediaCache.value = readPersistedMedia(uid);
}

function upsertMediaCache(date: string, items: DayMediaItem[], fetchedAt = Date.now()) {
  mediaCache.value = {
    ...mediaCache.value,
    [date]: { items, fetchedAt }
  };
  persistMediaCache();
}

function mediaCacheEntry(date: string): CachedDayMedia | null {
  return mediaCache.value[date] ?? null;
}

function expectedMediaSummary() {
  const count = Math.max(0, props.entry?.mediaCount ?? 0);
  return {
    count,
    firstThumbUrl: count > 0 ? (props.entry?.mediaThumbUrl ?? null) : null,
    firstThumbKind: count > 0 ? (props.entry?.mediaThumbKind ?? null) : null,
    firstThumbDurationMs: count > 0 ? (props.entry?.mediaThumbDurationMs ?? null) : null
  };
}

function mediaCacheMatchesEntry(entry: CachedDayMedia | null, summary = expectedMediaSummary()) {
  const cachedCount = entry?.items.length ?? 0;
  if (cachedCount !== summary.count) return false;
  if (summary.count === 0) return true;

  const cachedThumbUrl = entry ? dayCoverMedia(entry.items)?.thumbUrl ?? null : null;
  return Boolean(summary.firstThumbUrl) && cachedThumbUrl === summary.firstThumbUrl;
}

function shouldRefreshMediaOnOpen() {
  if (isReadonlyExample.value) return false;
  const cached = mediaCacheEntry(props.dateKey);
  const summary = expectedMediaSummary();
  if (!cached) {
    return true;
  }
  return !mediaCacheMatchesEntry(cached, summary);
}

function applyMediaItemsForDate(date: string, items: DayMediaItem[]) {
  mediaItems.value = items;
  primeMemoryOriginalPreload(items);
  upsertMediaCache(date, items);
  emit('media-count-change', mediaSummaryFor(items));
}

function scheduleUploadItemClear(localId: string, delayMs = UPLOAD_DONE_AUTO_CLEAR_DELAY_MS) {
  const existing = clearUploadTimers.get(localId);
  if (existing) clearTimeout(existing);

  const timer = setTimeout(() => {
    clearUploadTimers.delete(localId);
    const idx = uploadItems.value.findIndex((u) => u.localId === localId);
    if (idx === -1) return;
    if (uploadItems.value[idx]?.status !== 'done') return;
    uploadItems.value.splice(idx, 1);
  }, delayMs);

  clearUploadTimers.set(localId, timer);
}

function clearAllUploadItemTimers() {
  for (const timer of clearUploadTimers.values()) clearTimeout(timer);
  clearUploadTimers.clear();
}

function normalizePhoneBaseUrl(base: string) {
  try {
    const url = new URL(base);
    if (url.hostname === '0.0.0.0') url.hostname = '127.0.0.1';
    return url.toString();
  } catch {
    return base;
  }
}

function primeMediaStateForOpen() {
  if (!props.isOpen) return;

  mediaError.value = null;
  if (isReadonlyExample.value) {
    activeMediaRequestId += 1;
    mediaItems.value = exampleMediaItems.value;
    mediaLoading.value = false;
    primeMemoryOriginalPreload(mediaItems.value);
    return;
  }
  const cached = mediaCacheEntry(props.dateKey);
  if (cached) {
    mediaItems.value = cached.items;
  } else {
    mediaItems.value = [];
  }
  mediaLoading.value = shouldRefreshMediaOnOpen();
  if (mediaItems.value.length > 0) {
    primeMemoryOriginalPreload(mediaItems.value);
  }
}

function withCacheVersion(url: string, version: string) {
  if (!version) return url;
  const tag = encodeURIComponent(version);
  return url.includes('?') ? `${url}&v=${tag}` : `${url}?v=${tag}`;
}

async function refreshMedia(opts: { silent?: boolean; force?: boolean } = {}) {
  if (!props.isOpen) return;
  if (isReadonlyExample.value) return;
  const silent = !!opts.silent;
  const force = !!opts.force;
  const requestDateKey = props.dateKey;
  const requestId = ++activeMediaRequestId;

  if (!silent) {
    mediaLoading.value = true;
    mediaError.value = null;
  }

  try {
    if (!force && !shouldRefreshMediaOnOpen()) {
      return;
    }

    const res = await appApi.fetchApi<{ items: DayMediaItem[] }>(`/api/day/${requestDateKey}/media`);
    if (requestId !== activeMediaRequestId || requestDateKey !== props.dateKey || !props.isOpen || isReadonlyExample.value) return;
    const items = res.items ?? [];
    applyMediaItemsForDate(requestDateKey, items);
  } catch (err: any) {
    if (!silent && requestId === activeMediaRequestId && requestDateKey === props.dateKey) {
      mediaError.value = apiErrorMessage(err, 'Failed to load media');
    }
  } finally {
    if (!silent && requestId === activeMediaRequestId && requestDateKey === props.dateKey) {
      mediaLoading.value = false;
    }
  }
}

async function refreshPhoneSessionMedia(opts: { silent?: boolean } = {}) {
  if (phoneRefreshInFlight) return;
  const session = phoneSession.value;
  if (!session) {
    await refreshMedia(opts);
    return;
  }
  if (!props.isOpen) return;
  phoneRefreshInFlight = true;

  const silent = !!opts.silent;
  const requestDateKey = props.dateKey;
  const requestToken = session.token;
  const requestId = ++activeMediaRequestId;

  if (!silent) {
    mediaLoading.value = true;
    mediaError.value = null;
  }

  try {
    const res = await fetchMediaUploadSessionStatus(requestToken);
    if (res.scope !== 'journal') return;
    if (requestId !== activeMediaRequestId || requestDateKey !== props.dateKey || !props.isOpen || isReadonlyExample.value) return;
    if (phoneSession.value?.token !== requestToken) return;
    if (res.mediaDayDate !== requestDateKey) return;

    applyMediaItemsForDate(requestDateKey, res.items);
  } catch (err: any) {
    if (!silent && requestId === activeMediaRequestId && requestDateKey === props.dateKey) {
      mediaError.value = apiErrorMessage(err, 'Failed to load media');
    }
  } finally {
    phoneRefreshInFlight = false;
    if (!silent && requestId === activeMediaRequestId && requestDateKey === props.dateKey) {
      mediaLoading.value = false;
    }
  }
}

function openDesktopPicker() {
  if (!canUpload.value) return;
  if (billingStatus.value?.quotaEnforcementEnabled
    && billingStatus.value.usage.storageBytes.totalChargedBytes >= billingStatus.value.usage.storageBytes.limitBytes) {
    void billingPaywall.admit({ resource: 'storage_bytes', action: 'media' });
    return;
  }
  const picker = desktopPicker.value;
  if (!picker) return;

  const maybeShowPicker = (picker as HTMLInputElement & { showPicker?: () => void }).showPicker;
  if (typeof maybeShowPicker === 'function') {
    try {
      maybeShowPicker.call(picker);
      return;
    } catch {
      // Fall back to click for browsers where showPicker throws.
    }
  }
  picker.click();
}

function enqueueDesktopFiles(files: File[]) {
  if (!uploadQueueRunning.value) dismissCompletedUploads();
  const remaining = Math.max(0, MAX_DAY_MEDIA_ITEMS - expectedMediaCount.value - uploadItems.value.filter(item => item.status !== 'failed' && item.status !== 'done').length);
  const picked = files.slice(0, remaining);

  if (files.length > picked.length) {
    toast.add({
      title: 'Some files were not added',
      description: remaining > 0
        ? mediaSelectionLimitMessage(remaining, 'journal entry')
        : mediaItemLimitMessage('journal entry'),
      color: 'warning'
    });
  }

  for (const file of picked) {
    uploadItems.value.push({
      localId: crypto.randomUUID(),
      mediaId: crypto.randomUUID(),
      queueOrder: nextQueueOrder.value++,
      file,
      originalName: file.name,
      mediaKind: null,
      status: 'queued',
      error: null,
      failureStage: null,
      progressOriginal: 0,
      progressThumb: 0,
      progressOverall: 0,
      originalPathname: null,
      displayPathname: null,
      thumbPathname: null,
      preparedOriginal: null,
      preparedDisplay: null,
      preparedThumb: null,
      originalWidth: null,
      originalHeight: null,
      displayWidth: null,
      displayHeight: null,
      thumbWidth: null,
      thumbHeight: null,
      durationMs: null,
      posterTimeMs: null,
      originalNormalization: null,
      attemptCount: 0,
      maxAttempts: MAX_UPLOAD_ATTEMPTS
    });
  }

  void runUploadQueue();
}

function onDesktopFilesPicked(e: Event) {
  const input = e.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = '';
  if (!files.length) return;
  if (!canUpload.value) return;
  enqueueDesktopFiles(files);
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function uploadRetryDelay(attempt: number) {
  const exponential = UPLOAD_RETRY_BASE_DELAY_MS * Math.pow(2, Math.max(0, attempt - 1));
  const jitter = Math.round(Math.random() * 180);
  return Math.min(2800, exponential + jitter);
}

function isTransientUploadError(err: unknown) {
  const detail = err as { status?: unknown; statusCode?: unknown; response?: { status?: unknown }; message?: unknown };
  const status = Number(detail?.status ?? detail?.statusCode ?? detail?.response?.status);
  if (Number.isFinite(status)) return status === 0 || status === 408 || status === 429 || status >= 500;
  const message = String(detail?.message ?? err ?? '').toLowerCase();
  return /network|timed out|timeout|failed to fetch|connection/.test(message);
}

function encodePathForApi(pathname: string) {
  return pathname
    .split('/')
    .filter((seg) => seg.length > 0)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

async function cleanupUploadedPaths(pathnames: Array<string | null | undefined>) {
  const unique = Array.from(new Set(pathnames.filter((p): p is string => !!p)));
  if (!unique.length) return;

  await Promise.all(unique.map(async (pathname) => {
    const encoded = encodePathForApi(pathname);
    try {
      await appApi.fetchApi(`/api/media/blob/remove/${encoded}`, { method: 'DELETE' });
    } catch {
      // Best-effort cleanup only.
    }
  }));
}

async function prepareUploadItem(item: UploadItem): Promise<boolean> {
  if (item.preparedOriginal && item.preparedThumb) {
    item.failureStage = null;
    item.status = 'ready';
    return true;
  }

  item.status = 'preparing';
  item.error = null;
  item.failureStage = null;
  item.progressOriginal = 0;
  item.progressThumb = 0;
  item.progressOverall = 0;

  try {
    const prepared = await normalizeMediaFile(item.file);
    const originalExt = extForType(prepared.originalFile.type || 'image/jpeg');
    item.mediaKind = prepared.mediaKind;
    item.preparedOriginal = new File([prepared.originalFile], `original.${originalExt}`, {
      type: prepared.originalFile.type || 'image/jpeg',
      lastModified: prepared.originalFile.lastModified
    });
    item.preparedDisplay = prepared.displayFile
      ? new File([prepared.displayFile], 'display.jpg', { type: 'image/jpeg', lastModified: Date.now() })
      : null;
    item.preparedThumb = new File([prepared.previewFile], 'thumb.jpg', {
      type: 'image/jpeg',
      lastModified: Date.now()
    });
    item.originalWidth = prepared.originalWidth;
    item.originalHeight = prepared.originalHeight;
    item.displayWidth = prepared.displayWidth;
    item.displayHeight = prepared.displayHeight;
    item.thumbWidth = prepared.previewWidth;
    item.thumbHeight = prepared.previewHeight;
    item.durationMs = prepared.durationMs;
    item.posterTimeMs = prepared.posterTimeMs;
    item.originalNormalization = prepared.originalNormalization;
    item.status = 'ready';
    return true;
  } catch (err: any) {
    item.status = 'failed';
    item.failureStage = 'preparation';
    item.error = apiErrorMessage(err, 'Failed to prepare media');
    return false;
  }
}

async function uploadPreparedOnce(item: UploadItem) {
  const userId = authUserId.value;
  if (!userId) {
    throw new Error('Uploads are unavailable');
  }
  if (!item.preparedOriginal || !item.preparedThumb || !item.mediaKind) {
    throw new Error('Upload item is not prepared');
  }

  const prefix = `users/${userId}/media/${item.mediaId}`;
  const uploader = createMultipartUploader('/api/media/blob', {
    concurrent: item.mediaKind === 'video' ? 1 : 2,
    maxRetry: 3,
    prefix
  });

  item.status = 'uploading';
  const originalUpload = uploader(item.preparedOriginal);
  const displayUpload = item.preparedDisplay ? uploader(item.preparedDisplay) : null;
  const thumbUpload = uploader(item.preparedThumb);
  const operations = [originalUpload, ...(displayUpload ? [displayUpload] : []), thumbUpload];

  const updateTransferProgress = () => {
    const transferPercent = Math.round(((item.progressOriginal + item.progressThumb) / 2) * 0.9);
    item.progressOverall = Math.max(item.progressOverall, Math.min(90, transferPercent));
  };
  const stopOriginal = watch(originalUpload.progress, (p) => {
    item.progressOriginal = Math.round(p);
    updateTransferProgress();
  });
  const stopThumb = watch(thumbUpload.progress, (p) => {
    item.progressThumb = Math.round(p);
    updateTransferProgress();
  });

  let originalPathname: string | null = null;
  let displayPathname: string | null = null;
  let thumbPathname: string | null = null;

  try {
    const results = await Promise.allSettled([
      originalUpload.completed, displayUpload?.completed ?? Promise.resolve(null), thumbUpload.completed
    ].map(completed => completed.catch(error => {
      for (const operation of operations) void operation.abort().catch(() => undefined);
      throw error;
    })));
    originalPathname = results[0]!.status === 'fulfilled' ? results[0]!.value?.pathname ?? null : null;
    displayPathname = results[1]!.status === 'fulfilled' ? results[1]!.value?.pathname ?? null : null;
    thumbPathname = results[2]!.status === 'fulfilled' ? results[2]!.value?.pathname ?? null : null;
    item.originalPathname = originalPathname;
    item.displayPathname = displayPathname;
    item.thumbPathname = thumbPathname;
    const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
    if (failed) throw failed.reason;
    if (!originalPathname || (item.preparedDisplay && !displayPathname) || !thumbPathname) {
      throw new Error('Upload failed');
    }

    item.status = 'attaching';
    item.progressOverall = Math.max(item.progressOverall, 95);
    const res = await appApi.fetchApi<{ items: DayMediaItem[] }>(`/api/day/${props.dateKey}/media`, {
      method: 'POST',
      body: {
        mediaId: item.mediaId,
        mediaKind: item.mediaKind,
        originalFilename: item.originalName || null,
        originalPathname,
        displayPathname,
        thumbPathname,
        originalWidth: item.originalWidth,
        originalHeight: item.originalHeight,
        displayWidth: item.displayWidth,
        displayHeight: item.displayHeight,
        thumbWidth: item.thumbWidth,
        thumbHeight: item.thumbHeight,
        durationMs: item.durationMs,
        posterTimeMs: item.posterTimeMs,
        originalNormalization: item.originalNormalization
      }
    });

    const nextItems = res.items ?? [];
    mediaItems.value = nextItems;
    primeMemoryOriginalPreload(nextItems);
    upsertMediaCache(props.dateKey, nextItems);
    item.progressOriginal = 100;
    item.progressThumb = 100;
    item.progressOverall = 100;
    item.status = 'done';
    item.error = null;
    item.failureStage = null;
    return true;
  } catch (err) {
    await cleanupUploadedPaths([originalPathname, displayPathname, thumbPathname, item.originalPathname, item.displayPathname, item.thumbPathname]);
    item.originalPathname = null;
    item.displayPathname = null;
    item.thumbPathname = null;
    throw err;
  } finally {
    stopOriginal();
    stopThumb();
  }
}

async function uploadWithRetry(item: UploadItem) {
  for (let attempt = item.attemptCount + 1; attempt <= item.maxAttempts; attempt += 1) {
    item.attemptCount = attempt;
    try {
      await uploadPreparedOnce(item);
      return true;
    } catch (err: any) {
      item.failureStage = 'transfer';
      item.error = apiErrorMessage(err, 'Upload failed');
      billingPaywall.handleMutationError(err, { action: 'media', onUnlocked: retryFailedUploads });
      if (attempt >= item.maxAttempts || !isTransientUploadError(err)) {
        item.status = 'failed';
        return false;
      }
      await wait(uploadRetryDelay(attempt));
    }
  }
  item.status = 'failed';
  return false;
}

async function runUploadQueue() {
  if (uploadQueueRunning.value) return;
  clearAllUploadItemTimers();
  uploadQueueRunning.value = true;
  let completedInRun = 0;

  try {
    while (true) {
      for (const item of uploadItems.value) {
        if (item.status !== 'queued') continue;
        await prepareUploadItem(item);
      }

      // Preserve user-selected order by uploading one item at a time in queue order.
      const readyItems = uploadItems.value
        .filter((item) => item.status === 'ready')
        .sort((a, b) => a.queueOrder - b.queueOrder);
      if (!readyItems.length) break;

      for (const item of readyItems) {
        const requiredBytes = (item.preparedOriginal?.size ?? 0)
          + (item.preparedDisplay?.size ?? 0) + (item.preparedThumb?.size ?? 0);
        if (!await billingPaywall.admit({
          resource: 'storage_bytes', action: 'media', requestedDelta: requiredBytes,
          onUnlocked: retryFailedUploads
        })) {
          item.status = 'failed';
          item.error = 'Not enough media space. Choose fewer files or manage your storage.';
          for (const remaining of readyItems.slice(readyItems.indexOf(item) + 1)) {
            remaining.status = 'failed';
            remaining.error = 'Waiting for more media space.';
          }
          break;
        }
        if (await uploadWithRetry(item)) completedInRun += 1;
      }
    }

    if (completedInRun > 0) {
      confirmToast({ title: `Uploaded ${completedInRun} media item${completedInRun === 1 ? '' : 's'}`, color: 'primary' });
    }
  } finally {
    uploadQueueRunning.value = false;
    for (const item of uploadItems.value) {
      if (item.status === 'done') scheduleUploadItemClear(item.localId);
    }
  }
}

function retryUpload(item: UploadItem) {
  if (item.status !== 'failed') return;
  item.error = null;
  item.failureStage = null;
  item.attemptCount = 0;
  item.status = item.preparedOriginal && item.preparedThumb ? 'ready' : 'queued';
  void runUploadQueue();
}

function retryFailedUploads() {
  let any = false;
  for (const item of uploadItems.value) {
    if (item.status !== 'failed') continue;
    any = true;
    item.error = null;
    item.failureStage = null;
    item.attemptCount = 0;
    item.status = item.preparedOriginal && item.preparedThumb ? 'ready' : 'queued';
  }
  if (any) void runUploadQueue();
}

function removeUploadItem(localId: string) {
  const timer = clearUploadTimers.get(localId);
  if (timer) clearTimeout(timer);
  clearUploadTimers.delete(localId);
  uploadItems.value = uploadItems.value.filter((item) => item.localId !== localId);
}

function dismissCompletedUploads() {
  for (const item of uploadItems.value) {
    if (item.status === 'done') removeUploadItem(item.localId);
  }
}

async function removeMedia(id: string) {
  const previous = mediaItems.value;
  const existing = previous.find((item) => item.id === id);
  if (!existing) return;
  const nextItems = previous.filter((item) => item.id !== id);
  mediaItems.value = nextItems;
  upsertMediaCache(props.dateKey, nextItems);
  mediaError.value = null;

  try {
    await appApi.fetchApi(`/api/day/${props.dateKey}/media/${id}`, { method: 'DELETE' });
  } catch (err: any) {
    mediaItems.value = previous;
    upsertMediaCache(props.dateKey, previous);
    mediaError.value = apiErrorMessage(err, 'Failed to remove media');
  }
}

function orderMediaByIds(items: DayMediaItem[], ids: string[]) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const seen = new Set<string>();
  const ordered: DayMediaItem[] = [];
  for (const id of ids) {
    const item = byId.get(id);
    if (!item || seen.has(id)) continue;
    seen.add(id);
    ordered.push(item);
  }
  return [
    ...ordered,
    ...items.filter((item) => !seen.has(item.id))
  ];
}

async function reorderMediaItems(ids: string[]) {
  const previous = mediaItems.value;
  const optimistic = orderMediaByIds(previous, ids);
  if (optimistic.map((item) => item.id).join('|') === previous.map((item) => item.id).join('|')) return;

  mediaItems.value = optimistic;
  upsertMediaCache(props.dateKey, optimistic);
  mediaError.value = null;

  try {
    const res = await appApi.fetchApi<{ items: DayMediaItem[] }>(`/api/day/${props.dateKey}/media/order`, {
      method: 'PUT',
      body: { mediaIds: ids }
    });
    const nextItems = res.items ?? optimistic;
    mediaItems.value = nextItems;
    upsertMediaCache(props.dateKey, nextItems);
  } catch (err: any) {
    mediaItems.value = previous;
    upsertMediaCache(props.dateKey, previous);
    mediaError.value = apiErrorMessage(err, 'Failed to reorder media');
  }
}

function startMediaDrag(item: DayMediaItem, event: DragEvent) {
  mediaDragState.value = { id: item.id, overId: item.id, after: false };
  event.dataTransfer?.setData('text/plain', item.id);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
}

function updateMediaDragTarget(item: DayMediaItem, event: DragEvent) {
  const current = mediaDragState.value;
  if (!current) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  const after = mediaDropAfterFromEvent(event);
  mediaDragState.value = { ...current, overId: item.id, after };
  autoScrollMediaGrid(event);
}

function mediaDropAfterFromEvent(event: DragEvent) {
  const target = event.currentTarget as HTMLElement | null;
  const rect = target?.getBoundingClientRect();
  return rect ? event.clientX > rect.left + rect.width / 2 : false;
}

function commitMediaDrop(targetId: string, after: boolean, event: DragEvent) {
  const current = mediaDragState.value;
  if (!current) return;
  event.preventDefault();
  const fromIndex = mediaItems.value.findIndex((candidate) => candidate.id === current.id);
  const targetIndex = mediaItems.value.findIndex((candidate) => candidate.id === targetId);
  if (fromIndex === -1 || targetIndex === -1) {
    mediaDragState.value = null;
    return;
  }

  const next = [...mediaItems.value];
  const [moved] = next.splice(fromIndex, 1);
  if (!moved) {
    mediaDragState.value = null;
    return;
  }
  let insertIndex = targetIndex + (after ? 1 : 0);
  if (fromIndex < insertIndex) insertIndex -= 1;
  next.splice(Math.max(0, Math.min(next.length, insertIndex)), 0, moved);
  mediaDragState.value = null;
  void reorderMediaItems(next.map((candidate) => candidate.id));
}

function dropMediaItem(item: DayMediaItem, event: DragEvent) {
  // Recompute side from the drop event itself. Some browsers can dispatch
  // drop before Vue has committed the latest dragover state used by the
  // visual indicator, which made quick drops use a stale placement.
  commitMediaDrop(item.id, mediaDropAfterFromEvent(event), event);
}

function dropMediaGrid(event: DragEvent) {
  const current = mediaDragState.value;
  if (!current?.overId) return;
  commitMediaDrop(current.overId, current.after, event);
}

function endMediaDrag() {
  mediaDragState.value = null;
}

function mediaDragIndicatorPosition(item: DayMediaItem) {
  const current = mediaDragState.value;
  if (!current || current.overId == null) return null;
  if (current.overId === current.id) return null;

  const fromIndex = mediaItems.value.findIndex((candidate) => candidate.id === current.id);
  const targetIndex = mediaItems.value.findIndex((candidate) => candidate.id === current.overId);
  if (fromIndex === -1 || targetIndex === -1) return null;

  return current.overId === item.id ? (current.after ? 'right-0' : 'left-0') : null;
}

function autoScrollMediaGrid(event: DragEvent) {
  const viewport = captureGridViewportRef.value;
  if (!viewport) return;
  const rect = viewport.getBoundingClientRect();
  const edge = 72;
  const distanceTop = event.clientY - rect.top;
  const distanceBottom = rect.bottom - event.clientY;
  if (distanceTop < edge) {
    viewport.scrollTop -= Math.max(3, Math.round((edge - distanceTop) / 4));
  } else if (distanceBottom < edge) {
    viewport.scrollTop += Math.max(3, Math.round((edge - distanceBottom) / 4));
  }
}

function handleMediaGridDragOver(event: DragEvent) {
  if (!mediaDragState.value) return;
  event.preventDefault();
  autoScrollMediaGrid(event);
}

const phonePolling = useForegroundPolling({
  isActive: () => {
    phoneNowTick.value = Date.now();
    return Boolean(props.isOpen && phoneSession.value && phoneNowTick.value < phoneSession.value.expiresAt);
  },
  poll: async () => {
    await refreshPhoneSessionMedia({ silent: true });
    return JSON.stringify(mediaItems.value.map(item => item.id));
  }
});

function startPhonePolling() { phonePolling.start(); }
function stopPhonePolling() { phonePolling.stop(); }

async function startPhoneUpload(opts: { force?: boolean } = {}) {
  if (!canUpload.value) return;
  const force = !!opts.force;
  if (!force && phoneSession.value && phoneSession.value.dayDate === props.dateKey && Date.now() < phoneSession.value.expiresAt - 10_000) {
    return;
  }

  phoneSessionCreating.value = true;
  phoneSessionError.value = null;
  try {
    const localNow = new Date();
    const localToday = [
      localNow.getFullYear(),
      String(localNow.getMonth() + 1).padStart(2, '0'),
      String(localNow.getDate()).padStart(2, '0')
    ].join('-');

    const res = await appApi.fetchApi<{ token: string; uploadUrl: string; expiresAt: number }>('/api/media/upload-session', {
      method: 'POST',
      body: {
        scope: 'journal',
        dayDate: props.dateKey,
        maxDayDate: localToday
      }
    });

    const configuredBase =
      (typeof runtimeConfig.public?.phoneUploadBaseUrl === 'string' && runtimeConfig.public.phoneUploadBaseUrl.trim())
        ? runtimeConfig.public.phoneUploadBaseUrl.trim()
        : '';

    if (!configuredBase && !phoneLocalhostHintShown) {
      const host = window.location.hostname;
      if (host === 'localhost' || host === '127.0.0.1') {
        phoneLocalhostHintShown = true;
        toast.add({
          title: 'Tip: localhost will not open on your phone',
          description: 'Use your LAN IP with the same port, or set NUXT_PUBLIC_PHONE_UPLOAD_BASE_URL.'
        });
      }
    }

    const base = normalizePhoneBaseUrl(configuredBase || window.location.origin);
    const abs = new URL(res.uploadUrl, base).toString();
    phoneSession.value = { token: res.token, uploadUrl: res.uploadUrl, expiresAt: res.expiresAt, absoluteUrl: abs, dayDate: props.dateKey };
    phoneQr.value = null;
    phoneNowTick.value = Date.now();

    try {
      phoneQr.value = await qrDataUrl(abs, { width: 256 });
    } catch (err: any) {
      toast.add({ title: 'QR code unavailable', description: err?.message ?? '' });
    }

    startPhonePolling();
  } catch (err: any) {
    const errorMsg = err?.statusMessage || err?.data?.statusMessage || err?.data?.message || err?.message || 'Failed to create phone upload link';
    phoneSessionError.value = errorMsg;
  } finally {
    phoneSessionCreating.value = false;
  }
}

async function openPhoneUploadDialog() {
  if (!await billingPaywall.admit({
    resource: 'storage_bytes', action: 'media', onUnlocked: openPhoneUploadDialog
  })) return;
  phoneSessionError.value = null;
  phoneDialogOpen.value = true;
  void startPhoneUpload();
}

async function regeneratePhoneUploadLink() {
  await startPhoneUpload({ force: true });
}

async function copyPhoneLink() {
  const link = phoneSession.value?.absoluteUrl;
  if (!link) return;
  try {
    await navigator.clipboard.writeText(link);
    toast.add({ title: 'Link copied' });
  } catch {
    toast.add({ title: 'Copy failed' });
  }
}

function openAddPhotosFromComputer() {
  addMediaPopoverOpen.value = false;
  if (expectedMediaCount.value >= MAX_DAY_MEDIA_ITEMS) {
    toast.add({ title: 'Media limit reached', description: mediaItemLimitMessage('journal entry'), color: 'warning' });
    return;
  }
  queueMicrotask(() => openDesktopPicker());
}

function openAddPhotosFromPhone() {
  addMediaPopoverOpen.value = false;
  if (expectedMediaCount.value >= MAX_DAY_MEDIA_ITEMS) {
    toast.add({ title: 'Media limit reached', description: mediaItemLimitMessage('journal entry'), color: 'warning' });
    return;
  }
  queueMicrotask(() => openPhoneUploadDialog());
}

function clearSlideshowPreloadCache() {
  slideshowPreloadedUrls.clear();
  slideshowPreloadImages.clear();
  for (const video of slideshowPreloadVideos.values()) {
    disposePreloadedVideo(video);
  }
  slideshowPreloadVideos.clear();
}

function slideshowWrapIndex(index: number, total: number) {
  if (!total) return 0;
  return (index % total + total) % total;
}

function slideshowItemAt(index: number): DayMediaItem | null {
  const total = mediaItems.value.length;
  if (!total) return null;
  return mediaItems.value[slideshowWrapIndex(index, total)] ?? null;
}

function slideshowImageUrlAt(index: number): string | null {
  const item = slideshowItemAt(index);
  if (!item || item.mediaKind === 'video') return null;
  return withCacheVersion(item.originalUrl, item.createdAt);
}

function slideshowVideoUrlAt(index: number): string | null {
  const item = slideshowItemAt(index);
  if (!item || item.mediaKind !== 'video') return null;
  return withCacheVersion(item.originalUrl, item.createdAt);
}

function rememberPreloadedImage(url: string, img: HTMLImageElement) {
  if (slideshowPreloadedUrls.has(url)) return;
  if (slideshowPreloadedUrls.size >= SLIDESHOW_PRELOAD_LIMIT) {
    const oldest = slideshowPreloadedUrls.values().next().value;
    if (oldest) {
      slideshowPreloadedUrls.delete(oldest);
      slideshowPreloadImages.delete(oldest);
    }
  }
  slideshowPreloadedUrls.add(url);
  slideshowPreloadImages.set(url, img);
}

function preloadSlideshowImageIndex(index: number) {
  if (!import.meta.client) return;
  const url = slideshowImageUrlAt(index);
  if (!url || slideshowPreloadedUrls.has(url)) return;

  const img = new Image();
  img.decoding = 'async';
  img.loading = 'eager';
  img.src = url;
  rememberPreloadedImage(url, img);
}

function disposePreloadedVideo(video: HTMLVideoElement) {
  video.pause();
  video.removeAttribute('src');
  video.load();
}

function rememberPreloadedVideo(url: string, video: HTMLVideoElement) {
  if (slideshowPreloadVideos.has(url)) return;
  if (slideshowPreloadVideos.size >= SLIDESHOW_VIDEO_PRELOAD_LIMIT) {
    const oldest = slideshowPreloadVideos.keys().next().value;
    if (oldest) {
      const oldVideo = slideshowPreloadVideos.get(oldest);
      if (oldVideo) disposePreloadedVideo(oldVideo);
      slideshowPreloadVideos.delete(oldest);
    }
  }
  slideshowPreloadVideos.set(url, video);
}

function preloadSlideshowVideoIndex(index: number, preload: 'metadata' | 'auto' = 'metadata') {
  if (!import.meta.client) return;
  const url = slideshowVideoUrlAt(index);
  if (!url) return;

  const existing = slideshowPreloadVideos.get(url);
  if (existing) {
    if (preload === 'auto' && existing.preload !== 'auto') {
      existing.preload = 'auto';
      existing.load();
    }
    return;
  }

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = preload;
  video.src = url;
  video.load();
  rememberPreloadedVideo(url, video);
}

function primeMemoryVideoMetadataPreload(items: DayMediaItem[] = mediaItems.value) {
  if (!import.meta.client || !items.length) return;
  let warmed = 0;
  for (const item of items) {
    if (warmed >= SLIDESHOW_VIDEO_PRELOAD_LIMIT) return;
    if (item.mediaKind !== 'video') continue;
    const index = mediaItems.value.findIndex((candidate) => candidate.id === item.id);
    if (index === -1) continue;
    preloadSlideshowVideoIndex(index, 'metadata');
    warmed += 1;
  }
}

function primeSlideshowAround(index: number) {
  const total = mediaItems.value.length;
  if (!total) return;
  preloadSlideshowImageIndex(index);
  preloadSlideshowImageIndex(index - 1);
  preloadSlideshowImageIndex(index + 1);
  preloadSlideshowImageIndex(index - 2);
  preloadSlideshowImageIndex(index + 2);
  preloadSlideshowVideoIndex(index, 'auto');
  preloadSlideshowVideoIndex(index - 1, 'metadata');
  preloadSlideshowVideoIndex(index + 1, 'metadata');
}

function openSlideshow(index: number) {
  if (mediaDragState.value) return;
  if (!mediaItems.value.length) return;
  const max = mediaItems.value.length - 1;
  slideshowIndex.value = Math.min(max, Math.max(0, index));
  slideshowOpen.value = true;
  primeSlideshowAround(slideshowIndex.value);
}

const handleClose = () => {
  flushAutosave();
  emit('update:isOpen', false);
  emit('close');
};

const handleDone = () => {
  handleClose();
};

watch(
  () => authUserId.value,
  (uid) => {
    hydrateMediaCache(uid);
  },
  { immediate: true }
);

watch(
  [() => props.isOpen, () => props.dateKey, () => props.example],
  ([openNow, dateKey, example], previous) => {
    if (!openNow) return;
    const [previousOpen, previousDateKey, previousExample] = previous ?? [false, '', false];
    if (!previousOpen || previousDateKey !== dateKey || previousExample !== example) {
      if (phoneSession.value && phoneSession.value.dayDate !== dateKey) {
        phoneSession.value = null;
        phoneQr.value = null;
        phoneDialogOpen.value = false;
      }
      if (previousDateKey !== dateKey) {
        resetMemoryOriginalPreloadState();
      }
      initialPanelSelectionDateKey.value = null;
      initialPanelUserInteracted.value = false;
      // Save the previous day's pending draft (still tagged with its own date) before loading this day.
      if (previousOpen && previousDateKey !== dateKey && !suppressCloseSave.value) flushAutosave();
      syncDraftFromEntry(props.entry, { resetPanelShell: true });
      selectInitialPanel();
    }
  },
  { immediate: true }
);

watch(
  () => props.entry,
  (entry, previous) => {
    if (!props.isOpen || syncingFromEntry || draftTouched.value) return;
    if (!previous && entry) {
      // Late entry hydration should not collapse an already opened side panel.
      syncDraftFromEntry(entry, { resetPanelShell: false });
      selectInitialPanel();
    }
  }
);

watch(
  [summary, journalEntry, statusSelections, tagIds],
  () => {
    if (!props.isOpen || syncingFromEntry) return;
    draftTouched.value = true;
    scheduleAutosave();
  },
  { deep: true }
);

watch(
  () => props.isOpen,
  (isOpen) => {
    if (isOpen) return;
    tagPickerOpen.value = false;
  }
);

watch(
  [() => props.isOpen, () => props.dateKey, () => props.example, () => props.entry?.mediaCount, () => props.entry?.mediaThumbUrl],
  async ([openNow]) => {
    if (!openNow) return;
    primeMediaStateForOpen();
    if (!shouldRefreshMediaOnOpen()) return;
    await refreshMedia({ force: true });
  },
  { immediate: true, flush: 'sync' }
);

watch(
  () => expectedMediaCount.value,
  () => {
    selectInitialPanel();
  }
);

watch(
  () => phoneDialogOpen.value,
  (isOpen) => {
    if (isOpen && phoneSession.value && !phoneSessionExpired.value) startPhonePolling();
  }
);

watch(
  [() => props.isOpen, () => phoneSession.value?.token ?? null, () => phoneSessionExpired.value],
  ([isOpen, token, expired]) => {
    if (isOpen && token && !expired) {
      startPhonePolling();
      return;
    }
    stopPhonePolling();
  },
  { immediate: true }
);

watch(
  () => mediaItems.value.length,
  (len) => {
    if (len <= 0) {
      slideshowOpen.value = false;
      slideshowIndex.value = 0;
      clearSlideshowPreloadCache();
      return;
    }
    if (slideshowIndex.value >= len) {
      slideshowIndex.value = len - 1;
    }
  }
);

watch(
  () => currentMediaSummary(),
  (summary) => {
    if (!props.isOpen || isReadonlyExample.value) return;
    emit('media-count-change', summary);
  },
  { deep: true }
);

watch(
  [() => slideshowOpen.value, () => slideshowIndex.value],
  ([isOpen]) => {
    if (!isOpen) return;
    primeSlideshowAround(slideshowIndex.value);
  }
);

watch(
  () => mediaItems.value.map((item) => item.id).join('|'),
  () => {
    clearSlideshowPreloadCache();
    primeMemoryOriginalPreload(mediaItems.value);
    if (slideshowOpen.value) primeSlideshowAround(slideshowIndex.value);
    scheduleCaptureGridMeasure(true);
  }
);

watch(
  [
    () => props.isOpen,
    () => activePanel.value,
    () => panelShellOpen.value,
    () => uploadItems.value.length,
    () => mediaLoading.value,
    () => mediaError.value
  ],
  () => {
    if (activePanel.value !== 'memories' && !captureGridViewportRef.value) return;
    scheduleCaptureGridMeasure(true);
  },
  { flush: 'post' }
);

watch(
  () => captureGridViewportRef.value,
  (viewport) => {
    if (!viewport) {
      captureGridLayoutReady.value = false;
      return;
    }
    scheduleCaptureGridMeasure(true);
  },
  { flush: 'post' }
);

watch(
  () => props.isOpen,
  (isOpen, wasOpen) => {
    if (isOpen) {
      suppressCloseSave.value = false;
      return;
    }

    if (wasOpen && !suppressCloseSave.value) emitSaveIfChanged();

    suppressCloseSave.value = false;
    phoneDialogOpen.value = false;
    slideshowOpen.value = false;
    panelShellOpen.value = false;
    panelLeaving.value = false;
    stopPhonePolling();
    clearAllUploadItemTimers();
    clearSlideshowPreloadCache();
    resetMemoryOriginalPreloadState();
  }
);

onBeforeUnmount(() => {
  if (captureGridMeasureRaf != null) {
    window.cancelAnimationFrame(captureGridMeasureRaf);
    captureGridMeasureRaf = null;
  }
  // Leaving the page with a pending autosave saves it instead of dropping it.
  if (props.isOpen && !suppressCloseSave.value) flushAutosave();
  else clearAutosaveTimer();
  stopPhonePolling();
  clearAllUploadItemTimers();
  clearSlideshowPreloadCache();
  resetMemoryOriginalPreloadState();
});

</script>

<template>
  <UModal
    v-model:open="open"
    title="Journal entry"
    description="Edit the summary, metadata, notes, and media for this day."
    :close="false"
    :ui="{ header: 'sr-only', content: modalContentClass, body: '!p-0 overflow-visible' }"
  >
    <template #body>
      <div :class="modalViewportClass">
        <input
          ref="desktopPicker"
          type="file"
          :accept="MEDIA_UPLOAD_ACCEPT"
          multiple
          tabindex="-1"
          aria-hidden="true"
          class="absolute pointer-events-none w-px h-px opacity-0 -z-10"
          @change="onDesktopFilesPicked"
        >

        <div :class="modalShellClass" @click.self="handleClose">
          <div :class="corePaneClass">
            <div :class="coreSurfaceClass">
              <div class="relative overflow-hidden bg-default/95">
                <div class="flex h-16 items-center justify-between gap-4 px-4 sm:px-5">
                  <div class="flex min-w-0 items-center gap-3">
                    <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[color:var(--app-soft-primary-border)] bg-[color:var(--app-soft-primary-bg)] font-display text-base font-semibold text-[color:var(--app-soft-primary-text)] shadow-none">
                      {{ dateInfo.dayNum }}
                    </div>
                    <div class="min-w-0">
                      <p class="text-eyebrow uppercase text-muted">{{ dateInfo.weekday }}</p>
                      <h3 class="truncate text-base font-semibold text-highlighted">
                        {{ dateInfo.monthName }} {{ dateInfo.dayNum }}, {{ dateInfo.year }}
                      </h3>
                    </div>
                  </div>

                  <div class="flex items-center gap-1.5">
                    <UButton
                      color="neutral"
                      variant="ghost"
                      :icon="panelShellActive ? 'i-lucide-arrow-left-to-line' : 'i-lucide-arrow-right-to-line'"
                      :aria-label="panelShellActive ? 'Collapse workspace panel' : 'Open workspace panel'"
                      @click="toggleWorkspacePanel"
                    />
                    <UButton color="error" variant="ghost" icon="i-lucide-x" class="web-close-x" aria-label="Close journal composer" @click="handleClose" />
                  </div>
                </div>
              </div>

              <ExampleReadonlyNotice
                v-if="isReadonlyExample"
                action-label="Write today"
                dismissible
                dismiss-label="Hide example journal entry"
                @action="emit('createEntry')"
                @dismiss="emit('clearExample')"
              />
              <ExampleReadonlyNotice
                v-else-if="accessArchived"
                :icon="null"
                title="Your free trial has ended"
                message="This entry is read-only."
                action-label="Get Pro"
                @action="billingPaywall.showArchivedOffer()"
              />

              <div :class="coreBodyClass">
                <section class="space-y-3">
                  <div class="space-y-2">
                    <div class="text-eyebrow uppercase text-muted">Summary</div>
                    <UTextarea
                      v-model="summary"
                      placeholder="How was your day?"
                      :rows="2"
                      autoresize
                      :disabled="isReadOnly"
                      autofocus
                      class="w-full"
                      :ui="{ base: 'rounded-md border-0 !border-transparent !ring-0 bg-[color:var(--mobile-ledger-field)] px-3.5 py-3 text-sm leading-6 shadow-none text-[color:var(--mobile-ledger-heading)] placeholder:text-[color:var(--mobile-ledger-placeholder)] outline-none focus:border-0 focus:!border-transparent focus:outline-none focus:ring-0 focus-visible:!ring-0' }"
                    />
                  </div>

                  <div class="grid gap-3" :class="hasStatusSeries ? 'md:grid-cols-2' : 'grid-cols-1'">
                    <div v-if="hasStatusSeries" class="space-y-2">
                      <div class="text-eyebrow uppercase text-muted">Status</div>
                      <div class="grid gap-2">
                        <div
                          v-for="series in enabledStatusSeries"
                          :key="series.id"
                          class="min-w-0"
                        >
                          <UPopover
                            :open="statusPickerOpenSeriesId === series.id"
                            :content="{ side: 'bottom', align: 'start', sideOffset: 4, collisionPadding: 12 }"
                            @update:open="setStatusPickerOpen(series.id, $event)"
                          >
                            <button
                              type="button"
                              class="flex h-10 min-h-10 w-full min-w-[8.5rem] items-center justify-between gap-2 rounded-md border-0 bg-[color:var(--mobile-ledger-field)] px-3 text-left text-sm font-medium shadow-none transition-colors hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                              :style="statusOptionForSeries(series.id) ? journalSelectedStyle(statusOptionForSeries(series.id)!.swatch) : undefined"
                            >
                              <span class="flex min-w-0 items-center gap-2 truncate">
                                <template v-if="statusOptionForSeries(series.id)">
                                  <span
                                    class="h-3 w-3 shrink-0 rounded-full border border-black/8 dark:border-white/15"
                                    :style="journalDotStyle(statusOptionForSeries(series.id)!.swatch)"
                                  />
                                  <span class="truncate text-[color:var(--mobile-ledger-heading)]">{{ statusOptionForSeries(series.id)?.label }}</span>
                                </template>
                                <span v-else class="truncate text-sm text-[color:var(--mobile-ledger-muted)]">{{ `Select ${series.label}` }}</span>
                              </span>
                              <UIcon name="i-lucide-chevron-down" class="size-4 shrink-0 text-[color:var(--mobile-ledger-muted)]" />
                            </button>

                            <template #content>
                              <div
                                class="w-max min-w-[var(--reka-popover-trigger-width)] max-w-[calc(100vw-2rem)] rounded-md bg-default p-1.5 shadow-lg ring ring-default"
                              >
                                <div class="px-1 pt-2">
                                  <template v-if="statusEditSeriesId === series.id">
                                    <div class="flex justify-center px-1.5">
                                      <UInput
                                        v-if="statusSeriesDraft"
                                        v-model="statusSeriesDraft.label"
                                        placeholder="Status title"
                                        class="w-[14rem] max-w-full"
                                        :ui="{
                                          base: 'h-9 text-center font-medium',
                                          trailing: 'hidden'
                                        }"
                                      />
                                    </div>
                                  </template>
                                  <div v-else class="px-1.5 text-center text-sm font-medium text-default">{{ series.label }}</div>
                                </div>
                                <div class="px-1 pb-2 pt-2">
                                  <div class="border-t border-dotted border-default/70" />
                                </div>
                                <template v-if="statusEditSeriesId !== series.id">
                                  <div class="max-h-72 overflow-y-auto overscroll-contain">
                                    <button
                                      v-for="option in series.options"
                                      :key="option.id"
                                      type="button"
                                      class="flex min-h-9 w-max min-w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted/25"
                                      @click="selectStatus(series.id, option.id); setStatusPickerOpen(series.id, false)"
                                    >
                                      <span
                                        class="h-3.5 w-3.5 shrink-0 rounded-full border border-black/8 dark:border-white/15"
                                        :style="journalDotStyle(option.swatch)"
                                      />
                                      <span class="max-w-72 flex-1 truncate whitespace-nowrap">{{ option.label }}</span>
                                      <UIcon v-if="statusSelections[series.id] === option.id" name="i-lucide-check" class="size-4 shrink-0 text-primary" />
                                    </button>
                                    <button
                                      v-if="statusSelections[series.id]"
                                      type="button"
                                      class="flex min-h-9 w-max min-w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-muted transition-colors hover:bg-muted/25 hover:text-default"
                                      @click="selectStatus(series.id, STATUS_NONE_VALUE); setStatusPickerOpen(series.id, false)"
                                    >
                                      <span class="h-3.5 w-3.5 shrink-0 rounded-full border border-dashed border-[color:var(--ui-text-muted)] bg-transparent" />
                                      <span class="max-w-72 flex-1 truncate whitespace-nowrap">None</span>
                                    </button>
                                  </div>
                                  <div class="mt-2 flex justify-end border-t border-[color:var(--ui-border)] px-1 pt-2 pb-1">
                                    <AppButton
                                      size="xs"
                                      @click.stop="beginStatusEdit(series)"
                                    >
                                      Edit
                                    </AppButton>
                                  </div>
                                </template>

                                <template v-else>
                                  <div class="max-h-80 space-y-2 overflow-y-auto overscroll-contain p-1 pt-0.5">
                                    <div
                                      v-for="(option, optionIndex) in statusSeriesDraft?.options ?? []"
                                      :key="option.id"
                                      class="flex w-max min-w-full items-center gap-2 rounded-md border border-default/70 bg-[color:var(--home-panel-elevated-bg)] px-2 py-2"
                                      draggable="true"
                                      @dragstart="startDraftDrag('status', optionIndex, $event)"
                                      @dragover.prevent
                                      @drop.prevent="dropDraftItem('status', optionIndex)"
                                    >
                                      <JournalSwatchPicker v-model="option.swatch" />
                                      <UInput
                                        v-model="option.label"
                                        placeholder="Status name"
                                        class="w-48 min-w-0 flex-1"
                                        :ui="{ base: 'h-9' }"
                                      />
                                      <UButton
                                        color="error"
                                        variant="ghost"
                                        size="xs"
                                        icon="i-lucide-trash-2"
                                        aria-label="Delete status"
                                        @click.stop="requestDeleteStatusOption(option)"
                                      />
                                      <button
                                        type="button"
                                        class="inline-flex size-8 shrink-0 cursor-grab items-center justify-center rounded-md text-muted hover:bg-muted/25 hover:text-default"
                                        aria-label="Drag to reorder status"
                                      >
                                        <UIcon name="i-lucide-grip-vertical" class="size-4" />
                                      </button>
                                    </div>
                                  </div>
                                  <UAlert v-if="inlineEditorError" color="error" variant="soft" :title="inlineEditorError" class="mt-2" />
                                  <div class="mt-2 flex min-w-full items-center justify-between gap-2 border-t border-[color:var(--ui-border)] px-1 pb-1 pt-2">
                                    <UTooltip
                                      text="Only 10 options allowed per status group"
                                      :disabled="(statusSeriesDraft?.options.length ?? 0) < INLINE_STATUS_MAX_OPTIONS"
                                      :content="{ side: 'top' }"
                                    >
                                      <span class="inline-flex">
                                        <AppButton
                                          tone="secondary"
                                          size="xs"
                                          :disabled="(statusSeriesDraft?.options.length ?? 0) >= INLINE_STATUS_MAX_OPTIONS"
                                          @click.stop="addStatusDraftOption"
                                        >
                                          Add option
                                        </AppButton>
                                      </span>
                                    </UTooltip>
                                    <div class="flex items-center gap-2">
                                      <AppButton tone="secondary" size="xs" @click.stop="resetInlineStatusEdit">
                                        Cancel
                                      </AppButton>
                                      <AppButton size="xs" :loading="inlineEditorSaving" @click.stop="saveStatusEditor">
                                        Save
                                      </AppButton>
                                    </div>
                                  </div>
                                </template>
                              </div>
                            </template>
                          </UPopover>
                        </div>
                      </div>
                    </div>

                    <div class="space-y-2">
                      <div class="text-eyebrow uppercase text-muted">Tags</div>

                      <UPopover
                        :open="tagPickerOpen"
                        :content="{ side: 'bottom', align: 'start', sideOffset: 4, collisionPadding: 12 }"
                        @update:open="setTagPickerOpen"
                      >
                        <button
                          type="button"
                          class="flex h-10 min-h-10 w-full items-center justify-between gap-2 rounded-md border-0 bg-[color:var(--mobile-ledger-field)] px-3 text-left text-sm shadow-none transition-colors hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                        >
                          <span class="min-w-0 truncate" :class="selectedTagItems.length > 0 ? 'text-[color:var(--mobile-ledger-heading)] font-medium' : 'text-[color:var(--mobile-ledger-muted)]'">
                            {{ selectedTagItems.length > 0 ? `${selectedTagItems.length} tag${selectedTagItems.length === 1 ? '' : 's'} selected` : (tagMenuItems.length > 0 ? 'Select tags' : 'No tags yet') }}
                          </span>
                          <UIcon name="i-lucide-chevron-down" class="size-4 shrink-0 text-[color:var(--mobile-ledger-muted)]" />
                        </button>

                        <template #content>
                          <div
                            class="w-max min-w-[var(--reka-popover-trigger-width)] max-w-[calc(100vw-2rem)] rounded-md bg-default p-1.5 shadow-lg ring ring-default"
                          >
                            <template v-if="!tagEditMode">
                              <div class="max-h-72 overflow-y-auto overscroll-contain">
                                <button
                                  v-for="tag in tagMenuItems"
                                  :key="tag.id"
                                  type="button"
                                  class="flex min-h-9 w-max min-w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted/25"
                                  @click="toggleTagSelection(tag.id)"
                                >
                                  <span
                                    class="h-3.5 w-3.5 shrink-0 rounded-full border border-black/8 dark:border-white/15"
                                    :style="journalDotStyle(tag.swatch)"
                                  />
                                  <span class="max-w-72 flex-1 truncate whitespace-nowrap">{{ tag.label }}</span>
                                  <UIcon v-if="tagIds.includes(tag.id)" name="i-lucide-check" class="size-4 shrink-0 text-primary" />
                                </button>
                                <div v-if="tagMenuItems.length === 0" class="px-2.5 py-2 text-sm text-muted">
                                  No tags yet.
                                </div>
                              </div>
                              <div class="mt-2 flex justify-end border-t border-[color:var(--ui-border)] px-1 pt-2 pb-1">
                                <AppButton
                                  size="xs"
                                  @click.stop="beginTagEdit"
                                >
                                  Edit
                                </AppButton>
                              </div>
                            </template>

                            <template v-else>
                              <div class="max-h-80 space-y-2 overflow-y-auto overscroll-contain p-1">
                                <div
                                  v-for="(tag, tagIndex) in tagDraft"
                                  :key="tag.id"
                                  class="flex w-max min-w-full items-center gap-2 rounded-md border border-default/70 bg-[color:var(--home-panel-elevated-bg)] px-2 py-2"
                                  draggable="true"
                                  @dragstart="startDraftDrag('tag', tagIndex, $event)"
                                  @dragover.prevent
                                  @drop.prevent="dropDraftItem('tag', tagIndex)"
                                >
                                  <JournalSwatchPicker v-model="tag.swatch" />
                                  <UInput
                                    v-model="tag.label"
                                    placeholder="Tag name"
                                    class="w-48 min-w-0 flex-1"
                                    :ui="{ base: 'h-9' }"
                                  />
                                  <UButton
                                    color="error"
                                    variant="ghost"
                                    size="xs"
                                    icon="i-lucide-trash-2"
                                    aria-label="Delete tag"
                                    @click.stop="requestDeleteTag(tag)"
                                  />
                                  <button
                                    type="button"
                                    class="inline-flex size-8 shrink-0 cursor-grab items-center justify-center rounded-md text-muted hover:bg-muted/25 hover:text-default"
                                    aria-label="Drag to reorder tag"
                                  >
                                    <UIcon name="i-lucide-grip-vertical" class="size-4" />
                                  </button>
                                </div>
                              </div>
                              <UAlert v-if="inlineEditorError" color="error" variant="soft" :title="inlineEditorError" class="mt-2" />
                              <div class="mt-2 flex min-w-full items-center justify-between gap-2 border-t border-[color:var(--ui-border)] px-1 pb-1 pt-2">
                                <AppButton tone="secondary" size="xs" @click.stop="addTagDraft">
                                  Add tag
                                </AppButton>
                                <div class="flex items-center gap-2">
                                  <AppButton tone="secondary" size="xs" @click.stop="resetInlineTagEdit">
                                    Cancel
                                  </AppButton>
                                  <AppButton size="xs" :loading="inlineEditorSaving" @click.stop="saveTagEditor">
                                    Save
                                  </AppButton>
                                </div>
                              </div>
                            </template>
                          </div>
                        </template>
                      </UPopover>

                      <div v-if="selectedTagItems.length > 0" class="flex flex-wrap gap-1.5">
                        <button
                          v-for="tag in selectedTagItems"
                          :key="tag.id"
                          type="button"
                          class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-caption font-medium transition-colors hover:opacity-90"
                          :style="journalModalSelectedStyle(tag.swatch)"
                          @click="tagIds = tagIds.filter((value) => value !== tag.id)"
                        >
                          <span class="h-2.5 w-2.5 shrink-0 rounded-full border border-black/8 dark:border-white/15" :style="journalDotStyle(tag.swatch)" />
                          <span>{{ tag.label }}</span>
                          <UIcon name="i-lucide-x" class="h-3 w-3 text-muted" />
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                <section class="relative mt-3 min-h-11 border-t border-default/60 pt-3">
                  <div class="flex justify-center">
                    <div class="flex h-11 max-w-full items-center gap-1 rounded-full border border-default/70 bg-default/90 p-1">
                      <button
                        type="button"
                        class="inline-flex h-full items-center rounded-full px-3 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                        :class="footerActivePanel === 'memories' ? 'gap-1.5 bg-[var(--app-primary-surface)] text-[var(--app-primary-surface-text)] ring-1 ring-[var(--app-primary-surface-border)] shadow-sm' : 'gap-1.5 bg-transparent text-muted hover:bg-muted/35 hover:text-default hover:ring-1 hover:ring-default/80'"
                        @click="togglePanel('memories')"
                      >
                        <span>Media</span>
                        <span
                          v-if="expectedMediaCount > 0"
                          class="flex size-5 items-center justify-center rounded-full border font-display text-micro font-semibold"
                          :class="footerActivePanel === 'memories' ? 'border-[var(--app-primary-surface-border)] bg-[var(--app-primary-surface-hover)] text-[var(--app-primary-surface-text)]' : 'border-default/70 text-muted'"
                        >
                          {{ expectedMediaCount }}
                        </span>
                      </button>

                      <button
                        type="button"
                        class="inline-flex h-full items-center rounded-full px-3 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                        :class="footerActivePanel === 'journal' ? 'gap-1.5 bg-[var(--app-primary-surface)] text-[var(--app-primary-surface-text)] ring-1 ring-[var(--app-primary-surface-border)] shadow-sm' : 'gap-1.5 bg-transparent text-muted hover:bg-muted/35 hover:text-default hover:ring-1 hover:ring-default/80'"
                        @click="togglePanel('journal')"
                      >
                        <span>Journal</span>
                        <span
                          v-if="hasJournalContent"
                          class="inline-flex items-center justify-center"
                        >
                          <UIcon :name="appIcons.journalEntry" />
                        </span>
                      </button>
                    </div>
                  </div>

                  <AppButton
                    class="absolute right-0 top-[calc(50%+0.375rem)] -translate-y-1/2 dark:border-transparent"
                    @click="handleDone"
                  >
                    Done
                  </AppButton>
                </section>
              </div>
            </div>
          </div>

          <Transition
            enter-active-class="origin-left transition-[transform,opacity] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] transform-gpu will-change-transform"
            enter-from-class="scale-x-[0.97] opacity-0"
            enter-to-class="scale-x-100 opacity-100"
            leave-active-class="origin-left transition-[transform,opacity] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] transform-gpu will-change-transform"
            leave-from-class="scale-x-100 opacity-100"
            leave-to-class="scale-x-[0.97] opacity-0"
            @after-leave="handlePanelAfterLeave"
          >
            <div v-if="panelShellOpen" :class="extensionPaneClass">
              <section v-if="activePanel === 'journal'" :class="extensionPanelClass">
                <div class="relative flex h-16 items-center justify-center bg-default/95 px-4 sm:px-5">
                  <h3 class="inline-flex items-center gap-2 text-base font-semibold text-highlighted">
                    <span>{{ selectedPanelLabel }}</span>
                    <span
                      v-if="hasJournalContent"
                      class="inline-flex items-center justify-center text-primary"
                    >
                      <UIcon :name="appIcons.journalEntry" />
                    </span>
                  </h3>
                </div>
                <ClientOnly>
                  <div class="flex min-h-0 flex-1 flex-col overflow-hidden" :style="journalEditorStyle">
                    <UEditor
                      v-slot="{ editor }"
                      v-model="journalEntry"
                      content-type="markdown"
                      :starter-kit="JOURNAL_EDITOR_STARTER_KIT"
                      :editable="!isReadOnly"
                      :placeholder="{ placeholder: 'What do you want to remember?', mode: 'firstLine' }"
                      class="flex min-h-0 flex-1 flex-col"
                      :ui="{
                        root: 'flex min-h-0 flex-1 flex-col',
                        content: 'min-h-0 flex-1 overflow-hidden bg-transparent',
                        base: 'mx-auto h-full w-full max-w-[43rem] overflow-y-auto scroll-pb-[clamp(5rem,18vh,9rem)] px-6 pt-6 pb-8 [font-family:var(--journal-editor-font)] [font-size:var(--journal-editor-font-size)] leading-[1.6] text-default outline-none selection:bg-primary/15 [&_p]:my-3 [&_p]:leading-[inherit] [&_ul]:ps-5 [&_ol]:ps-5 [&_li]:my-1 [&_a]:cursor-pointer [&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_hr]:my-4 [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-[color:var(--journal-editor-divider)] [&_blockquote]:border-s-2 [&_blockquote]:border-primary/30 [&_blockquote]:ps-4 [&_blockquote]:italic [&_pre]:rounded-md [&_pre]:border [&_pre]:border-default/70 [&_pre]:bg-muted/20 [&_pre]:px-4 [&_pre]:py-3 [&_code]:rounded-md [&_code]:border [&_code]:border-default/70 [&_code]:bg-muted/20 [&_code]:px-1.5 [&_code]:py-0.5'
                      }"
                    >
                      <div class="-mt-2 bg-default/95 px-4 py-2 sm:px-5">
                        <div class="mx-auto flex w-full max-w-[43rem] flex-wrap items-center justify-center gap-x-2.5 gap-y-2">
                          <div class="flex shrink-0 items-center gap-1.5">
                            <JournalFontSelect
                              v-model="journalFontModel"
                              size="sm"
                              aria-label="Journal writing font"
                            />
                            <JournalFontSizeSelect
                              v-model="journalFontSizeModel"
                              size="sm"
                              aria-label="Journal writing font size"
                            />
                          </div>
                          <UEditorToolbar
                            :editor="editor"
                            :items="editorToolbarItems"
                            size="sm"
                            variant="ghost"
                            active-variant="soft"
                            :ui="{
                              root: 'min-w-0 flex-1 bg-transparent',
                              base: 'flex-wrap items-center justify-center gap-1.5',
                              group: 'items-center gap-1',
                              separator: 'mx-1 h-5 bg-default/50'
                            }"
                          />
                        </div>
                      </div>
                    </UEditor>
                  </div>
                  <template #fallback>
                    <div class="app-skeleton app-skeleton-card min-h-0 flex-1 rounded-card" />
                  </template>
                </ClientOnly>
              </section>

            <section v-else-if="activePanel === 'memories'" :class="extensionPanelClass">
              <div class="relative flex h-16 items-center justify-between gap-3 bg-default/95 px-4 sm:px-5">
                <div class="flex min-w-32" />

                <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <h3 class="inline-flex items-center gap-2 text-base font-semibold text-highlighted">
                    <span>{{ selectedPanelLabel }}</span>
                    <span
                      v-if="expectedMediaCount > 0"
                      class="inline-flex size-6 items-center justify-center rounded-full border border-primary/20 bg-primary/10 font-display text-caption font-semibold text-primary"
                    >
                      {{ expectedMediaCount }}
                    </span>
                  </h3>
                </div>

                <div class="flex min-w-32 justify-end">
                  <UPopover v-model:open="addMediaPopoverOpen" :content="{ side: 'bottom', align: 'end', sideOffset: 6 }">
                    <AppButton
                      trailing-icon="i-lucide-chevron-down"
                      :disabled="uploadControlsDisabled"
                    >
                      Add
                    </AppButton>
                    <template #content>
                      <div class="w-44 space-y-1 p-1.5">
                        <button
                          type="button"
                          class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-default transition-colors hover:bg-muted/20 disabled:cursor-not-allowed disabled:opacity-50"
                          :disabled="uploadControlsDisabled"
                          @click="openAddPhotosFromPhone"
                        >
                          <UIcon name="i-lucide-smartphone" class="h-4 w-4 text-primary" />
                          <span>From phone</span>
                        </button>
                        <button
                          type="button"
                          class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-default transition-colors hover:bg-muted/20 disabled:cursor-not-allowed disabled:opacity-50"
                          :disabled="uploadControlsDisabled"
                          @click="openAddPhotosFromComputer"
                        >
                          <UIcon name="i-lucide-computer" class="h-4 w-4 text-primary" />
                          <span>From computer</span>
                        </button>
                      </div>
                    </template>
                  </UPopover>
                </div>
              </div>
              <div class="flex min-h-0 flex-1 flex-col space-y-4 p-4 sm:p-5">
                <!-- Trial ended: no media note here; the read-only notice and header already say why. -->
                <div v-if="!canUpload && (isReadonlyExample || !accessArchived)" class="text-xs text-muted">
                  {{ isReadonlyExample
                    ? 'Example media is read-only.'
                    : !authUserId
                      ? 'Sign in to upload media.'
                      : mediaItemLimitMessage('journal entry') }}
                </div>

                <div v-if="uploadItems.length > 0" class="mx-auto w-fit min-w-[min(18rem,100%)] max-w-full space-y-3 rounded-card border border-default/60 bg-default/90 p-3">
                  <MediaUploadProgress :progress="journalMediaUploadProgress">
                    <template #actions>
                      <div class="flex items-center gap-1">
                        <UButton
                          v-if="uploadCounters.failed > 0"
                          size="sm"
                          color="neutral"
                          variant="outline"
                          icon="i-lucide-rotate-cw"
                          aria-label="Retry all failed uploads"
                          @click="retryFailedUploads"
                        >
                          Retry all
                        </UButton>
                        <UButton
                          v-if="uploadCounters.done > 0 && uploadCounters.active === 0"
                          size="sm"
                          color="neutral"
                          variant="ghost"
                          icon="i-lucide-check-check"
                          aria-label="Dismiss completed uploads"
                          @click="dismissCompletedUploads"
                        >
                          Clear
                        </UButton>
                      </div>
                    </template>
                  </MediaUploadProgress>

                  <!-- Per-file recovery details for failed uploads only -->
                  <div v-if="failedUploadItems.length > 0" class="space-y-2 border-t border-default/70 pt-2.5">
                    <div
                      v-for="u in failedUploadItems"
                      :key="u.localId"
                      class="flex items-center justify-between gap-3 rounded-md border border-error/30 bg-error/10 px-3 py-2 text-xs"
                    >
                      <div class="min-w-0 flex-1">
                        <div class="truncate font-medium text-default">{{ u.originalName }}</div>
                        <div class="truncate text-error">{{ u.error || 'Upload failed' }}</div>
                      </div>
                      <div class="flex shrink-0 items-center gap-1">
                        <UButton
                          size="sm"
                          color="neutral"
                          variant="outline"
                          icon="i-lucide-rotate-cw"
                          aria-label="Retry upload"
                          @click="retryUpload(u)"
                        >
                          Retry
                        </UButton>
                        <UButton
                          size="xs"
                          color="neutral"
                          variant="ghost"
                          icon="i-lucide-x"
                          aria-label="Remove failed upload"
                          @click="removeUploadItem(u.localId)"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div v-if="shouldShowMemoryGallerySkeletons()" class="space-y-2">
                  <div class="grid gap-3" :class="captureGridColumns === 3 ? 'grid-cols-3' : 'grid-cols-2'">
                    <div
                      v-for="index in photoSkeletonCount"
                      :key="`photo-skeleton-${index}`"
                      class="app-skeleton app-skeleton-card rounded-md"
                      :class="captureGridColumns === 3 ? 'aspect-square' : 'aspect-[4/5]'"
                    />
                  </div>
                </div>
                <div v-else-if="mediaError && mediaItems.length === 0" class="text-xs text-error">{{ mediaError }}</div>

                <div
                  v-if="mediaItems.length > 0"
                  ref="captureGridViewportRef"
                  class="min-h-0 flex-1"
                  :class="captureGridWrapClass"
                  @dragover="handleMediaGridDragOver"
                  @drop="dropMediaGrid"
                >
                  <div class="flex items-start gap-3" :class="captureGridContentClass">
                    <div
                      v-for="(columnItems, columnIndex) in captureMasonryColumns"
                      :key="`capture-column-${columnIndex}`"
                      class="flex min-w-0 flex-1 flex-col gap-3"
                    >
                      <div
                        v-for="{ item: m, index } in columnItems"
                        :key="m.id"
                        :draggable="!isReadOnly"
                        class="group relative cursor-grab active:cursor-grabbing"
                        :class="mediaDragState?.id === m.id ? 'opacity-55' : ''"
                        @dragstart="startMediaDrag(m, $event)"
                        @dragover="updateMediaDragTarget(m, $event)"
                        @drop="dropMediaItem(m, $event)"
                        @dragend="endMediaDrag"
                      >
                        <div
                          v-if="mediaDragIndicatorPosition(m)"
                          class="pointer-events-none absolute inset-y-0 z-30 w-1 rounded-full bg-primary shadow-sm"
                          :class="mediaDragIndicatorPosition(m)"
                        />

                        <button
                          type="button"
                          class="relative block w-full cursor-grab overflow-hidden rounded-md border active:cursor-grabbing"
                          :class="isMemoryOriginalResolved(m) ? 'border-default bg-default' : 'border-transparent bg-transparent'"
                          :style="captureTileAspectStyle(m)"
                          @click="openSlideshow(index)"
                        >
                          <div
                            v-if="!isMemoryOriginalResolved(m)"
                            class="absolute inset-0 overflow-hidden rounded-md"
                          >
                            <div class="app-skeleton app-skeleton-card h-full w-full rounded-md" />
                          </div>
                          <img
                            :src="memoryGalleryTileSrc(m)"
                            alt=""
                            draggable="false"
                            class="absolute inset-0 block h-full w-full object-cover"
                            :class="isMemoryOriginalResolved(m) ? 'opacity-100' : 'opacity-0'"
                            loading="lazy"
                            decoding="async"
                            :fetchpriority="memoryGalleryTilePriority(index)"
                            @load="handleMemoryGalleryTileLoad(m)"
                            @error="handleMemoryGalleryTileError(m)"
                          >
                          <div
                            v-if="isVideoMediaItem(m) && isMemoryOriginalResolved(m)"
                            class="pointer-events-none absolute inset-0 flex items-center justify-center bg-gradient-to-t from-black/28 via-black/0 to-black/12"
                          >
                            <div class="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-white shadow-lg">
                              <UIcon name="i-lucide-play" class="ml-0.5 h-5 w-5" />
                            </div>
                          </div>
                          <div
                            v-if="isVideoMediaItem(m) && isMemoryOriginalResolved(m) && mediaDurationLabel(m.durationMs)"
                            class="pointer-events-none absolute bottom-2 left-2 rounded-full bg-black/72 px-2 py-0.5 font-display text-caption font-medium text-white"
                          >
                            {{ mediaDurationLabel(m.durationMs) }}
                          </div>
                        </button>

                        <div
                          v-if="!isReadOnly"
                          aria-hidden="true"
                          class="pointer-events-none absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-white opacity-0 shadow-sm transition-opacity group-hover:opacity-100"
                        >
                          <UIcon name="i-lucide-grip-vertical" class="h-4 w-4" />
                        </div>

                        <button
                          v-if="!isReadonlyExample"
                          type="button"
                          draggable="false"
                          class="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white opacity-0 transition-opacity hover:bg-black focus:opacity-100 focus:outline-none focus:ring-2 focus:ring-primary group-hover:opacity-100"
                          :aria-label="`Remove media ${index + 1}`"
                          @click.stop="removeMedia(m.id)"
                        >
                          <UIcon name="i-lucide-x" class="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                <div v-else-if="!mediaLoading && !mediaError" class="flex min-h-0 flex-1 items-center justify-center rounded-card border border-dashed border-default/60 bg-default/40 px-4 py-6 text-sm text-muted">
                  No media yet.
                </div>
              </div>
            </section>
            </div>
          </Transition>
        </div>
      </div>
    </template>
  </UModal>

  <UModal
    v-model:open="phoneDialogOpen"
    :close="false"
    :ui="{ content: 'sm:max-w-lg border-0 ring-0 shadow-none' }"
  >
    <template #header>
      <div class="w-full space-y-1">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-base font-semibold text-highlighted">Upload media from phone</h2>
          <UButton
            class="web-close-x -mr-1.5 shrink-0"
            color="error"
            variant="ghost"
            square
            icon="i-lucide-x"
            aria-label="Close"
            @click="phoneDialogOpen = false"
          />
        </div>
        <p class="text-sm text-muted">Scan the QR code or open the link on your phone. Keep the desktop modal open for live updates.</p>
      </div>
    </template>
    <template #body>
      <div class="space-y-4">
        <div v-if="phoneSessionCreating" class="flex items-center gap-2 text-sm text-muted">
          <UIcon name="i-lucide-loader-circle" class="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
          Creating secure upload link…
        </div>

        <UAlert
          v-else-if="phoneSessionError"
          color="error"
          variant="soft"
          title="Failed to create phone upload link"
          :description="phoneSessionError"
        />

        <template v-else-if="phoneSession">
          <div class="text-xs text-muted">
            <span v-if="phoneSessionExpired">This link has expired.</span>
            <span v-else>
              Expires at
              {{ new Date(phoneSession.expiresAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) }}
            </span>
          </div>

          <div class="flex items-start gap-3">
            <img v-if="phoneQr" :src="phoneQr" alt="QR code" class="w-28 h-28 rounded bg-white p-1 border border-default">
            <div class="flex-1 space-y-2">
              <UInput :model-value="phoneSession.absoluteUrl" readonly size="sm" />
              <div class="flex flex-wrap gap-2">
                <UButton size="xs" color="neutral" variant="soft" icon="i-lucide-copy" :disabled="phoneSessionExpired" @click="copyPhoneLink">
                  Copy
                </UButton>
                <UButton size="xs" color="neutral" variant="soft" icon="i-lucide-external-link" :to="phoneSessionExpired ? undefined : phoneSession.absoluteUrl" :disabled="phoneSessionExpired" target="_blank">
                  Open
                </UButton>
                <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-refresh-cw" @click="regeneratePhoneUploadLink">
                  Regenerate
                </UButton>
              </div>
            </div>
          </div>
        </template>

        <div v-if="phoneSessionError" class="flex justify-end">
          <UButton size="sm" color="neutral" variant="outline" icon="i-lucide-refresh-cw" @click="regeneratePhoneUploadLink">
            Try again
          </UButton>
        </div>
      </div>
    </template>
  </UModal>

  <AppPhotoSlideshowModal
    v-model:open="slideshowOpen"
    v-model:index="slideshowIndex"
    :items="slideshowItems"
    title="Media viewer"
    description="Review attached media for the selected day."
  />

  <UModal
    :open="!!pendingMetadataDelete"
    title="Delete journal metadata"
    description="Confirm journal metadata deletion."
    :ui="{ content: 'w-[calc(100vw-2rem)] max-w-sm border-0 ring-0 shadow-none' }"
    @update:open="(value) => { if (!value) pendingMetadataDelete = null }"
  >
    <template #content>
      <UCard :ui="{ root: 'border-0 ring-0 shadow-none', header: 'p-4', body: 'p-4', footer: 'p-4' }">
        <template #header>
          <div class="flex items-center justify-between gap-3">
            <h3 class="text-base font-semibold text-highlighted">Delete {{ pendingMetadataDelete?.kind === 'tag' ? 'tag' : 'status' }}?</h3>
            <UButton color="error" variant="ghost" icon="i-lucide-x" class="web-close-x" aria-label="Close delete confirmation" @click="pendingMetadataDelete = null" />
          </div>
        </template>

        <p class="text-sm leading-6 text-muted">
          <template v-if="pendingMetadataDelete?.used">
            This {{ pendingMetadataDelete.kind === 'tag' ? 'tag' : 'status' }} is used in previous entries. Deleting it will also remove it from those entries.
          </template>
          <template v-else>
            Delete this {{ pendingMetadataDelete?.kind === 'tag' ? 'tag' : 'status' }}? This cannot be undone.
          </template>
        </p>

        <template #footer>
          <div class="flex items-center justify-end gap-2">
            <AppButton tone="secondary" @click="pendingMetadataDelete = null">
              Cancel
            </AppButton>
            <AppButton tone="danger" icon="i-lucide-trash-2" @click="confirmDeleteMetadata">
              Delete
            </AppButton>
          </div>
        </template>
      </UCard>
    </template>
  </UModal>
</template>
