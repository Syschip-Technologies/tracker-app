<script setup lang="ts">
import type { DayEntry, DayColor } from '../../../lib/domain/appData';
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
const color = ref<DayColor>('neutral');
const suppressCloseSave = ref(false);
const toast = useToast();
const supabaseUser = useSupabaseUser();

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
const addPhotosPopoverOpen = ref(false);
const slideshowPreloadedUrls = new Set<string>();
const slideshowPreloadImages = new Map<string, HTMLImageElement>();

const desktopPicker = ref<HTMLInputElement | null>(null);
const modalScrollEl = ref<HTMLElement | null>(null);
const photoGridColumns = ref<2 | 3>(2);
let photoGridObserver: ResizeObserver | null = null;
let photoGridRaf = 0;
let photoGridLockedThreeColumns = false;

const expectedMediaCount = computed(() => Math.max(mediaItems.value.length, props.entry?.mediaCount ?? 0));
const hasPhotos = computed(() => expectedMediaCount.value > 0);
const photoSkeletonCount = computed(() => Math.max(4, Math.min(6, expectedMediaCount.value || 4)));
const slideshowActiveItem = computed(() => mediaItems.value[slideshowIndex.value] ?? null);
const slideshowActiveUrl = computed(() => {
  const item = slideshowActiveItem.value;
  if (!item) return '';
  return withCacheVersion(item.originalUrl, item.createdAt);
});

const modalContentClass = computed(() => {
  if (hasPhotos.value) return '!p-0 overflow-hidden sm:max-w-[64rem] border-0 ring-0 shadow-none';
  return '!p-0 overflow-hidden border-0 ring-0 shadow-none';
});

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

const hasChanges = () => {
  const entry = props.entry;
  const baseText = entry?.text ?? '';
  const baseJournal = entry?.journalEntry ?? '';
  const baseColor = entry?.color ?? 'neutral';

  return summary.value !== baseText || journalEntry.value !== baseJournal || color.value !== baseColor;
};

const emitSaveIfChanged = () => {
  if (!hasChanges()) return;
  emit('save', {
    text: summary.value,
    journalEntry: journalEntry.value,
    color: color.value
  });
};

