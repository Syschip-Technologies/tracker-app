<script setup lang="ts">
import type { DayEntry } from '../../../lib/domain/appData';
import type { JournalStatusSelections, JournalStatusSeries, JournalSwatch, JournalTag } from '~~/lib/domain/journal';
import {
  findJournalStatusOption,
  getEnabledJournalStatusSeries,
  mergeJournalDayMetadata,
  normalizeJournalDayMetadata,
  pickAutoJournalTagSwatch,
  resolveJournalTags
} from '~~/lib/domain/journal';
import { journalDotStyle, journalSelectedStyle } from '~~/app/utils/journalUi';
import { extForType, IMAGE_UPLOAD_ACCEPT, makeJpegThumbnail, measureImageDimensions, normalizeOriginalImage, qrDataUrl } from '~~/app/utils/mediaClient';

const PHONE_POLL_INTERVAL_MS = 2500;
const MAX_FILES_PER_BATCH = 12;
const MAX_UPLOAD_ATTEMPTS = 3;
const UPLOAD_RETRY_BASE_DELAY_MS = 450;
const UPLOAD_DONE_AUTO_CLEAR_DELAY_MS = 1200;
const MEDIA_STORAGE_KEY_PREFIX = 'tracker.media.v1';
const SLIDESHOW_PRELOAD_LIMIT = 48;

const props = defineProps<{
  isOpen: boolean;
  dateKey: string;
  entry?: DayEntry;
}>();

const emit = defineEmits<{
  'update:isOpen': [value: boolean];
  close: [];
  save: [patch: Partial<DayEntry>];
  'media-count-change': [payload: { count: number; firstThumbUrl: string | null }];
}>();

const summary = ref('');
const journalEntry = ref('');
const statusSelections = ref<JournalStatusSelections>({});
const tagIds = ref<string[]>([]);
const DEFAULT_WORKSPACE_PANEL = 'journal' as const;
const activePanel = ref<'journal' | 'memories' | null>(null);
const lastPanel = ref<'journal' | 'memories'>(DEFAULT_WORKSPACE_PANEL);
const tagSearch = ref('');
const tagPickerOpen = ref(false);
const suppressCloseSave = ref(false);
const toast = useToast();
const supabaseUser = useSupabaseUser();
const { journalStatusSeries, journalTags, setJournalTags, persistNow } = useUserPreferences();

type DayMediaItem = {
  id: string;
  source: 'desktop' | 'phone';
  createdAt: string;
  originalUrl: string;
  thumbUrl: string;
  width: number | null;
  height: number | null;
  aspectRatio: number | null;
};

type CachedDayMedia = {
  items: DayMediaItem[];
  fetchedAt: number;
};

type UploadStatus = 'queued' | 'preparing' | 'ready' | 'uploading' | 'attaching' | 'done' | 'failed';

type UploadItem = {
  localId: string;
  mediaId: string;
  queueOrder: number;
  file: File;
  originalName: string;
  status: UploadStatus;
  error: string | null;
  progressOriginal: number;
  progressThumb: number;
  originalPathname: string | null;
  thumbPathname: string | null;
  preparedOriginal: File | null;
  preparedThumb: File | null;
  originalWidth: number | null;
  originalHeight: number | null;
  thumbWidth: number | null;
  thumbHeight: number | null;
  attemptCount: number;
  maxAttempts: number;
};

type PhoneSession = {
  token: string;
  uploadUrl: string;
  absoluteUrl: string;
  expiresAt: number;
};

const authUserId = computed<string | null>(() => {
  const u = supabaseUser.value as any;
  const id = (u?.sub ?? u?.id ?? null) as string | null;
  return typeof id === 'string' && id.length > 0 ? id : null;
});

const canUpload = computed(() => !!authUserId.value);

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
const phoneNowTick = ref(Date.now());
let phonePollTimer: ReturnType<typeof setInterval> | null = null;
let phoneLocalhostHintShown = false;
const nextQueueOrder = ref(1);

const slideshowOpen = ref(false);
const slideshowIndex = ref(0);
const slideshowPreloadedUrls = new Set<string>();
const slideshowPreloadImages = new Map<string, HTMLImageElement>();
const memoryOriginalImageStatus = ref<Record<string, 'loading' | 'ready' | 'failed'>>({});
const memoryOriginalPreloadImages = new Map<string, HTMLImageElement>();

const desktopPicker = ref<HTMLInputElement | null>(null);
let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
let syncingFromEntry = false;
const draftTouched = ref(false);
const lastEmittedSignature = ref('');

const expectedMediaCount = computed(() => Math.max(mediaItems.value.length, props.entry?.mediaCount ?? 0));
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
const selectedTagItemById = (tagId: string) => (
  selectedTagItems.value.find((tag) => tag.id === tagId)
  ?? visibleTagLibrary.value.find((tag) => tag.id === tagId)
  ?? null
);
const normalizedTagSearch = computed(() => normalizeTagLabel(tagSearch.value));
const hasExactTagMatch = computed(() => {
  const search = normalizedTagSearch.value;
  if (!search) return false;
  const normalizedId = normalizeTagId(search);
  return journalTags.value.some((tag) => (
    normalizeTagLabel(tag.label) === search
    || normalizeTagId(tag.id) === normalizedId
  ));
});
const canCreateTagFromSearch = computed(() => normalizedTagSearch.value.length > 0 && !hasExactTagMatch.value);
const tagCreateItemConfig = computed(() => (
  canCreateTagFromSearch.value
    ? { when: 'always' as const, position: 'bottom' as const }
    : false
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
  'grid w-full grid-cols-1 gap-0 md:grid-cols-[26.5rem_minmax(0,1fr)] md:items-start'
));
const corePaneClass = computed(() => 'relative w-full md:w-[26.5rem] md:self-start');
const coreSurfaceClass = computed(() => (
  panelShellActive.value
    ? 'relative z-10 overflow-hidden rounded-l-[1.25rem] rounded-r-none bg-[color:var(--habit-modal-flat-bg)] shadow-xl md:shadow-none md:after:pointer-events-none md:after:absolute md:after:bottom-0 md:after:right-0 md:after:top-0 md:after:w-px md:after:bg-[color:var(--app-soft-secondary-bg)]'
    : 'overflow-hidden rounded-[1.25rem] bg-[color:var(--habit-modal-flat-bg)] shadow-xl'
));
const coreBodyClass = computed(() => (
  'flex flex-col px-4 py-3.5 sm:px-5'
));
const extensionPaneClass = computed(() => (
  'min-h-0 w-full self-start md:min-w-0 md:w-full md:self-start'
));
const extensionPanelClass = computed(() => (
  'flex min-h-0 flex-1 flex-col overflow-hidden rounded-[1.25rem] bg-[color:var(--habit-modal-flat-bg)] shadow-xl md:rounded-tl-none md:h-[78dvh] md:max-h-[78dvh] md:shadow-none'
));
const CAPTURE_GRID_GAP_PX = 12;
const CAPTURE_MODAL_EXPANDED_WIDTH_REM = 76;
const CAPTURE_MODAL_CORE_WIDTH_REM = 26.5;
const CAPTURE_MODAL_SIDE_MARGIN_PX = 24;
const CAPTURE_FALLBACK_ASPECT_RATIO = 1;
const CAPTURE_MIN_ASPECT_RATIO = 0.68;
const CAPTURE_MAX_ASPECT_RATIO = 1.55;
const CAPTURE_PREFER_TWO_COLUMN_UNTIL_COUNT = 5;
const CAPTURE_TWO_COLUMN_MAX_HEIGHT_MULTIPLIER = 1.55;
const captureGridViewportRef = ref<HTMLElement | null>(null);
const captureGridColumns = ref<2 | 3>(2);
const captureGridLayoutReady = ref(false);
const captureGridWrapClass = computed(() => (
  captureGridColumns.value === 3 ? 'overflow-y-auto pr-1' : 'overflow-hidden'
));
const captureGridContentClass = computed(() => (
  captureGridLayoutReady.value ? 'opacity-100' : 'pointer-events-none opacity-0'
));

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
}

