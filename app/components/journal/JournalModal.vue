<script setup lang="ts">
import type { DayEntry } from '../../../lib/domain/appData';
import type { JournalStatusSelections, JournalStatusSeries, JournalTag } from '~~/lib/domain/journal';
import UEditor from '~~/app/components/ui/UEditorCompat.vue';
import UEditorToolbar from '~~/app/components/ui/UEditorToolbarCompat.vue';
import {
  findJournalStatusOption,
  getEnabledJournalStatusSeries,
  mergeJournalDayMetadata,
  normalizeJournalDayMetadata
} from '~~/lib/domain/journal';
import { journalDotStyle, journalOutlineStyle, journalSelectedStyle } from '~~/app/utils/journalUi';
import { extForType, IMAGE_UPLOAD_ACCEPT, makeJpegThumbnail, normalizeOriginalImage, qrDataUrl } from '~~/app/utils/mediaClient';

const MEDIA_CACHE_TTL_MS = 2 * 60 * 1000;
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
  'media-count-change': [count: number];
}>();

const summary = ref('');
const journalEntry = ref('');
const statusSelections = ref<JournalStatusSelections>({});
const tagIds = ref<string[]>([]);
const activePanel = ref<'journal' | 'capture'>('journal');
const suppressCloseSave = ref(false);
const toast = useToast();
const supabaseUser = useSupabaseUser();
const { journalStatusSeries, journalTags } = useUserPreferences();