const selectColor = (value: DayColor) => {
  color.value = color.value === value ? 'neutral' : value;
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

const moodOptions: Array<{ value: DayColor; label: string }> = [
  { value: 'red', label: 'Challenging' },
  { value: 'yellow', label: 'Okay' },
  { value: 'green', label: 'Great' }
];

const selectedClass = (v: DayColor) => {
  if (v === 'neutral') {
    return [
      'bg-[var(--journal-neutral-bg)] text-[var(--journal-neutral-fg)]',
      'hover:!bg-[var(--journal-neutral-bg)] focus:!bg-[var(--journal-neutral-bg)] active:!bg-[var(--journal-neutral-bg)]',
      'hover:brightness-95'
    ].join(' ');
  }
  if (v === 'red') {
    return [
      'bg-[var(--journal-red-badge)] text-[var(--journal-red-fg)]',
      'hover:!bg-[var(--journal-red-badge)] focus:!bg-[var(--journal-red-badge)] active:!bg-[var(--journal-red-badge)]',
      'hover:brightness-95'
    ].join(' ');
  }
  if (v === 'yellow') {
    return [
      'bg-[var(--journal-amber-badge)] text-[var(--journal-amber-fg)]',
      'hover:!bg-[var(--journal-amber-badge)] focus:!bg-[var(--journal-amber-badge)] active:!bg-[var(--journal-amber-badge)]',
      'hover:brightness-95'
    ].join(' ');
  }
  if (v === 'green') {
    return [
      'bg-[var(--journal-green-badge)] text-[var(--journal-green-fg)]',
      'hover:!bg-[var(--journal-green-badge)] focus:!bg-[var(--journal-green-badge)] active:!bg-[var(--journal-green-badge)]',
      'hover:brightness-95'
    ].join(' ');
  }
  return '';
};

const outlineClass = (v: DayColor) => {
  if (v === 'neutral') return 'text-[var(--journal-neutral-fg)] ring-1 ring-inset ring-[var(--journal-neutral-bg)] bg-transparent';
  if (v === 'red') return 'text-[var(--journal-red-fg)] ring-1 ring-inset ring-[var(--journal-red-badge)] bg-transparent';
  if (v === 'yellow') return 'text-[var(--journal-amber-fg)] ring-1 ring-inset ring-[var(--journal-amber-badge)] bg-transparent';
  if (v === 'green') return 'text-[var(--journal-green-fg)] ring-1 ring-inset ring-[var(--journal-green-badge)] bg-transparent';
  return '';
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
  addPhotosPopoverOpen.value = false;
  queueMicrotask(() => openDesktopPicker());
}

function openAddPhotosFromPhone() {
  addPhotosPopoverOpen.value = false;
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
  emitSaveIfChanged();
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
  [() => props.entry, () => props.dateKey, () => props.isOpen],
  ([entry, _dateKey, openNow]) => {
    if (!openNow) return;

    const entryText = entry?.text ?? '';
    if (entryText !== summary.value) summary.value = entryText;

    const entryJournal = entry?.journalEntry ?? '';
    if (entryJournal !== journalEntry.value) journalEntry.value = entryJournal;

    const entryColor = entry?.color ?? 'neutral';
    if (entryColor !== color.value) color.value = entryColor;
  },
  { immediate: true }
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
    addPhotosPopoverOpen.value = false;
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
    description="Edit the day's summary, mood, and photos."
    :close="false"
    :ui="{ header: 'sr-only', content: modalContentClass, body: '!p-0' }"
  >
    <template #body>
      <div ref="modalScrollEl" class="w-full max-h-[85vh] overflow-y-auto bg-default px-3 py-2" style="scrollbar-gutter: stable both-edges">
        <div
          class="p-0 pb-3"
          :class="hasPhotos ? 'md:grid md:grid-cols-2 md:gap-3' : ''"
        >
          <div class="min-w-0">
            <div class="pt-3 pb-3 border-b border-default">
              <div class="flex min-w-0 items-center gap-4">
                <div class="app-soft-primary-surface flex shrink-0 items-center justify-center w-16 h-16 rounded-full border text-2xl font-bold">
                  {{ dateInfo.dayNum }}
                </div>
                <div>
                  <h3 class="text-xl font-semibold text-default">{{ dateInfo.weekday }}</h3>
                  <p class="text-sm text-muted">{{ dateInfo.monthName }} {{ dateInfo.dayNum }}, {{ dateInfo.year }}</p>
                </div>
              </div>
            </div>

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

            <div class="pt-3 pb-3 border-b border-default">
              <label class="block text-sm font-medium text-default mb-2">Day Mood</label>
              <div class="flex gap-2">
                <UButton
                  v-for="option in moodOptions"
                  :key="option.value"
                  :variant="color === option.value ? 'solid' : 'ghost'"
                  color="neutral"
                  size="sm"
                  class="rounded-full transition-colors"
                  :class="color === option.value ? selectedClass(option.value) : outlineClass(option.value)"
                  @click="selectColor(option.value)"
                >
                  {{ option.label }}
                </UButton>
              </div>
            </div>

            <div v-if="!canUpload" class="mt-3 text-xs text-muted">Uploads are disabled in demo mode.</div>

            <div v-if="uploadItems.length > 0" class="mt-3 rounded-xl border border-default p-3 space-y-3">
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
                <div v-for="u in uploadItems" :key="u.localId" class="rounded-lg border border-default p-2.5 bg-muted/10">
                  <div class="flex items-center justify-between gap-3">
                    <div class="min-w-0">
                      <div class="text-sm text-default truncate">{{ u.originalName }}</div>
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

            <div class="mt-3 space-y-4">
              <div>
                <label class="block text-sm font-medium text-default mb-2">Day Summary</label>
                <UTextarea
                  v-model="summary"
                  placeholder="How was your day in a few words..."
                  :rows="3"
                  autoresize
                  autofocus
                  class="w-full"
                />
              </div>

              <div>
                <label class="block text-sm font-medium text-default mb-2">Journal Entry</label>
                <UTextarea
                  v-model="journalEntry"
                  placeholder="Write your full journal entry here... You can use **markdown** for formatting."
                  :rows="10"
                  autoresize
                  class="w-full"
                />
              </div>
            </div>
          </div>

          <aside v-if="hasPhotos" class="pt-0">
            <div class="rounded-xl border border-default bg-muted/10 p-3 space-y-3 md:sticky md:top-0">
              <div class="flex items-center justify-between">
                <div class="text-sm font-medium text-default">Photos</div>
                <div class="text-xs text-muted">{{ expectedMediaCount }}</div>
              </div>

              <div v-if="mediaLoading && mediaItems.length === 0" class="space-y-2">
                <div class="text-xs text-muted">Loading photos…</div>
                <div class="grid gap-2" :class="photoGridColumns === 3 ? 'grid-cols-3' : 'grid-cols-2'">
                  <div
                    v-for="index in photoSkeletonCount"
                    :key="`photo-skeleton-${index}`"
                    class="app-skeleton app-skeleton-card aspect-square rounded-lg"
                  />
                </div>
              </div>
              <div v-else-if="mediaError && mediaItems.length === 0" class="text-xs text-red-500">{{ mediaError }}</div>

              <div
                v-if="mediaItems.length > 0"
                class="grid gap-2"
                :class="photoGridColumns === 3 ? 'grid-cols-3' : 'grid-cols-2'"
              >
                <div v-for="(m, index) in mediaItems" :key="m.id" class="relative group">
                  <button
                    type="button"
                    class="w-full aspect-square overflow-hidden rounded-lg border border-default bg-muted/20"
                    @click="openSlideshow(index)"
                  >
                    <img
                      :src="withCacheVersion(m.thumbUrl, m.createdAt)"
                      alt=""
                      class="w-full h-full object-cover"
                      loading="lazy"
                      decoding="async"
                      :fetchpriority="index < 4 ? 'high' : 'auto'"
                    >
                  </button>

                  <button
                    type="button"
                    class="absolute top-1.5 right-1.5 flex items-center justify-center w-6 h-6 rounded-full bg-black/70 text-white hover:bg-black focus:outline-none focus:ring-2 focus:ring-primary"
                    :aria-label="`Remove photo ${index + 1}`"
                    @click.stop="removeMedia(m.id)"
                  >
                    <UIcon name="i-lucide-x" class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>

        <div class="flex items-center justify-end gap-2 px-0 py-3 border-t border-default bg-default">
          <UPopover
            v-model:open="addPhotosPopoverOpen"
            :content="{ side: 'top', align: 'end', sideOffset: 8 }"
            :ui="{ content: 'p-2 w-44' }"
          >
            <UButton
              color="neutral"
              variant="outline"
              class="app-soft-primary-action"
              icon="i-lucide-image-plus"
              :disabled="!canUpload"
            >
              Add Photos
            </UButton>
            <template #content>
              <div class="flex flex-col gap-1">
                <UButton
                  size="sm"
                  color="neutral"
                  variant="ghost"
                  icon="i-lucide-computer"
                  class="justify-start"
                  :disabled="!canUpload"
                  @click="openAddPhotosFromComputer"
                >
                  From Computer
                </UButton>
                <UButton
                  size="sm"
                  color="neutral"
                  variant="ghost"
                  icon="i-lucide-smartphone"
                  class="justify-start"
                  :disabled="!canUpload"
                  @click="openAddPhotosFromPhone"
                >
                  From Phone
                </UButton>
              </div>
            </template>
          </UPopover>

          <UButton color="neutral" variant="outline" class="app-soft-secondary-action" @click="handleClose">
            Done
          </UButton>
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