function isMemoryOriginalReady(item: DayMediaItem) {
  return memoryOriginalImageStatus.value[originalMediaUrl(item)] === 'ready';
}

function memoryGalleryTileSrc(item: DayMediaItem) {
  return isMemoryOriginalReady(item) ? originalMediaUrl(item) : thumbMediaUrl(item);
}

function memoryGalleryTilePriority(index: number) {
  return index < 4 ? 'high' : 'auto';
}

function shouldShowMemoryGallerySkeletons() {
  return mediaLoading.value && mediaItems.value.length === 0 && expectedMediaCount.value > 0;
}

function normalizedCaptureAspectRatio(item: DayMediaItem) {
  let ratio = CAPTURE_FALLBACK_ASPECT_RATIO;
  if (typeof item.aspectRatio === 'number' && Number.isFinite(item.aspectRatio) && item.aspectRatio > 0) {
    ratio = item.aspectRatio;
  } else if (typeof item.width === 'number' && typeof item.height === 'number' && item.width > 0 && item.height > 0) {
    ratio = item.width / item.height;
  }
  return Math.min(CAPTURE_MAX_ASPECT_RATIO, Math.max(CAPTURE_MIN_ASPECT_RATIO, ratio));
}

function captureTileAspectStyle(item: DayMediaItem) {
  return {
    aspectRatio: String(normalizedCaptureAspectRatio(item))
  };
}

type CaptureMasonryItem = { item: DayMediaItem; index: number };

function buildCaptureMasonryColumns(items: DayMediaItem[], columnCount: number) {
  const columns: CaptureMasonryItem[][] = Array.from({ length: columnCount }, () => []);
  const estimatedHeights = Array.from({ length: columnCount }, () => 0);

  items.forEach((item, index) => {
    const nextColumn = estimatedHeights.indexOf(Math.min(...estimatedHeights));
    columns[nextColumn].push({ item, index });
    estimatedHeights[nextColumn] += 1 / normalizedCaptureAspectRatio(item);
  });

  return columns;
}

const captureMasonryColumns = computed(() => (
  buildCaptureMasonryColumns(mediaItems.value, captureGridColumns.value)
));

function estimateCaptureMasonryHeight(width: number, columnCount: number) {
  if (!mediaItems.value.length) return 0;

  const columnWidth = (width - CAPTURE_GRID_GAP_PX * (columnCount - 1)) / columnCount;
  const estimatedHeights = Array.from({ length: columnCount }, () => 0);

  for (const item of mediaItems.value) {
    const nextColumn = estimatedHeights.indexOf(Math.min(...estimatedHeights));
    const itemHeight = columnWidth / normalizedCaptureAspectRatio(item);
    estimatedHeights[nextColumn] += itemHeight;
    if (estimatedHeights[nextColumn] > itemHeight) {
      estimatedHeights[nextColumn] += CAPTURE_GRID_GAP_PX;
    }
  }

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
  const shouldUseThreeColumns = mediaItems.value.length > CAPTURE_PREFER_TWO_COLUMN_UNTIL_COUNT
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
    { kind: 'undo', icon: 'i-lucide-undo-2' },
    { kind: 'redo', icon: 'i-lucide-redo-2' }
  ],
  [
    { kind: 'paragraph', label: 'P' },
    { kind: 'heading', level: 1, label: 'H1' },
    { kind: 'heading', level: 2, label: 'H2' }
  ],
  [
    { kind: 'bulletList', icon: 'i-lucide-list' },
    { kind: 'orderedList', icon: 'i-lucide-list-ordered' },
    { kind: 'blockquote', icon: 'i-lucide-quote' },
    { kind: 'codeBlock', icon: 'i-lucide-square-code' }
  ],
  [
    { kind: 'mark', mark: 'bold', icon: 'i-lucide-bold' },
    { kind: 'mark', mark: 'italic', icon: 'i-lucide-italic' },
    { kind: 'mark', mark: 'strike', icon: 'i-lucide-strikethrough' },
    { kind: 'mark', mark: 'code', icon: 'i-lucide-code' }
  ],
  [
    { kind: 'link', icon: 'i-lucide-link' }
  ]
];