type DayMediaItem = {
  id: string;
  source: 'desktop' | 'phone';
  createdAt: string;
  originalUrl: string;
  thumbUrl: string;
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

const desktopPicker = ref<HTMLInputElement | null>(null);
const modalScrollEl = ref<HTMLElement | null>(null);
const photoGridColumns = ref<2 | 3>(2);
let photoGridObserver: ResizeObserver | null = null;
let photoGridRaf = 0;
let photoGridLockedThreeColumns = false;
let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
let syncingFromEntry = false;
const draftTouched = ref(false);
const lastEmittedSignature = ref('');

const expectedMediaCount = computed(() => Math.max(mediaItems.value.length, props.entry?.mediaCount ?? 0));
const hasPhotos = computed(() => expectedMediaCount.value > 0);
const hasJournalContent = computed(() => journalEntry.value.trim().length > 0);
const enabledStatusSeries = computed(() => getEnabledJournalStatusSeries(journalStatusSeries.value));
const visibleTagLibrary = computed<JournalTag[]>(() => (
  journalTags.value.filter((tag) => tag.enabled || tagIds.value.includes(tag.id))
));
const hasSelectedTags = computed(() => tagIds.value.length > 0);
const photoSkeletonCount = computed(() => Math.max(4, Math.min(6, expectedMediaCount.value || 4)));
const slideshowActiveItem = computed(() => mediaItems.value[slideshowIndex.value] ?? null);
const slideshowActiveUrl = computed(() => {
  const item = slideshowActiveItem.value;
  if (!item) return '';
  return withCacheVersion(item.originalUrl, item.createdAt);
});

const modalContentClass = computed(() => '!p-0 overflow-hidden sm:max-w-[72rem]');
const editorToolbarItems = [
  [
    { kind: 'mark', mark: 'bold', icon: 'i-lucide-bold' },
    { kind: 'mark', mark: 'italic', icon: 'i-lucide-italic' },
    { kind: 'mark', mark: 'strike', icon: 'i-lucide-strikethrough' }
  ],
  [
    { kind: 'bulletList', icon: 'i-lucide-list' },
    { kind: 'orderedList', icon: 'i-lucide-list-ordered' },
    { kind: 'blockquote', icon: 'i-lucide-quote' },
    { kind: 'codeBlock', icon: 'i-lucide-square-code' }
  ],
  [
    { kind: 'undo', icon: 'i-lucide-undo-2' },
    { kind: 'redo', icon: 'i-lucide-redo-2' }
  ]
];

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

const syncDraftFromEntry = (entry?: DayEntry) => {
  syncingFromEntry = true;
  const metadata = normalizeJournalDayMetadata(entry ?? {});
  summary.value = entry?.text ?? '';
  journalEntry.value = entry?.journalEntry ?? '';
  statusSelections.value = { ...metadata.statusSelections };
  tagIds.value = [...metadata.tagIds];
  activePanel.value = 'journal';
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

  const next = { ...statusSelections.value };
  if (optionId && optionId !== STATUS_UNSET_VALUE) {
    next[seriesId] = optionId;
  } else {
    delete next[seriesId];
  }
  statusSelections.value = next;
};

const toggleTag = (tagIdValue: string) => {
  const next = new Set(tagIds.value);
  if (next.has(tagIdValue)) {
    next.delete(tagIdValue);
  } else {
    next.add(tagIdValue);
  }
  tagIds.value = Array.from(next);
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

const selectedOptionForSeries = (series: JournalStatusSeries) => (
  findJournalStatusOption(enabledStatusSeries.value, series.id, statusSelections.value[series.id])
);

const selectedOptionStyleForSeries = (series: JournalStatusSeries) => {
  const option = selectedOptionForSeries(series);
  return option ? journalDotStyle(option.swatch) : {};
};

const STATUS_UNSET_VALUE = '__journal-status-unset__';

const statusOptionsForSeries = (series: JournalStatusSeries) => ([
  { label: 'Unset', value: STATUS_UNSET_VALUE },
  ...series.options.map((option) => ({
    label: option.label,
    value: option.id
  }))
]);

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

function mediaCacheFresh(entry: CachedDayMedia | null) {
  if (!entry) return false;
  return Date.now() - entry.fetchedAt <= MEDIA_CACHE_TTL_MS;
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

async function recomputePhotoGridColumns() {
  if (!import.meta.client || !open.value || !hasPhotos.value) {
    photoGridColumns.value = 2;
    photoGridLockedThreeColumns = false;
    return;
  }

  await nextTick();
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

  const scrollEl = modalScrollEl.value;
  if (!scrollEl) return;

  const needsThreeColumns = scrollEl.scrollHeight > scrollEl.clientHeight + 4;
  if (needsThreeColumns) {
    photoGridLockedThreeColumns = true;
    if (photoGridColumns.value !== 3) photoGridColumns.value = 3;
    return;
  }

  if (!photoGridLockedThreeColumns && photoGridColumns.value !== 2) {
    photoGridColumns.value = 2;
  }
}

function schedulePhotoGridRecompute() {
  if (!import.meta.client) return;
  if (photoGridRaf) cancelAnimationFrame(photoGridRaf);
  photoGridRaf = requestAnimationFrame(() => {
    photoGridRaf = 0;
    void recomputePhotoGridColumns();
  });
}

function resetPhotoGridObserver() {
  if (!import.meta.client) return;
  if (photoGridObserver) {
    photoGridObserver.disconnect();
    photoGridObserver = null;
  }
  if (!open.value || !hasPhotos.value) return;
  const scrollEl = modalScrollEl.value;
  if (!scrollEl) return;

  photoGridObserver = new ResizeObserver(() => {
    schedulePhotoGridRecompute();
  });
  photoGridObserver.observe(scrollEl);
}

function primeMediaStateForOpen() {
  if (!props.isOpen) return;

  mediaError.value = null;
  const cached = mediaCacheEntry(props.dateKey);
  if (cached) {
    mediaItems.value = cached.items;
    mediaLoading.value = false;
    return;
  }

  mediaItems.value = [];
  mediaLoading.value = (props.entry?.mediaCount ?? 0) > 0;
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
  const cached = mediaCacheEntry(props.dateKey);

  if (cached) {
    mediaItems.value = cached.items;
    if (!force && mediaCacheFresh(cached)) return;
  }

  if (!silent) {
    mediaLoading.value = true;
    mediaError.value = null;
  }

  try {
    const res = await $fetch<{ items: DayMediaItem[] }>(`/api/day/${props.dateKey}/media`);
    const items = res.items ?? [];
    mediaItems.value = items;
    upsertMediaCache(props.dateKey, items);
    emit('media-count-change', items.length);
    void recomputePhotoGridColumns();
  } catch (err: any) {
    if (!silent) {
      mediaError.value = err?.statusMessage ?? err?.message ?? 'Failed to load photos';
    }
  } finally {
    if (!silent) mediaLoading.value = false;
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

    const originalExt = extForType(originalNormalized.type || 'image/jpeg');
    item.preparedOriginal = new File([originalNormalized], `original.${originalExt}`, {
      type: originalNormalized.type || 'image/jpeg',
      lastModified: originalNormalized.lastModified
    });
    item.preparedThumb = new File([thumbFile], 'thumb.jpg', {
      type: 'image/jpeg',
      lastModified: Date.now()
    });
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
        thumbPathname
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

function closeSlideshow() {
  slideshowOpen.value = false;
}

function slideshowPrev() {
  const total = mediaItems.value.length;
  if (!total) return;
  slideshowIndex.value = (slideshowIndex.value - 1 + total) % total;
  primeSlideshowAround(slideshowIndex.value);
}

function slideshowNext() {
  const total = mediaItems.value.length;
  if (!total) return;
  slideshowIndex.value = (slideshowIndex.value + 1) % total;
  primeSlideshowAround(slideshowIndex.value);
}

const handleClose = () => {
  flushAutosave();
  emit('update:isOpen', false);
  emit('close');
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
      syncDraftFromEntry(props.entry);
    }
  },
  { immediate: true }
);

watch(
  () => props.entry,
  (entry, previous) => {
    if (!props.isOpen || syncingFromEntry || draftTouched.value) return;
    if (!previous && entry) {
      syncDraftFromEntry(entry);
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
  [() => props.isOpen, () => props.dateKey, () => props.entry?.mediaCount],
  ([openNow]) => {
    if (!openNow) return;
    primeMediaStateForOpen();
  },
  { immediate: true, flush: 'sync' }
);

watch(
  [() => props.isOpen, () => props.dateKey],
  async ([openNow]) => {
    if (!openNow) return;
    await refreshMedia();
    schedulePhotoGridRecompute();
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
    emit('media-count-change', len);
    schedulePhotoGridRecompute();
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
    clearSlideshowPreloadCache();
    if (slideshowOpen.value) primeSlideshowAround(slideshowIndex.value);
  }
);

watch(
  () => activePanel.value,
  async (panel) => {
    if (panel !== 'capture') return;
    await nextTick();
    resetPhotoGridObserver();
    schedulePhotoGridRecompute();
  }
);

watch(
  () => props.isOpen,
  (isOpen, wasOpen) => {
    if (isOpen) {
      suppressCloseSave.value = false;
      photoGridLockedThreeColumns = false;
      nextTick(() => {
        resetPhotoGridObserver();
        schedulePhotoGridRecompute();
      });
      return;
    }

    if (wasOpen && !suppressCloseSave.value) emitSaveIfChanged();

    suppressCloseSave.value = false;
    phoneDialogOpen.value = false;
    slideshowOpen.value = false;
    stopPhonePolling();
    clearAllUploadItemTimers();
    clearSlideshowPreloadCache();
    if (photoGridObserver) {
      photoGridObserver.disconnect();
      photoGridObserver = null;
    }
    if (photoGridRaf) {
      cancelAnimationFrame(photoGridRaf);
      photoGridRaf = 0;
    }
    photoGridLockedThreeColumns = false;
  }
);

function handleWindowResize() {
  schedulePhotoGridRecompute();
}

onMounted(() => {
  if (!import.meta.client) return;
  window.addEventListener('resize', handleWindowResize);
});

onBeforeUnmount(() => {
  if (!import.meta.client) return;
  window.removeEventListener('resize', handleWindowResize);
  clearAutosaveTimer();
  stopPhonePolling();
  clearAllUploadItemTimers();
  clearSlideshowPreloadCache();
  if (photoGridObserver) {
    photoGridObserver.disconnect();
    photoGridObserver = null;
  }
  if (photoGridRaf) {
    cancelAnimationFrame(photoGridRaf);
    photoGridRaf = 0;
  }
});
</script>

<template>
  <UModal
    v-model:open="open"
    title="Journal entry"
    description="Capture the day's summary, statuses, tags, notes, and media."
    :close="false"
    :ui="{ header: 'sr-only', content: modalContentClass, body: '!p-0' }"
  >
    <template #body>
      <div
        ref="modalScrollEl"
        class="w-full max-h-[85vh] overflow-y-auto bg-default"
        style="scrollbar-gutter: stable both-edges"
      >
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

        <div class="border-b border-default px-5 py-4 sm:px-6">
          <div class="flex items-start justify-between gap-4">
            <div class="flex min-w-0 items-center gap-3">
              <div class="app-soft-primary-surface flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border text-lg font-semibold">
                {{ dateInfo.dayNum }}
              </div>
              <div class="min-w-0">
                <p class="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">{{ dateInfo.weekday }}</p>
                <h3 class="truncate text-lg font-semibold text-default">
                  {{ dateInfo.monthName }} {{ dateInfo.dayNum }}, {{ dateInfo.year }}
                </h3>
                <p class="text-sm text-muted">Summary, statuses, tags, notes, and capture.</p>
              </div>
            </div>

            <UButton color="neutral" variant="ghost" icon="i-lucide-x" aria-label="Close journal composer" @click="handleClose" />
          </div>
        </div>

        <div class="space-y-5 px-5 py-5 sm:px-6">
          <div class="grid gap-4 lg:grid-cols-2">
            <section class="rounded-[1.5rem] border border-default bg-muted/15 p-4">
              <div class="mb-3 flex items-center justify-between gap-3">
                <div>
                  <h4 class="text-sm font-semibold text-default">Day Summary</h4>
                  <p class="text-xs text-muted">Keep the headline version of the day here.</p>
                </div>
              </div>

              <UTextarea
                v-model="summary"
                placeholder="How was your day in a few words?"
                :rows="6"
                autoresize
                autofocus
                class="w-full"
                :ui="{ base: 'min-h-[9rem] rounded-2xl border-default bg-default/80 px-4 py-3 text-sm leading-6 shadow-none focus:ring-0' }"
              />
            </section>

            <section class="rounded-[1.5rem] border border-default bg-muted/15 p-4">
              <div class="mb-3">
                <h4 class="text-sm font-semibold text-default">Statuses & Tags</h4>
                <p class="text-xs text-muted">One selection per enabled status series. Tags stay quick and reusable.</p>
              </div>

              <div class="space-y-3">
                <div
                  v-for="series in enabledStatusSeries"
                  :key="series.id"
                  class="rounded-2xl border border-default bg-default/80 px-3 py-3"
                >
                  <div class="mb-2 flex items-center justify-between gap-3">
                    <span class="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{{ series.label }}</span>
                    <span
                      v-if="selectedOptionForSeries(series)"
                      class="inline-flex items-center gap-2 rounded-full border border-default/70 bg-muted/30 px-2.5 py-1 text-[11px] text-muted"
                    >
                      <span class="h-2.5 w-2.5 rounded-full" :style="selectedOptionStyleForSeries(series)" />
                      {{ selectedOptionForSeries(series)?.label }}
                    </span>
                    <span v-else class="text-[11px] text-muted">Unset</span>
                  </div>

                  <USelect
                    :model-value="statusSelections[series.id] ?? STATUS_UNSET_VALUE"
                    :items="statusOptionsForSeries(series)"
                    value-key="value"
                    label-key="label"
                    size="lg"
                    class="w-full"
                    :content="{ side: 'bottom', align: 'end', sideOffset: 6 }"
                    @update:model-value="selectStatus(series.id, $event)"
                  />
                </div>

                <div
                  v-if="enabledStatusSeries.length === 0"
                  class="rounded-2xl border border-dashed border-default px-3 py-3 text-sm text-muted"
                >
                  No active status series. Enable them from Settings.
                </div>

                <div class="rounded-2xl border border-default bg-default/80 px-3 py-3">
                  <div class="mb-2 flex items-center justify-between gap-3">
                    <span class="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Tags</span>
                    <span class="text-[11px] text-muted">{{ hasSelectedTags ? `${tagIds.length} selected` : 'Optional' }}</span>
                  </div>

                  <div v-if="visibleTagLibrary.length > 0" class="flex flex-wrap gap-2">
                    <button
                      v-for="tag in visibleTagLibrary"
                      :key="tag.id"
                      type="button"
                      class="inline-flex min-h-8 items-center justify-center rounded-full border px-3 text-xs font-semibold leading-none transition-transform hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                      :style="tagIds.includes(tag.id) ? journalSelectedStyle(tag.swatch) : journalOutlineStyle(tag.swatch)"
                      @click="toggleTag(tag.id)"
                    >
                      {{ tag.label }}
                    </button>
                  </div>

                  <div v-else class="text-sm text-muted">
                    No enabled tags. Add or enable them from Settings.
                  </div>
                </div>
              </div>
            </section>
          </div>

          <div class="grid gap-3 md:grid-cols-2">
            <button
              type="button"
              class="flex items-center justify-between gap-3 rounded-[1.35rem] border px-4 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              :class="activePanel === 'journal'
                ? 'border-primary/40 bg-primary/10 text-default'
                : 'border-default bg-muted/10 text-default hover:bg-muted/20'"
              @click="activePanel = 'journal'"
            >
              <div>
                <div class="text-sm font-semibold">Journal</div>
                <div class="text-xs text-muted">Markdown notes and richer context.</div>
              </div>
              <span
                class="inline-flex h-8 w-8 items-center justify-center rounded-full border"
                :class="hasJournalContent ? 'border-primary/35 bg-primary/12 text-primary' : 'border-default bg-default/70 text-muted'"
              >
                <span v-if="hasJournalContent" class="h-2.5 w-2.5 rounded-full bg-current" />
                <UIcon v-else name="i-lucide-pen-line" class="h-4 w-4" />
              </span>
            </button>

            <button
              type="button"
              class="flex items-center justify-between gap-3 rounded-[1.35rem] border px-4 py-3 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              :class="activePanel === 'capture'
                ? 'border-primary/40 bg-primary/10 text-default'
                : 'border-default bg-muted/10 text-default hover:bg-muted/20'"
              @click="activePanel = 'capture'"
            >
              <div>
                <div class="text-sm font-semibold">Capture</div>
                <div class="text-xs text-muted">Photos, uploads, and phone handoff.</div>
              </div>
              <span
                class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold"
                :class="expectedMediaCount > 0 ? 'border-primary/35 bg-primary/12 text-primary' : 'border-default bg-default/70 text-muted'"
              >
                {{ expectedMediaCount > 0 ? expectedMediaCount : 0 }}
              </span>
            </button>
          </div>

          <section class="rounded-[1.6rem] border border-default bg-muted/15 p-3 sm:p-4">
            <div v-if="activePanel === 'journal'" class="space-y-3">
              <div class="flex items-center justify-between gap-3 px-1">
                <div>
                  <h4 class="text-sm font-semibold text-default">Long-form Journal</h4>
                  <p class="text-xs text-muted">Stored as markdown and autosaved after short pauses.</p>
                </div>
              </div>

              <ClientOnly>
                <div class="overflow-hidden rounded-[1.4rem] border border-default bg-default">
                  <UEditor v-slot="{ editor }" v-model="journalEntry" content-type="markdown" placeholder="Expand the day with more detail..." class="w-full min-h-[20rem]">
                    <UEditorToolbar
                      :editor="editor"
                      :items="editorToolbarItems"
                      :ui="{
                        root: 'border-b border-default bg-muted/20 px-2 py-2',
                        base: 'gap-1',
                        group: 'gap-1',
                        separator: 'bg-default/70'
                      }"
                    />
                  </UEditor>
                </div>
                <template #fallback>
                  <div class="app-skeleton app-skeleton-card min-h-[20rem] rounded-[1.4rem]" />
                </template>
              </ClientOnly>
            </div>

            <div v-else class="space-y-4">
              <div class="flex items-start justify-between gap-3 px-1">
                <div>
                  <h4 class="text-sm font-semibold text-default">Capture</h4>
                  <p class="text-xs text-muted">Photos stay in order, and the add tile remains last.</p>
                </div>
                <div v-if="!canUpload" class="text-xs text-muted">Uploads are disabled in demo mode.</div>
              </div>

              <div v-if="uploadItems.length > 0" class="rounded-[1.35rem] border border-default bg-default/85 p-3 space-y-3">
                <div class="flex items-center justify-between gap-3">
                  <div>
                    <div class="text-sm font-medium text-default">Upload queue</div>
                    <div class="text-xs text-muted">{{ uploadSummaryText }}</div>
                  </div>
                  <div class="flex items-center gap-2">
                    <UButton
                      v-if="uploadCounters.failed > 0"
                      size="xs"
                      color="neutral"
                      variant="soft"
                      icon="i-lucide-rotate-cw"
                      @click="retryFailedUploads"
                    >
                      Retry failed
                    </UButton>
                    <UButton
                      v-if="uploadCounters.done > 0"
                      size="xs"
                      color="neutral"
                      variant="ghost"
                      icon="i-lucide-check-check"
                      @click="dismissCompletedUploads"
                    >
                      Clear done
                    </UButton>
                  </div>
                </div>

                <UProgress :value="uploadOverallProgress" />

                <div class="space-y-2 max-h-52 overflow-auto pr-1">
                  <div v-for="u in uploadItems" :key="u.localId" class="rounded-xl border border-default bg-muted/10 p-2.5">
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

              <div v-if="mediaLoading && mediaItems.length === 0" class="space-y-2">
                <div class="text-xs text-muted">Loading photos…</div>
                <div class="grid gap-3" :class="photoGridColumns === 3 ? 'grid-cols-3' : 'grid-cols-2'">
                  <div
                    v-for="index in photoSkeletonCount"
                    :key="`photo-skeleton-${index}`"
                    class="app-skeleton app-skeleton-card aspect-square rounded-[1.35rem]"
                  />
                </div>
              </div>
              <div v-else-if="mediaError && mediaItems.length === 0" class="text-xs text-red-500">{{ mediaError }}</div>

              <div class="grid gap-3" :class="photoGridColumns === 3 ? 'grid-cols-3' : 'grid-cols-2'">
                <div v-for="(m, index) in mediaItems" :key="m.id" class="group relative">
                  <button
                    type="button"
                    class="aspect-square w-full overflow-hidden rounded-[1.35rem] border border-default bg-default"
                    @click="openSlideshow(index)"
                  >
                    <img
                      :src="withCacheVersion(m.thumbUrl, m.createdAt)"
                      alt=""
                      class="h-full w-full object-cover"
                      loading="lazy"
                      decoding="async"
                      :fetchpriority="index < 4 ? 'high' : 'auto'"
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

                <div class="relative aspect-square overflow-hidden rounded-[1.35rem] border border-dashed border-default bg-default/80">
                  <div class="absolute inset-y-4 left-1/2 w-px -translate-x-1/2 bg-default/80" />
                  <div class="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
                    <div class="flex h-11 w-11 items-center justify-center rounded-full border border-default bg-default/90 text-default shadow-sm">
                      <UIcon name="i-lucide-plus" class="h-5 w-5" />
                    </div>
                  </div>

                  <div class="grid h-full grid-cols-2">
                    <button
                      type="button"
                      class="flex flex-col items-center justify-center gap-2 px-4 pr-9 text-center transition-colors hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-55"
                      :disabled="!canUpload"
                      @click="openAddPhotosFromPhone"
                    >
                      <UIcon name="i-lucide-smartphone" class="h-5 w-5 text-muted" />
                      <span class="text-xs font-semibold text-default">From Phone</span>
                    </button>

                    <button
                      type="button"
                      class="flex flex-col items-center justify-center gap-2 px-4 pl-9 text-center transition-colors hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-55"
                      :disabled="!canUpload"
                      @click="openAddPhotosFromComputer"
                    >
                      <UIcon name="i-lucide-computer" class="h-5 w-5 text-muted" />
                      <span class="text-xs font-semibold text-default">From Computer</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </template>
  </UModal>

  <UModal
    v-model:open="phoneDialogOpen"
    title="Upload from phone"
    description="Scan the QR code or open the link on your phone. Keep the desktop modal open for live updates."
    :ui="{ content: 'sm:max-w-lg' }"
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
          <UButton color="neutral" variant="soft" @click="phoneDialogOpen = false">
            Close
          </UButton>
        </div>
      </div>
    </template>
  </UModal>

  <UModal
    v-model:open="slideshowOpen"
    :close="false"
    :transition="false"
    :ui="{ overlay: 'z-[90] p-0', content: 'z-[95] !m-0 !w-[100vw] !min-w-[100vw] !max-w-[100vw] !h-[100dvh] !min-h-[100dvh] !max-h-[100dvh] rounded-none border-0 shadow-none bg-black/95 overflow-hidden', header: 'hidden', body: 'p-0 overflow-hidden' }"
  >
    <template #content>
      <div class="relative h-full w-full overflow-hidden bg-black text-white [--slideshow-safe-x:12px] [--slideshow-safe-y:12px] sm:[--slideshow-safe-x:18px] sm:[--slideshow-safe-y:18px]">
        <div class="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/45" />

        <div class="pointer-events-none absolute left-[var(--slideshow-safe-x)] right-[var(--slideshow-safe-x)] top-[var(--slideshow-safe-y)] z-20 flex items-start justify-between gap-3">
          <div class="pointer-events-auto flex h-10 items-center rounded-full border border-white/20 bg-black/35 px-3 text-xs font-medium text-white/90 backdrop-blur-sm">
            {{ slideshowIndex + 1 }} / {{ mediaItems.length }}
          </div>

          <button
            type="button"
            class="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/45 backdrop-blur-sm hover:bg-black/70 focus:outline-none focus:ring-2 focus:ring-white/70"
            aria-label="Close slideshow"
            @click="closeSlideshow"
          >
            <UIcon name="i-lucide-x" class="h-5 w-5" />
          </button>
        </div>

        <div
          v-if="mediaItems.length > 1"
          class="pointer-events-none absolute inset-y-0 left-[var(--slideshow-safe-x)] right-[var(--slideshow-safe-x)] z-20 flex items-center justify-between"
        >
          <button
            type="button"
            class="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/45 backdrop-blur-sm hover:bg-black/70 focus:outline-none focus:ring-2 focus:ring-white/70"
            aria-label="Previous photo"
            @click="slideshowPrev"
          >
            <UIcon name="i-lucide-chevron-left" class="h-5 w-5" />
          </button>

          <button
            type="button"
            class="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/45 backdrop-blur-sm hover:bg-black/70 focus:outline-none focus:ring-2 focus:ring-white/70"
            aria-label="Next photo"
            @click="slideshowNext"
          >
            <UIcon name="i-lucide-chevron-right" class="h-5 w-5" />
          </button>
        </div>

        <div class="flex h-full w-full items-center justify-center overflow-hidden">
          <img
            v-if="slideshowActiveItem"
            :src="slideshowActiveUrl"
            alt=""
            class="h-full w-full object-contain"
            loading="eager"
            decoding="async"
          >
        </div>
      </div>
    </template>
  </UModal>
</template>