const selectedPanelLabel = computed(() => (
  activePanel.value === 'memories' ? 'Memories' : 'Journal'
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

const uploadOverallProgress = computed(() => {
  const total = uploadItems.value.length;
  if (!total) return 0;
  const sum = uploadItems.value.reduce((acc, item) => {
    if (item.status === 'done') return acc + 100;
    if (item.status === 'attaching') return acc + 95;
    if (item.status === 'failed') return acc + Math.max(0, Math.round((item.progressOriginal + item.progressThumb) / 2));
    return acc + Math.max(0, Math.round((item.progressOriginal + item.progressThumb) / 2));
  }, 0);
  return Math.min(100, Math.round(sum / total));
});

const uploadSummaryText = computed(() => {
  const c = uploadCounters.value;
  return `${c.done}/${c.total} done${c.failed ? `, ${c.failed} failed` : ''}${c.active ? `, ${c.active} active` : ''}`;
});

const phoneSessionExpired = computed(() => {
  const now = phoneNowTick.value;
  const s = phoneSession.value;
  if (!s) return false;
  return now >= s.expiresAt;
});

const draftSignature = () => JSON.stringify({
  text: summary.value,
  journalEntry: journalEntry.value,
  statusSelections: statusSelections.value,
  tagIds: tagIds.value
});

const hasChanges = () => {
  const entry = props.entry;
  const baseText = entry?.text ?? '';
  const baseJournal = entry?.journalEntry ?? '';
  const baseMetadata = normalizeJournalDayMetadata(entry ?? {});

  return summary.value !== baseText
    || journalEntry.value !== baseJournal
    || JSON.stringify(statusSelections.value) !== JSON.stringify(baseMetadata.statusSelections)
    || JSON.stringify(tagIds.value) !== JSON.stringify(baseMetadata.tagIds);
};

const emitSaveIfChanged = () => {
  if (!hasChanges()) return;
  const signature = draftSignature();
  if (signature === lastEmittedSignature.value) return;
  const metadata = mergeJournalDayMetadata(props.entry ?? {}, {
    statusSelections: statusSelections.value,
    tagIds: tagIds.value
  });
  lastEmittedSignature.value = signature;
  emit('save', {
    text: summary.value,
    journalEntry: journalEntry.value,
    statusSelections: metadata.statusSelections,
    tagIds: metadata.tagIds
  });
};

const clearAutosaveTimer = () => {
  if (!autosaveTimer) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
};

const scheduleAutosave = () => {
  if (!props.isOpen || syncingFromEntry) return;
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
  lastEmittedSignature.value = draftSignature();
  queueMicrotask(() => {
    syncingFromEntry = false;
  });
};

const selectStatus = (seriesId: string, rawValue: unknown) => {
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
  const hasExtendedJournal = journalEntry.value.trim().length > 0;
  const hasExtendedMemories = expectedMediaCount.value > 0;

  if (hasExtendedJournal) {
    lastPanel.value = 'journal';
    activePanel.value = 'journal';
    panelShellOpen.value = true;
    panelLeaving.value = false;
    return;
  }

  if (hasExtendedMemories) {
    lastPanel.value = 'memories';
    activePanel.value = 'memories';
    panelShellOpen.value = true;
    panelLeaving.value = false;
    return;
  }

  lastPanel.value = DEFAULT_WORKSPACE_PANEL;
  activePanel.value = null;
  panelShellOpen.value = false;
  panelLeaving.value = false;
};

const toggleWorkspacePanel = () => {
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

const updateTagSearch = (value: string) => {
  tagSearch.value = value;
  if (value.trim()) {
    tagPickerOpen.value = true;
  }
};

const normalizeTagLabel = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 40).trim();

const normalizeTagId = (value: string) => (
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
);

const buildUniqueTagId = (label: string) => {
  const existingIds = new Set(journalTags.value.map((tag) => tag.id));
  const base = normalizeTagId(label) || 'tag';
  if (!existingIds.has(base)) return base;

  let suffix = 2;
  while (suffix < 1000) {
    const candidate = `${base.slice(0, Math.max(1, 48 - String(suffix).length - 1))}-${suffix}`;
    if (!existingIds.has(candidate)) return candidate;
    suffix += 1;
  }

  return `${base.slice(0, 42)}-${Date.now().toString(36).slice(-5)}`.slice(0, 48);
};

const pickAutoTagSwatch = (label: string): JournalSwatch => pickAutoJournalTagSwatch(journalTags.value, label);

const createOrSelectTagFromSearch = async (searchValue = tagSearch.value) => {
  const label = normalizeTagLabel(searchValue);
  if (!label) return false;

  const normalizedId = normalizeTagId(label);
  const existing = journalTags.value.find((tag) => (
    normalizeTagLabel(tag.label) === label
    || normalizeTagId(tag.id) === normalizedId
  ));

  if (existing) {
    if (!existing.enabled) {
      setJournalTags(journalTags.value.map((tag) => (
        tag.id === existing.id ? { ...tag, enabled: true } : tag
      )));
      void persistNow();
    }
    if (!tagIds.value.includes(existing.id)) {
      tagIds.value = [...tagIds.value, existing.id];
    }
    tagSearch.value = '';
    return true;
  }

  const sortOrder = journalTags.value.reduce((max, tag) => Math.max(max, tag.sortOrder), -1) + 1;
  const nextTag: JournalTag = {
    id: buildUniqueTagId(label),
    label,
    swatch: pickAutoTagSwatch(label),
    enabled: true,
    sortOrder
  };

  setJournalTags([...journalTags.value, nextTag]);
  void persistNow();
  tagIds.value = [...tagIds.value, nextTag.id];
  tagSearch.value = '';
  return true;
};

const handleTagCreate = async (value: string) => {
  await createOrSelectTagFromSearch(value);
  tagPickerOpen.value = false;
  tagSearch.value = '';
};

const handleTagIdsChange = (value: unknown) => {
  tagIds.value = Array.isArray(value)
    ? value.map((item) => String(item)).filter(Boolean)
    : [];
  tagPickerOpen.value = false;
  tagSearch.value = '';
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

const statusOptionsForSeries = (series: JournalStatusSeries) => {
  const hasSelection = Boolean(statusSelections.value[series.id]);
  return [
  ...series.options.map((option) => ({
    label: option.label,
    value: option.id,
    swatch: option.swatch
  })),
    ...(hasSelection ? [
      { type: 'separator' as const },
      { label: 'None', value: STATUS_NONE_VALUE }
    ] : [])
  ];
};

const statusItemSwatch = (item: unknown): JournalSwatch | undefined => {
  if (!item || typeof item !== 'object' || !('swatch' in item)) return undefined;
  return (item as { swatch?: JournalSwatch }).swatch;
};

const isStatusSeparator = (item: unknown): item is { type: 'separator' } => {
  if (!item || typeof item !== 'object' || !('type' in item)) return false;
  return (item as { type?: unknown }).type === 'separator';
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
  } catch (err) {
    console.warn('[JournalModal] Failed to read media cache', err);
    return {};
  }
}

function persistMediaCache() {
  if (!import.meta.client) return;
  const uid = mediaCacheHydratedUid.value;
  if (!uid) return;
  try {
    localStorage.setItem(mediaStorageKey(uid), JSON.stringify(mediaCache.value));
  } catch (err) {
    console.warn('[JournalModal] Failed to persist media cache', err);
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
    firstThumbUrl: count > 0 ? (props.entry?.mediaThumbUrl ?? null) : null
  };
}

function mediaCacheMatchesEntry(entry: CachedDayMedia | null, summary = expectedMediaSummary()) {
  const cachedCount = entry?.items.length ?? 0;
  if (cachedCount !== summary.count) return false;
  if (summary.count === 0) return true;

  const cachedThumbUrl = entry?.items[0]?.thumbUrl ?? null;
  return Boolean(summary.firstThumbUrl) && cachedThumbUrl === summary.firstThumbUrl;
}

function shouldRefreshMediaOnOpen() {
  const cached = mediaCacheEntry(props.dateKey);
  const summary = expectedMediaSummary();
  if (!cached) {
    return summary.count > 0;
  }
  return !mediaCacheMatchesEntry(cached, summary);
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

function uploadStatusLabel(item: UploadItem) {
  if (item.status === 'queued') return 'Queued';
  if (item.status === 'preparing') return 'Preparing';
  if (item.status === 'ready') return 'Ready';
  if (item.status === 'uploading') return `Uploading (attempt ${item.attemptCount}/${item.maxAttempts})`;
  if (item.status === 'attaching') return 'Saving';
  if (item.status === 'done') return 'Done';
  return `Failed (${item.attemptCount}/${item.maxAttempts})`;
}

function uploadStatusColor(item: UploadItem) {
  if (item.status === 'done') return 'success';
  if (item.status === 'failed') return 'error';
  if (item.status === 'uploading' || item.status === 'attaching') return 'primary';
  return 'neutral';
}

async function refreshMedia(opts: { silent?: boolean; force?: boolean } = {}) {
  if (!props.isOpen) return;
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

    const res = await $fetch<{ items: DayMediaItem[] }>(`/api/day/${requestDateKey}/media`);
    if (requestId !== activeMediaRequestId || requestDateKey !== props.dateKey) return;
    const items = res.items ?? [];
    mediaItems.value = items;
    primeMemoryOriginalPreload(items);
    upsertMediaCache(requestDateKey, items);
    emit('media-count-change', {
      count: items.length,
      firstThumbUrl: items[0]?.thumbUrl ?? null
    });
  } catch (err: any) {
    if (!silent && requestId === activeMediaRequestId && requestDateKey === props.dateKey) {
      mediaError.value = err?.statusMessage ?? err?.message ?? 'Failed to load photos';
    }
  } finally {
    if (!silent && requestId === activeMediaRequestId && requestDateKey === props.dateKey) {
      mediaLoading.value = false;
    }
  }
}

function openDesktopPicker() {
  if (!canUpload.value) return;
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
  const picked = files.slice(0, MAX_FILES_PER_BATCH);
  if (files.length > picked.length) {
    toast.add({ title: `Only the first ${MAX_FILES_PER_BATCH} photos were queued` });
  }

  for (const file of picked) {
    uploadItems.value.push({
      localId: crypto.randomUUID(),
      mediaId: crypto.randomUUID(),
      queueOrder: nextQueueOrder.value++,
      file,
      originalName: file.name,
      status: 'queued',
      error: null,
      progressOriginal: 0,
      progressThumb: 0,
      originalPathname: null,
      thumbPathname: null,
      preparedOriginal: null,
      preparedThumb: null,
      originalWidth: null,
      originalHeight: null,
      thumbWidth: null,
      thumbHeight: null,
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
      await $fetch(`/api/media/blob/remove/${encoded}`, { method: 'DELETE' });
    } catch {
      // Best-effort cleanup only.
    }
  }));
}

async function prepareUploadItem(item: UploadItem): Promise<boolean> {
  if (item.preparedOriginal && item.preparedThumb) {
    item.status = 'ready';
    return true;
  }

  item.status = 'preparing';
  item.error = null;
  item.progressOriginal = 0;
  item.progressThumb = 0;

  try {
    const originalNormalized = await normalizeOriginalImage(item.file);
    if (originalNormalized.size > 8 * 1024 * 1024) {
      throw new Error('Original is larger than 8MB');
    }

    const thumbFile = await makeJpegThumbnail(originalNormalized);
    const [originalDimensions, thumbDimensions] = await Promise.all([
      measureImageDimensions(originalNormalized),
      measureImageDimensions(thumbFile)
    ]);

    const originalExt = extForType(originalNormalized.type || 'image/jpeg');
    item.preparedOriginal = new File([originalNormalized], `original.${originalExt}`, {
      type: originalNormalized.type || 'image/jpeg',
      lastModified: originalNormalized.lastModified
    });
    item.preparedThumb = new File([thumbFile], 'thumb.jpg', {
      type: 'image/jpeg',
      lastModified: Date.now()
    });
    item.originalWidth = originalDimensions.width;
    item.originalHeight = originalDimensions.height;
    item.thumbWidth = thumbDimensions.width;
    item.thumbHeight = thumbDimensions.height;
    item.status = 'ready';
    return true;
  } catch (err: any) {
    item.status = 'failed';
    item.error = err?.statusMessage ?? err?.message ?? 'Failed to prepare photo';
    return false;
  }
}

async function uploadPreparedOnce(item: UploadItem) {
  const userId = authUserId.value;
  if (!userId) {
    throw new Error('Uploads are unavailable');
  }
  if (!item.preparedOriginal || !item.preparedThumb) {
    throw new Error('Upload item is not prepared');
  }

  const prefix = `users/${userId}/media/${item.mediaId}`;
  const uploader = useMultipartUpload('/api/media/blob', { concurrent: 2, maxRetry: 3, prefix });

  item.status = 'uploading';
  const originalUpload = uploader(item.preparedOriginal);
  const thumbUpload = uploader(item.preparedThumb);

  const stopOriginal = watch(originalUpload.progress, (p) => (item.progressOriginal = Math.round(p)));
  const stopThumb = watch(thumbUpload.progress, (p) => (item.progressThumb = Math.round(p)));

  let originalPathname: string | null = null;
  let thumbPathname: string | null = null;

  try {
    const [originalRes, thumbRes] = await Promise.all([originalUpload.completed, thumbUpload.completed]);
    if (!originalRes?.pathname || !thumbRes?.pathname) {
      throw new Error('Upload failed');
    }

    originalPathname = originalRes.pathname;
    thumbPathname = thumbRes.pathname;
    item.originalPathname = originalPathname;
    item.thumbPathname = thumbPathname;

    item.status = 'attaching';
    const res = await $fetch<{ items: DayMediaItem[] }>(`/api/day/${props.dateKey}/media`, {
      method: 'POST',
      body: {
        mediaId: item.mediaId,
        originalPathname,
        thumbPathname,
        originalWidth: item.originalWidth,
        originalHeight: item.originalHeight,
        thumbWidth: item.thumbWidth,
        thumbHeight: item.thumbHeight
      }
    });

    const nextItems = res.items ?? [];
    mediaItems.value = nextItems;
    upsertMediaCache(props.dateKey, nextItems);
    item.progressOriginal = 100;
    item.progressThumb = 100;
    item.status = 'done';
    item.error = null;
    scheduleUploadItemClear(item.localId);
    return true;
  } catch (err) {
    await cleanupUploadedPaths([originalPathname, thumbPathname, item.originalPathname, item.thumbPathname]);
    item.originalPathname = null;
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
      item.error = err?.statusMessage ?? err?.message ?? 'Upload failed';
      if (attempt >= item.maxAttempts) {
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
  uploadQueueRunning.value = true;

  try {
    for (const item of uploadItems.value) {
      if (item.status !== 'queued') continue;
      await prepareUploadItem(item);
    }

    // Preserve user-selected order by uploading one item at a time in queue order.
    const readyItems = uploadItems.value
      .filter((item) => item.status === 'ready')
      .sort((a, b) => a.queueOrder - b.queueOrder);
    for (const item of readyItems) {
      await uploadWithRetry(item);
    }

    if (uploadCounters.value.done > 0) {
      toast.add({ title: `Uploaded ${uploadCounters.value.done} photo${uploadCounters.value.done === 1 ? '' : 's'}` });
    }
  } finally {
    uploadQueueRunning.value = false;
  }
}

function retryUpload(item: UploadItem) {
  if (item.status !== 'failed') return;
  item.error = null;
  if (!item.preparedOriginal || !item.preparedThumb) {
    item.status = 'queued';
    item.attemptCount = 0;
  } else {
    item.status = 'ready';
    item.attemptCount = 0;
  }
  void runUploadQueue();
}

function retryFailedUploads() {
  let any = false;
  for (const item of uploadItems.value) {
    if (item.status !== 'failed') continue;
    any = true;
    item.error = null;
    item.attemptCount = 0;
    item.status = item.preparedOriginal && item.preparedThumb ? 'ready' : 'queued';
  }
  if (any) void runUploadQueue();
}

function dismissCompletedUploads() {
  uploadItems.value = uploadItems.value.filter((item) => item.status !== 'done');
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
    await $fetch(`/api/day/${props.dateKey}/media/${id}`, { method: 'DELETE' });
  } catch (err: any) {
    mediaItems.value = previous;
    upsertMediaCache(props.dateKey, previous);
    mediaError.value = err?.statusMessage ?? err?.message ?? 'Failed to remove photo';
  }
}

function startPhonePolling() {
  if (phonePollTimer) clearInterval(phonePollTimer);
  void refreshMedia({ silent: true, force: true });
  phonePollTimer = setInterval(() => {
    phoneNowTick.value = Date.now();
    const s = phoneSession.value;
    if (!s || !props.isOpen) return;
    if (Date.now() >= s.expiresAt) {
      stopPhonePolling();
      return;
    }
    void refreshMedia({ silent: true, force: true });
  }, PHONE_POLL_INTERVAL_MS);
}

function stopPhonePolling() {
  if (phonePollTimer) {
    clearInterval(phonePollTimer);
    phonePollTimer = null;
  }
}

async function startPhoneUpload(opts: { force?: boolean } = {}) {
  if (!canUpload.value) return;
  const force = !!opts.force;
  if (!force && phoneSession.value && Date.now() < phoneSession.value.expiresAt - 10_000) {
    return;
  }

  phoneSessionCreating.value = true;
  try {
    const localNow = new Date();
    const localToday = [
      localNow.getFullYear(),
      String(localNow.getMonth() + 1).padStart(2, '0'),
      String(localNow.getDate()).padStart(2, '0')
    ].join('-');

    const res = await $fetch<{ token: string; uploadUrl: string; expiresAt: number }>('/api/media/upload-session', {
      method: 'POST',
      body: {
        scope: 'journal',
        dayDate: props.dateKey,
        maxDayDate: localToday
      }
    });

    const cfg = useRuntimeConfig();
    const configuredBase =
      (typeof cfg.public?.phoneUploadBaseUrl === 'string' && cfg.public.phoneUploadBaseUrl.trim())
        ? cfg.public.phoneUploadBaseUrl.trim()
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
    phoneSession.value = { token: res.token, uploadUrl: res.uploadUrl, expiresAt: res.expiresAt, absoluteUrl: abs };
    phoneQr.value = null;
    phoneNowTick.value = Date.now();

    try {
      phoneQr.value = await qrDataUrl(abs, { width: 256 });
    } catch (err: any) {
      toast.add({ title: 'QR code unavailable', description: err?.message ?? '' });
    }

    startPhonePolling();
  } catch (err: any) {
    toast.add({ title: 'Failed to create phone upload link', description: err?.statusMessage ?? err?.message ?? '' });
  } finally {
    phoneSessionCreating.value = false;
  }
}

function openPhoneUploadDialog() {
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
  queueMicrotask(() => openDesktopPicker());
}

function openAddPhotosFromPhone() {
  queueMicrotask(() => openPhoneUploadDialog());
}

function clearSlideshowPreloadCache() {
  slideshowPreloadedUrls.clear();
  slideshowPreloadImages.clear();
}

function slideshowWrapIndex(index: number, total: number) {
  if (!total) return 0;
  return (index % total + total) % total;
}

function slideshowUrlAt(index: number): string | null {
  const total = mediaItems.value.length;
  if (!total) return null;
  const item = mediaItems.value[slideshowWrapIndex(index, total)];
  if (!item) return null;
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

function preloadSlideshowIndex(index: number) {
  if (!import.meta.client) return;
  const url = slideshowUrlAt(index);
  if (!url || slideshowPreloadedUrls.has(url)) return;

  const img = new Image();
  img.decoding = 'async';
  img.loading = 'eager';
  img.src = url;
  rememberPreloadedImage(url, img);
}

function primeSlideshowAround(index: number) {
  const total = mediaItems.value.length;
  if (!total) return;
  preloadSlideshowIndex(index);
  preloadSlideshowIndex(index - 1);
  preloadSlideshowIndex(index + 1);
  preloadSlideshowIndex(index - 2);
  preloadSlideshowIndex(index + 2);
}

function openSlideshow(index: number) {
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
  [() => props.isOpen, () => props.dateKey],
  ([openNow, dateKey], previous) => {
    if (!openNow) return;
    const [previousOpen, previousDateKey] = previous ?? [false, ''];
    if (!previousOpen || previousDateKey !== dateKey) {
      if (previousDateKey !== dateKey) {
        resetMemoryOriginalPreloadState();
      }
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
      if (!panelShellOpen.value && activePanel.value === null) {
        selectInitialPanel();
      }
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
    tagSearch.value = '';
    tagPickerOpen.value = false;
  }
);

watch(
  [() => props.isOpen, () => props.dateKey, () => props.entry?.mediaCount, () => props.entry?.mediaThumbUrl],
  async ([openNow]) => {
    if (!openNow) return;
    primeMediaStateForOpen();
    if (!shouldRefreshMediaOnOpen()) return;
    await refreshMedia({ force: true });
  },
  { immediate: true, flush: 'sync' }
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
    emit('media-count-change', {
      count: len,
      firstThumbUrl: mediaItems.value[0]?.thumbUrl ?? null
    });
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
  [() => slideshowOpen.value, () => slideshowIndex.value],
  ([isOpen]) => {
    if (!isOpen) return;
    primeSlideshowAround(slideshowIndex.value);
  }
);

watch(
  () => mediaItems.value.map((item) => item.id).join('|'),
  () => {
    primeMemoryOriginalPreload(mediaItems.value);
    clearSlideshowPreloadCache();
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
  clearAutosaveTimer();
  stopPhonePolling();
  clearAllUploadItemTimers();
  clearSlideshowPreloadCache();
});

</script>

<template>
  <UModal
    v-model:open="open"
    title="Journal entry"
    description="Edit the summary, metadata, notes, and photos for this day."
    :close="false"
    :ui="{ header: 'sr-only', content: modalContentClass, body: '!p-0 overflow-visible' }"
  >
    <template #body>
      <div :class="modalViewportClass">
        <input
          ref="desktopPicker"
          type="file"
          :accept="IMAGE_UPLOAD_ACCEPT"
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
                    <div class="app-soft-primary-surface flex h-10 w-10 shrink-0 items-center justify-center rounded-md border text-base font-semibold">
                      {{ dateInfo.dayNum }}
                    </div>
                    <div class="min-w-0">
                      <p class="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">{{ dateInfo.weekday }}</p>
                      <h3 class="truncate text-base font-semibold text-default">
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
                    <UButton color="neutral" variant="ghost" icon="i-lucide-x" aria-label="Close journal composer" @click="handleClose" />
                  </div>
                </div>
              </div>

              <div :class="coreBodyClass">
                <section class="space-y-3">
                  <div class="space-y-2">
                    <div class="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Summary</div>
                    <UTextarea
                      v-model="summary"
                      placeholder="How was your day?"
                      :rows="2"
                      autoresize
                      autofocus
                      class="w-full"
                      :ui="{ base: 'rounded-md border-transparent !ring-0 bg-default/95 px-3.5 py-3 text-sm leading-6 shadow-none focus:ring-0 focus-visible:!ring-0' }"
                    />
                  </div>

                  <div class="grid gap-3" :class="hasStatusSeries ? 'md:grid-cols-2' : 'grid-cols-1'">
                    <div v-if="hasStatusSeries" class="space-y-2">
                      <div class="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Status</div>
                      <div class="grid gap-2">
                        <div
                          v-for="series in enabledStatusSeries"
                          :key="series.id"
                          class="min-w-0"
                        >
                          <USelect
                            :model-value="statusSelections[series.id] ?? undefined"
                            :items="statusOptionsForSeries(series)"
                            value-key="value"
                            label-key="label"
                            :placeholder="series.label"
                            size="sm"
                            variant="outline"
                            color="neutral"
                            class="w-full min-w-[8.5rem]"
                            :style="statusOptionForSeries(series.id) ? journalSelectedStyle(statusOptionForSeries(series.id)!.swatch) : undefined"
                            :ui="{
                              base: 'h-10 min-h-10 w-full rounded-md border border-default/70 bg-[color:var(--habit-modal-flat-bg)] shadow-none focus:ring-0 focus-visible:ring-0',
                              value: 'truncate text-sm font-medium',
                              item: 'min-h-8',
                              itemLabel: 'flex items-center gap-2 text-sm'
                            }"
                            :content="{ side: 'bottom', align: 'start', sideOffset: 4 }"
                            @update:model-value="selectStatus(series.id, $event)"
                          >
                            <template #default>
                              <span class="flex min-w-0 items-center gap-2 truncate">
                                <template v-if="statusOptionForSeries(series.id)">
                                  <span
                                    class="h-3 w-3 shrink-0 rounded-full border border-black/8 dark:border-white/15"
                                    :style="journalDotStyle(statusOptionForSeries(series.id)!.swatch)"
                                  />
                                  <span class="truncate">{{ statusOptionForSeries(series.id)?.label }}</span>
                                </template>
                                <span v-else class="truncate text-[10px] font-semibold uppercase tracking-[0.08em] text-muted">{{ series.label }}</span>
                              </span>
                            </template>
                            <template #item-label="{ item }">
                              <span v-if="!isStatusSeparator(item)" class="flex items-center gap-2">
                                <span
                                  v-if="statusItemSwatch(item)"
                                  class="h-3 w-3 shrink-0 rounded-full border border-black/8 dark:border-white/15"
                                  :style="journalDotStyle(statusItemSwatch(item)!)"
                                />
                                <span>{{ item.label }}</span>
                              </span>
                            </template>
                          </USelect>
                        </div>
                      </div>
                    </div>

                    <div class="space-y-2">
                      <div class="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Tags</div>

                      <UInputMenu
                        v-model:open="tagPickerOpen"
                        v-model:search-term="tagSearch"
                        :model-value="tagIds"
                        :items="tagMenuItems"
                        :placeholder="tagMenuItems.length > 0 ? 'Find or create tags' : 'Type to add a tag'"
                        :content="{ side: 'bottom', align: 'start', sideOffset: 4, collisionPadding: 12, position: 'popper' }"
                        :create-item="tagCreateItemConfig"
                        value-key="id"
                        label-key="label"
                        multiple
                        color="neutral"
                        variant="outline"
                        size="sm"
                        class="w-full"
                        :ui="{
                          base: 'h-10 min-h-10 rounded-md border-default/70 bg-[color:var(--habit-modal-flat-bg)] shadow-none focus:ring-0 focus-visible:ring-0',
                          tagsInput: 'h-full w-full px-0 text-sm',
                          tagsItem: 'hidden',
                          tagsItemText: 'text-[11px] font-medium',
                          tagsItemDelete: 'text-muted hover:text-default',
                          content: 'max-h-72 overflow-y-auto overscroll-contain rounded-md bg-default shadow-lg ring ring-default',
                          item: 'min-h-8 rounded-md border border-transparent px-2.5 py-2 text-sm hover:bg-muted/25',
                          itemLabel: 'flex items-center gap-2 text-sm'
                        }"
                        @update:search-term="updateTagSearch(String($event ?? ''))"
                        @update:model-value="handleTagIdsChange"
                        @create="handleTagCreate"
                      >
                        <template #tags-item-text="{ item }">
                          <span class="flex items-center gap-1.5">
                            <span
                              v-if="selectedTagItemById(String(item))"
                              class="h-2.5 w-2.5 shrink-0 rounded-full border border-black/8 dark:border-white/15"
                              :style="journalDotStyle(selectedTagItemById(String(item))!.swatch)"
                            />
                            <span>{{ selectedTagItemById(String(item))?.label ?? item }}</span>
                          </span>
                        </template>

                        <template #item-label="{ item }">
                          <span class="flex items-center gap-2">
                            <span
                              class="h-3.5 w-3.5 shrink-0 rounded-full border border-black/8 dark:border-white/15"
                              :style="journalDotStyle(item.swatch)"
                            />
                            <span class="truncate">{{ item.label }}</span>
                          </span>
                        </template>

                        <template #create-item-label="{ item }">
                          <span class="flex items-center gap-2">
                            <span
                              class="h-3.5 w-3.5 shrink-0 rounded-full border border-black/8 dark:border-white/15"
                              :style="journalDotStyle(pickAutoTagSwatch(String(item)))"
                            />
                            <span class="truncate">Add “{{ item }}”</span>
                          </span>
                        </template>
                      </UInputMenu>

                      <div v-if="selectedTagItems.length > 0" class="flex flex-wrap gap-1.5">
                        <button
                          v-for="tag in selectedTagItems"
                          :key="tag.id"
                          type="button"
                          class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors hover:opacity-90"
                          :style="journalSelectedStyle(tag.swatch)"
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
                  <div class="flex justify-center px-[3.75rem]">
                    <div class="flex h-11 max-w-full items-center gap-1 rounded-full border border-default/70 bg-default/90 p-1">
                  <button
                    type="button"
                    class="inline-flex h-full items-center rounded-full px-4 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                    :class="footerActivePanel === 'journal' ? 'gap-2 bg-primary/15 text-primary ring-1 ring-primary/30 shadow-sm' : 'gap-2 bg-[color:var(--habit-modal-flat-bg)] text-muted hover:bg-muted/35 hover:text-default hover:ring-1 hover:ring-default/80'"
                    @click="togglePanel('journal')"
                  >
                    <span>Journal</span>
                    <span
                      v-if="hasJournalContent"
                      class="inline-flex items-center justify-center"
                      :class="footerActivePanel === 'journal' ? 'text-primary' : 'text-muted'"
                    >
                      <UIcon name="bi:journals" class="h-3 w-3" />
                    </span>
                  </button>

                  <button
                    type="button"
                    class="inline-flex h-full items-center rounded-full px-4 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                    :class="footerActivePanel === 'memories' ? 'gap-2 bg-primary/15 text-primary ring-1 ring-primary/30 shadow-sm' : 'gap-2 bg-[color:var(--habit-modal-flat-bg)] text-muted hover:bg-muted/35 hover:text-default hover:ring-1 hover:ring-default/80'"
                    @click="togglePanel('memories')"
                  >
                    <span>Memories</span>
                    <span
                      v-if="expectedMediaCount > 0"
                      class="inline-flex size-5 items-center justify-center rounded-full border text-[11px] font-semibold"
                      :class="footerActivePanel === 'memories' ? 'border-primary/20 bg-primary/10 text-primary' : 'border-default/70 text-muted'"
                    >
                      {{ expectedMediaCount }}
                    </span>
                  </button>
                    </div>
                  </div>

                  <UButton
                    color="neutral"
                    variant="outline"
                    class="app-soft-primary-action absolute right-0 top-[calc(50%+0.375rem)] -translate-y-1/2 !border !border-[color:var(--app-soft-primary-border)] dark:!border-transparent"
                    @click="handleDone"
                  >
                    Done
                  </UButton>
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
                <div class="inline-flex items-center gap-2 text-lg font-semibold text-default">
                  <span>{{ selectedPanelLabel }}</span>
                  <span
                    v-if="hasJournalContent"
                    class="inline-flex items-center justify-center text-primary"
                  >
                    <UIcon name="bi:journals" class="h-3 w-3" />
                  </span>
                </div>
              </div>
              <ClientOnly>
                <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
                  <UEditor
                    v-slot="{ editor }"
                    v-model="journalEntry"
                    content-type="markdown"
                    :placeholder="{ placeholder: 'Write more...', mode: 'firstLine' }"
                    class="flex min-h-0 flex-1 flex-col"
                    :ui="{
                      root: 'flex min-h-0 flex-1 flex-col',
                      content: 'min-h-0 flex-1 overflow-hidden bg-transparent',
                      base: 'mx-auto h-full w-full max-w-[43rem] overflow-y-auto px-6 py-6 text-[15px] leading-7 text-default outline-none selection:bg-primary/15 [&_p]:my-3 [&_p]:leading-7 [&_ul]:ps-5 [&_ol]:ps-5 [&_li]:my-1 [&_blockquote]:border-s-2 [&_blockquote]:border-primary/30 [&_blockquote]:ps-4 [&_blockquote]:italic [&_pre]:rounded-md [&_pre]:border [&_pre]:border-default/70 [&_pre]:bg-muted/20 [&_pre]:px-4 [&_pre]:py-3 [&_code]:rounded-md [&_code]:border [&_code]:border-default/70 [&_code]:bg-muted/20 [&_code]:px-1.5 [&_code]:py-0.5'
                    }"
                  >
                    <div class="bg-default/95 px-4 py-3 sm:px-5">
                      <div class="mx-auto flex w-full max-w-[43rem] justify-center">
                        <UEditorToolbar
                          :editor="editor"
                          :items="editorToolbarItems"
                          size="sm"
                          variant="ghost"
                          active-variant="soft"
                          :ui="{
                            root: 'w-full bg-transparent',
                            base: 'flex-wrap items-center justify-center gap-2',
                            group: 'items-center gap-1',
                            separator: 'mx-1 h-5 bg-default/50'
                          }"
                        />
                      </div>
                    </div>
                  </UEditor>
                </div>
                <template #fallback>
                  <div class="app-skeleton app-skeleton-card min-h-0 flex-1 rounded-lg" />
                </template>
              </ClientOnly>
            </section>

            <section v-else-if="activePanel === 'memories'" :class="extensionPanelClass">
              <div class="relative flex h-16 items-center justify-between gap-3 bg-default/95 px-4 sm:px-5">
                <div class="flex min-w-[8rem]" />

                <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div class="inline-flex items-center gap-2 text-lg font-semibold text-default">
                    <span>{{ selectedPanelLabel }}</span>
                    <span
                      v-if="expectedMediaCount > 0"
                      class="inline-flex size-5 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-[11px] font-semibold text-primary"
                    >
                      {{ expectedMediaCount }}
                    </span>
                  </div>
                </div>

                <div class="flex min-w-[8rem] justify-end">
                  <UPopover :content="{ side: 'bottom', align: 'end', sideOffset: 6 }">
                    <UButton
                      color="neutral"
                      variant="outline"
                      trailing-icon="i-lucide-chevron-down"
                      class="app-soft-primary-action"
                      :disabled="!canUpload"
                    >
                      Add
                    </UButton>
                    <template #content>
                      <div class="w-44 space-y-1 p-1.5">
                        <button
                          type="button"
                          class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-default transition-colors hover:bg-muted/20 disabled:cursor-not-allowed disabled:opacity-50"
                          :disabled="!canUpload"
                          @click="openAddPhotosFromPhone"
                        >
                          <UIcon name="i-lucide-smartphone" class="h-4 w-4 text-primary" />
                          <span>From phone</span>
                        </button>
                        <button
                          type="button"
                          class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-default transition-colors hover:bg-muted/20 disabled:cursor-not-allowed disabled:opacity-50"
                          :disabled="!canUpload"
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
                <div v-if="!canUpload" class="text-xs text-muted">Uploads are disabled in demo mode.</div>

                <div v-if="uploadItems.length > 0" class="space-y-3 rounded-md border border-default bg-default/90 p-3">
                  <div class="flex items-center justify-between gap-3">
                    <div class="text-sm font-medium text-default">{{ uploadSummaryText }}</div>
                    <div class="flex items-center gap-2">
                      <UButton
                        v-if="uploadCounters.failed > 0"
                        size="xs"
                        color="neutral"
                        variant="soft"
                        icon="i-lucide-rotate-cw"
                        @click="retryFailedUploads"
                      >
                        Retry
                      </UButton>
                      <UButton
                        v-if="uploadCounters.done > 0"
                        size="xs"
                        color="neutral"
                        variant="ghost"
                        icon="i-lucide-check-check"
                        @click="dismissCompletedUploads"
                      >
                        Clear
                      </UButton>
                    </div>
                  </div>

                  <UProgress :value="uploadOverallProgress" />

                  <div class="space-y-2 max-h-52 overflow-auto pr-1">
                    <div v-for="u in uploadItems" :key="u.localId" class="rounded-md border border-default bg-muted/10 p-2.5">
                      <div class="flex items-center justify-between gap-3">
                        <div class="min-w-0">
                          <div class="truncate text-sm text-default">{{ u.originalName }}</div>
                          <div class="text-xs text-muted">{{ uploadStatusLabel(u) }}</div>
                        </div>
                        <UBadge :color="uploadStatusColor(u)" variant="soft">{{ u.status }}</UBadge>
                      </div>

                      <div v-if="u.status !== 'queued' && u.status !== 'preparing'" class="mt-2">
                        <UProgress :value="Math.round((u.progressOriginal + u.progressThumb) / 2)" />
                      </div>

                      <div v-if="u.error" class="mt-2 text-xs text-red-500">{{ u.error }}</div>
                      <div v-if="u.status === 'failed'" class="mt-2">
                        <UButton size="xs" color="neutral" variant="soft" icon="i-lucide-refresh-cw" @click="retryUpload(u)">
                          Retry
                        </UButton>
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
                <div v-else-if="mediaError && mediaItems.length === 0" class="text-xs text-red-500">{{ mediaError }}</div>

                <div
                  v-if="mediaItems.length > 0"
                  ref="captureGridViewportRef"
                  class="min-h-0 flex-1"
                  :class="captureGridWrapClass"
                >
                  <div class="flex items-start gap-3" :class="captureGridContentClass">
                    <div
                      v-for="(columnItems, columnIndex) in captureMasonryColumns"
                      :key="`capture-column-${columnIndex}`"
                      class="flex min-w-0 flex-1 flex-col gap-3"
                    >
                      <div v-for="{ item: m, index } in columnItems" :key="m.id" class="group relative">
                      <button
                        type="button"
                        class="relative w-full overflow-hidden rounded-md border border-default bg-default"
                        :style="captureTileAspectStyle(m)"
                        @click="openSlideshow(index)"
                      >
                        <img
                          :src="memoryGalleryTileSrc(m)"
                          alt=""
                          class="h-full w-full object-cover"
                          loading="lazy"
                          decoding="async"
                          :fetchpriority="memoryGalleryTilePriority(index)"
                        >
                      </button>

                      <button
                        type="button"
                        class="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black focus:outline-none focus:ring-2 focus:ring-primary"
                        :aria-label="`Remove photo ${index + 1}`"
                        @click.stop="removeMedia(m.id)"
                      >
                        <UIcon name="i-lucide-x" class="h-4 w-4" />
                      </button>
                    </div>
                    </div>
                  </div>
                </div>
                <div v-else-if="!mediaLoading && !mediaError" class="flex min-h-0 flex-1 items-center justify-center rounded-lg border border-dashed border-default/70 bg-default/70 text-sm text-muted">
                  No photos yet.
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
    title="Upload from phone"
    description="Scan the QR code or open the link on your phone. Keep the desktop modal open for live updates."
    :ui="{ content: 'sm:max-w-lg border-0 ring-0 shadow-none' }"
  >
    <template #body>
      <div class="space-y-4">
        <div v-if="phoneSessionCreating" class="flex items-center gap-2 text-sm text-muted">
          <UIcon name="i-lucide-loader-2" class="w-4 h-4 animate-spin" />
          Creating secure upload link…
        </div>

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
                <UButton size="xs" color="neutral" variant="soft" icon="i-lucide-copy" @click="copyPhoneLink">
                  Copy
                </UButton>
                <UButton size="xs" color="neutral" variant="soft" icon="i-lucide-external-link" :to="phoneSession.absoluteUrl" target="_blank">
                  Open
                </UButton>
                <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-refresh-cw" @click="regeneratePhoneUploadLink">
                  Regenerate
                </UButton>
              </div>
            </div>
          </div>
        </template>

        <div class="flex justify-end">
          <UButton color="neutral" variant="outline" class="app-soft-secondary-action" @click="phoneDialogOpen = false">
            Close
          </UButton>
        </div>
      </div>
    </template>
  </UModal>

  <AppPhotoSlideshowModal
    v-model:open="slideshowOpen"
    v-model:index="slideshowIndex"
    :items="slideshowItems"
    title="Photo slideshow"
    description="Review attached photos for the selected day."
  />
</template>
