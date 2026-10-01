<script setup lang="ts">
import { extForType, MEDIA_UPLOAD_ACCEPT, normalizeMediaFile } from '~~/app/utils/mediaClient';
import { PLAN_LIMITS } from '~~/lib/domain/billing';
import { billingMutationProblem } from '~~/lib/domain/billingErrors';
import type { MediaUploadProgress as MediaUploadProgressState } from '~/types/mediaUpload';
import {
  MEDIA_IMAGE_MAX_BYTES,
  MEDIA_VIDEO_MAX_BYTES,
  mediaContentTypeForFilename,
  type MediaKind
} from '~~/lib/domain/media';

definePageMeta({
  layout: false
});

type JournalSessionInfo = {
  scope: 'journal';
  dayDate: string;
  maxDayDate: string;
  expiresAt: number;
  uploadPrefix: string;
  maxItems: number;
  remainingItems: number;
};

type StorySessionInfo = {
  scope: 'story-event-draft';
  draftId: string;
  targetKind: 'memory' | 'phase';
  targetTitle: string | null;
  targetId: string | null;
  expiresAt: number;
  uploadPrefix: string;
  maxItems: number;
  remainingItems: number;
};

type SessionInfo = JournalSessionInfo | StorySessionInfo;

type UploadStatus = 'queued' | 'preparing' | 'ready' | 'uploading' | 'done' | 'failed';
type NoticeTone = 'neutral' | 'success' | 'warning' | 'error';
type UploadFailureKind = 'storage_free' | 'storage_full' | 'link_expired' | 'file_too_large'
  | 'unsupported' | 'network' | 'rate_limited' | 'upload_state' | 'server' | 'unknown';

type UploadItem = {
  id: string;
  mediaId: string;
  batchId: string;
  file: File;
  name: string;
  mediaKind: MediaKind | null;
  targetDayDate: string;
  status: UploadStatus;
  progress: number;
  error: string | null;
  failureKind: UploadFailureKind | null;
  attempts: number;
  preparedOriginal: File | null;
  preparedDisplay: File | null;
  preparedThumb: File | null;
  originalPathname: string | null;
  displayPathname: string | null;
  thumbPathname: string | null;
  originalReservationId: string | null;
  displayReservationId: string | null;
  thumbReservationId: string | null;
  originalWidth: number | null;
  originalHeight: number | null;
  displayWidth: number | null;
  displayHeight: number | null;
  thumbWidth: number | null;
  thumbHeight: number | null;
  durationMs: number | null;
  posterTimeMs: number | null;
  attachedMediaId: string | null;
  attachedDayDate: string | null;
  cleanupSucceeded: boolean;
  abortUpload: (() => void) | null;
};

type FailedBatch = {
  files: File[];
  targetDayDate: string;
  reason: string;
  kind: UploadFailureKind;
  rollbackSucceeded: boolean;
};

const PREPARE_CONCURRENCY = 2;
const UPLOAD_CONCURRENCY = 2;
const BANNER_AUTO_CLEAR_MS = 4000;
const EXPIRED_LINK_BANNER = 'This upload link expired. Go back to your desktop to generate a new link.';

const route = useRoute();
const token = computed(() => String(route.params.token || ''));
const createMultipartUploader = useAppMultipartUpload();

const { data: session, pending: sessionPending, error: sessionError, refresh: refreshSession } = await useAsyncData(
  () => `media-upload-session:${token.value}`,
  async () => {
    return await $fetch<SessionInfo>(`/api/media/upload-session/${encodeURIComponent(token.value)}`);
  },
  { watch: [token] }
);

const picker = ref<HTMLInputElement | null>(null);
const uploads = ref<UploadItem[]>([]);
const queueRunning = ref(false);
const rollbackRunning = ref(false);
const cancelRequested = ref(false);
const activeBatchId = ref<string | null>(null);
const failedBatch = ref<FailedBatch | null>(null);
const banner = ref<string | null>(null);
const bannerTone = ref<NoticeTone>('neutral');
const uploadsAnchor = ref<HTMLElement | null>(null);
const selectedDayDate = ref('');
const syncingSelectedDay = ref(false);
let bannerTimer: ReturnType<typeof setTimeout> | null = null;
const failedBatchCanRetry = computed(() => Boolean(failedBatch.value && ![
  'file_too_large', 'unsupported', 'link_expired'
].includes(failedBatch.value.kind)));
const failedBatchCanReselect = computed(() => Boolean(failedBatch.value && ![
  'storage_free', 'storage_full', 'link_expired'
].includes(failedBatch.value.kind)));

function requestErrorStatus(error: unknown) {
  const detail = error as { status?: unknown; statusCode?: unknown; response?: { status?: unknown } };
  const status = Number(detail?.status ?? detail?.statusCode ?? detail?.response?.status);
  return Number.isFinite(status) ? status : null;
}

const sessionFailure = computed(() => {
  const status = requestErrorStatus(sessionError.value);
  if (status === 401 || status === 403 || status === 404 || status === 410) return {
    title: 'Upload link unavailable',
    detail: 'This link is invalid or has expired. Open All My Days on the device that created it and generate a new phone upload link.',
    retryable: false
  };
  if (status === 429) return {
    title: 'Too many attempts',
    detail: 'Wait a minute, then try this link again.',
    retryable: true
  };
  return {
    title: 'Could not check this link',
    detail: 'Check your connection and try again. If it still fails, generate a new phone upload link in All My Days.',
    retryable: true
  };
});

function formatLongDate(dateKey: string) {
  const [year, month, day] = dateKey.split('-').map((value) => Number.parseInt(value, 10));
  const safeYear = Number.isFinite(year) ? year : 1970;
  const safeMonth = Number.isFinite(month) ? month : 1;
  const safeDay = Number.isFinite(day) ? day : 1;
  const date = new Date(Date.UTC(safeYear, safeMonth - 1, safeDay));
  const weekday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][date.getUTCDay()];
  const monthName = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December'
  ][date.getUTCMonth()];
  return `${weekday} ${safeDay} ${monthName} ${safeYear}`;
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clearBannerTimer() {
  if (!bannerTimer) return;
  clearTimeout(bannerTimer);
  bannerTimer = null;
}

function setBannerMessage(message: string | null, opts: { persistent?: boolean; tone?: NoticeTone } = {}) {
  clearBannerTimer();
  banner.value = message;
  bannerTone.value = opts.tone ?? 'neutral';
  if (!message || opts.persistent) return;
  bannerTimer = setTimeout(() => {
    if (banner.value === message) {
      banner.value = null;
    }
    bannerTimer = null;
  }, BANNER_AUTO_CLEAR_MS);
}

function isLikelyVideoFile(file: File) {
  const type = (file.type || '').toLowerCase();
  if (type.startsWith('video/')) return true;
  const inferred = mediaContentTypeForFilename(file.name || '');
  return !!inferred && inferred.startsWith('video/');
}

function isLikelyImageFileForLimit(file: File) {
  const type = (file.type || '').toLowerCase();
  if (type.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || '');
}

function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return `${Number.isInteger(mb) ? mb.toFixed(0) : mb.toFixed(1)} MB`;
  }
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function validatePickedFiles(files: File[]) {
  const oversized = files.find((file) => {
    if (isLikelyVideoFile(file)) return file.size > MEDIA_VIDEO_MAX_BYTES;
    if (isLikelyImageFileForLimit(file)) return file.size > MEDIA_IMAGE_MAX_BYTES;
    return file.size > MEDIA_VIDEO_MAX_BYTES;
  });

  if (!oversized) return null;

  return `${oversized.name || 'One file'} is ${formatBytes(oversized.size)}. Videos must be ${formatBytes(MEDIA_VIDEO_MAX_BYTES)} or smaller, and images must be ${formatBytes(MEDIA_IMAGE_MAX_BYTES)} or smaller. Nothing was uploaded.`;
}

const activeUploadCount = computed(() => uploads.value.filter((item) => (
  item.status === 'queued'
  || item.status === 'preparing'
  || item.status === 'ready'
  || item.status === 'uploading'
)).length);

const activeBatchItems = computed(() => {
  const batchId = activeBatchId.value;
  return batchId ? uploads.value.filter((item) => item.batchId === batchId) : [];
});

const processingUpload = computed(() => queueRunning.value || rollbackRunning.value);
const completedBatchCount = computed(() => activeBatchItems.value.filter((item) => item.status === 'done').length);
const remainingMediaItems = computed(() => session.value?.remainingItems ?? 0);
const phoneUploadProgress = computed<MediaUploadProgressState | null>(() => {
  const items = activeBatchItems.value;
  if (!queueRunning.value || items.length === 0) return null;

  const percent = Math.round(items.reduce((sum, item) => {
    if (item.status === 'done') return sum + 100;
    if (item.status === 'uploading') return sum + Math.min(99, Math.max(0, item.progress));
    return sum;
  }, 0) / items.length);
  const uploading = items.filter((item) => item.status === 'uploading');
  const unfinished = items.filter((item) => item.status !== 'done');
  const stage = items.some((item) => item.status === 'failed')
    ? 'failed'
    : items.every((item) => item.status === 'done')
      ? 'complete'
      : uploading.length === 0
        ? 'preparing'
        : unfinished.every((item) => item.status === 'uploading' && item.progress >= 94)
          ? 'attaching'
          : 'uploading';

  return {
    completed: completedBatchCount.value,
    total: items.length,
    percent,
    stage
  };
});

const uploadPillClass = computed(() => {
  if (bannerTone.value === 'error') return 'border-error/35 bg-error/10';
  if (bannerTone.value === 'success') return 'border-success/35 bg-success/10';
  if (bannerTone.value === 'warning') return 'border-warning/35 bg-warning/10';
  return 'border-[var(--app-primary-surface-border)] bg-[var(--app-primary-surface)]';
});

const uploadPillIcon = computed(() => {
  if (processingUpload.value) return 'i-lucide-loader-2';
  if (bannerTone.value === 'error') return 'i-lucide-alert-circle';
  if (bannerTone.value === 'success') return 'i-lucide-check-circle';
  if (bannerTone.value === 'warning') return 'i-lucide-alert-triangle';
  return 'i-lucide-upload-cloud';
});

const uploadPillIconClass = computed(() => [
  'h-4 w-4',
  processingUpload.value ? 'animate-spin text-primary' : '',
  !processingUpload.value && bannerTone.value === 'error' ? 'text-error' : '',
  !processingUpload.value && bannerTone.value === 'success' ? 'text-success' : '',
  !processingUpload.value && bannerTone.value === 'warning' ? 'text-warning' : '',
  !processingUpload.value && bannerTone.value === 'neutral' ? 'text-primary' : ''
]);

const uploadPillTitle = computed(() => {
  if (rollbackRunning.value) return cancelRequested.value ? 'Cancelling upload' : 'Reverting upload';
  if (queueRunning.value) {
    if (activeBatchItems.value.some((item) => item.status === 'queued' || item.status === 'preparing' || item.status === 'ready')) return 'Preparing media';
    return 'Uploading media';
  }
  if (banner.value) {
    if (bannerTone.value === 'error') {
      if (failedBatch.value?.kind === 'storage_free' || failedBatch.value?.kind === 'storage_full') return 'Media storage is full';
      if (failedBatch.value?.kind === 'link_expired') return 'Upload link expired';
      if (failedBatch.value?.kind === 'file_too_large') return 'File is too large';
      if (failedBatch.value?.kind === 'unsupported') return 'File type not supported';
      if (failedBatch.value?.kind === 'network') return 'Connection interrupted';
      if (failedBatch.value?.kind === 'rate_limited') return 'Too many attempts';
      if (failedBatch.value?.kind === 'upload_state') return 'Upload needs a fresh start';
      if (failedBatch.value?.kind === 'server') return 'Upload service unavailable';
      return 'Upload failed';
    }
    if (bannerTone.value === 'success') return 'Upload complete';
    if (bannerTone.value === 'warning') return 'Upload paused';
  }
  return 'Upload status';
});

const uploadPillDetail = computed(() => {
  if (rollbackRunning.value) return 'Removing files already uploaded in this batch...';
  if (queueRunning.value && banner.value) return banner.value;
  if (queueRunning.value) return 'Keep this page open until every item is complete.';
  if (banner.value) return banner.value;
  return '';
});

const showUploadPill = computed(() => processingUpload.value || !!banner.value || activeUploadCount.value > 0);

function uploadItemState(item: UploadItem) {
  if (item.status === 'queued' || item.status === 'ready') return 'Waiting';
  if (item.status === 'preparing') return 'Preparing';
  if (item.status === 'uploading') {
    if (item.progress >= 94) return 'Finishing';
    return 'Uploading';
  }
  return '';
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>
) {
  if (!items.length) return;
  let nextIndex = 0;
  const runnerCount = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: runnerCount }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++;
      const item = items[index];
      if (item === undefined) return;
      await worker(item, index);
    }
  }));
}

async function waitForOnline() {
  if (!import.meta.client) return;
  if (navigator.onLine) return;
  setBannerMessage('You appear to be offline. Waiting to resume uploads...', { persistent: true, tone: 'warning' });
  await new Promise<void>((resolve) => {
    const onOnline = () => {
      window.removeEventListener('online', onOnline);
      resolve();
    };
    window.addEventListener('online', onOnline, { once: true });
  });
  setBannerMessage(null);
}

function openPicker() {
  if (remainingMediaItems.value <= 0) {
    setBannerMessage(`This ${session.value?.scope === 'journal' ? 'journal entry' : session.value?.targetKind === 'phase' ? 'phase' : 'memory'} already has the maximum of ${session.value?.maxItems ?? 50} media items. Remove one in All My Days before adding another.`, { persistent: true, tone: 'warning' });
    return;
  }
  const el = picker.value;
  if (!el) return;
  // Some mobile browsers behave better with showPicker.
  const maybeShowPicker = (el as HTMLInputElement & { showPicker?: () => void }).showPicker;
  if (typeof maybeShowPicker === 'function') {
    try {
      maybeShowPicker.call(el);
      return;
    } catch {
      // Hidden inputs and older WebViews can reject showPicker despite a user click.
    }
  }
  el.click();
}

function retrySessionLink() {
  void refreshSession();
}

function queueBatch(files: File[], targetDayDate: string) {
  const batchId = makeId();
  activeBatchId.value = batchId;
  cancelRequested.value = false;
  failedBatch.value = null;

  for (const file of files) {
    const localId = makeId();
    uploads.value.push({
      id: localId,
      mediaId: makeId(),
      batchId,
      file,
      name: file.name || 'media',
      mediaKind: null,
      targetDayDate,
      status: 'queued',
      progress: 0,
      error: null,
      failureKind: null,
      attempts: 0,
      preparedOriginal: null,
      preparedDisplay: null,
      preparedThumb: null,
      originalPathname: null,
      displayPathname: null,
      thumbPathname: null,
      originalReservationId: null,
      displayReservationId: null,
      thumbReservationId: null,
      originalWidth: null,
      originalHeight: null,
      displayWidth: null,
      displayHeight: null,
      thumbWidth: null,
      thumbHeight: null,
      durationMs: null,
      posterTimeMs: null,
      attachedMediaId: null,
      attachedDayDate: null,
      cleanupSucceeded: true,
      abortUpload: null
    });
  }

  void nextTick(() => {
    uploadsAnchor.value?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  void runQueue();
}

function onPicked(e: Event) {
  try {
    setBannerMessage(null);
    const input = e.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;
    if (processingUpload.value || syncingSelectedDay.value) return;
    if (files.length > remainingMediaItems.value) {
      const subject = session.value?.scope === 'journal'
        ? 'journal entry'
        : session.value?.targetKind === 'phase' ? 'phase' : 'memory';
      setBannerMessage(`Only ${remainingMediaItems.value} media slot${remainingMediaItems.value === 1 ? '' : 's'} remain for this ${subject}. Choose fewer files.`, { persistent: true, tone: 'warning' });
      return;
    }

    const validationMessage = validatePickedFiles(files);
    if (validationMessage) {
      setBannerMessage(validationMessage, { persistent: true, tone: 'error' });
      return;
    }

    queueBatch(files, isJournalSession.value ? selectedDayDate.value : '');
  } catch (err: any) {
    setBannerMessage(err?.message ?? 'Could not queue files.', { tone: 'error' });
  }
}

function postFormDataWithProgress<T>(
  url: string,
  formData: FormData,
  onProgress: (pct: number) => void,
  signal?: AbortSignal
) {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    let onAbort: (() => void) | null = null;
    const removeAbortListener = () => {
      if (onAbort) {
        signal?.removeEventListener('abort', onAbort);
      }
      onAbort = null;
    };
    const settleResolve = (value: T) => {
      if (settled) return;
      settled = true;
      removeAbortListener();
      resolve(value);
    };
    const settleReject = (reason: unknown) => {
      if (settled) return;
      settled = true;
      removeAbortListener();
      reject(reason);
    };
    onAbort = () => {
      xhr.abort();
      settleReject(new Error('Upload cancelled'));
    };
    if (signal?.aborted) {
      reject(new Error('Upload cancelled'));
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });
    xhr.open('POST', url);
    // responseType=json is flaky across some older WebViews; parse manually.
    xhr.responseType = 'text';
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.upload.onprogress = (e) => {
      if (!e.lengthComputable) return;
      onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const text = xhr.responseText || '';
          settleResolve((text ? JSON.parse(text) : null) as T);
        } catch {
          // Fall back to empty object so callers can produce a useful error.
          settleResolve({} as T);
        }
        return;
      }
      const raw = xhr.responseText || '';
      try {
        const parsed = raw ? JSON.parse(raw) : null;
        const msg =
          (parsed && (parsed.statusMessage || parsed.message || parsed.error)) ||
          xhr.statusText ||
          'Upload failed';
        const err = new Error(String(msg)) as Error & { status?: number; data?: unknown };
        err.status = xhr.status;
        err.data = parsed;
        settleReject(err);
      } catch {
        const err = new Error(raw || xhr.statusText || 'Upload failed') as Error & { status?: number };
        err.status = xhr.status;
        settleReject(err);
      }
    };
    xhr.onerror = () => settleReject(new Error('Network error'));
    xhr.ontimeout = () => settleReject(new Error('Timed out'));
    xhr.onabort = () => settleReject(new Error('Upload cancelled'));
    xhr.timeout = 120_000;
    xhr.send(formData);
  });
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
  if (!unique.length) return true;

  const results = await Promise.all(unique.map(async (pathname) => {
    try {
      await $fetch(`/api/media/upload-session/${encodeURIComponent(token.value)}/blob/remove/${encodePathForApi(pathname)}`, {
        method: 'DELETE'
      });
      return true;
    } catch {
      return false;
    }
  }));
  return results.every(Boolean);
}

async function cancelUploadReservations(item: UploadItem) {
  const ids = [item.originalReservationId, item.displayReservationId, item.thumbReservationId]
    .filter((id): id is string => Boolean(id));
  if (!ids.length) return true;
  const results = await Promise.all(ids.map(async (id) => {
    try {
      await $fetch(`/api/media/upload-session/${encodeURIComponent(token.value)}/reservations/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      return true;
    } catch {
      return false;
    }
  }));
  return results.every(Boolean);
}

async function deleteAttachedMedia(item: UploadItem) {
  const mediaId = item.attachedMediaId;
  if (!mediaId) return true;

  try {
    await $fetch(`/api/media/upload-session/${encodeURIComponent(token.value)}/attached/${encodeURIComponent(mediaId)}`, {
      method: 'DELETE',
      body: isJournalSession.value ? { dayDate: item.attachedDayDate || item.targetDayDate } : {}
    });
    return true;
  } catch {
    return false;
  }
}

async function rollbackBatch(batchId: string) {
  rollbackRunning.value = true;
  try {
    const batch = uploads.value.filter((item) => item.batchId === batchId);
    const results = await Promise.all(batch.map(async (item) => {
      const attachedRemoved = await deleteAttachedMedia(item);
      if (!attachedRemoved) return false;
      const pathsRemoved = await cleanupUploadedPaths([item.originalPathname, item.displayPathname, item.thumbPathname]);
      const reservationsCanceled = await cancelUploadReservations(item);
      return item.cleanupSucceeded && pathsRemoved && reservationsCanceled;
    }));
    uploads.value = uploads.value.filter((item) => item.batchId !== batchId);
    return results.every(Boolean);
  } finally {
    rollbackRunning.value = false;
    activeBatchId.value = null;
  }
}

function classifyUploadFailure(message: string, status: number | null = null): UploadFailureKind {
  const lowered = message.toLowerCase();
  if (status === 410 || lowered.includes('expired') || lowered.includes('invalid upload token')) return 'link_expired';
  if (status === 413 || lowered.includes('too large') || lowered.includes('larger than')) return 'file_too_large';
  if (status === 429) return 'rate_limited';
  if (/unsupported|file type|format|declared format/.test(lowered)) return 'unsupported';
  if (/reservation|could not resume|upload state/.test(lowered)) return 'upload_state';
  if (/network|timed out|timeout|failed to fetch|connection/.test(lowered)) return 'network';
  if (status !== null && status >= 500) return 'server';
  return 'unknown';
}

function uploadFailureReason(kind: UploadFailureKind) {
  if (kind === 'storage_free') return 'This account has reached its media storage allowance.';
  if (kind === 'storage_full') return 'This account has reached its media storage allowance. Delete existing media in All My Days before trying again.';
  if (kind === 'link_expired') return EXPIRED_LINK_BANNER;
  if (kind === 'file_too_large') return 'One selected file exceeds the upload limit. Choose a smaller file.';
  if (kind === 'unsupported') return 'One selected file could not be processed. Choose a supported photo or video.';
  if (kind === 'network') return 'The connection was interrupted. Check your connection and try the batch again.';
  if (kind === 'rate_limited') return 'There were too many upload attempts. Wait a minute, then try the batch again.';
  if (kind === 'upload_state') return 'The upload could not resume safely. Try the batch again; if it repeats, create a new phone upload link.';
  if (kind === 'server') return 'All My Days could not finish the upload. Try again shortly.';
  return 'We could not upload your media. Try the batch again or choose different files.';
}

function friendlyUploadFailure(message: string, rollbackSucceeded: boolean, knownKind?: UploadFailureKind | null) {
  const kind = knownKind ?? classifyUploadFailure(message);
  const reason = uploadFailureReason(kind);
  return {
    kind,
    reason: rollbackSucceeded
      ? `${reason} No files from this batch were kept.`
      : `${reason} Some files may still appear in the destination; check it before retrying.`
  };
}

async function failAndRetainBatch(batchId: string, message: string, kind?: UploadFailureKind | null) {
  const batch = uploads.value.filter((item) => item.batchId === batchId);
  const rollbackSucceeded = await rollbackBatch(batchId);
  const targetDayDate = batch[0]?.targetDayDate ?? '';
  const failure = friendlyUploadFailure(message, rollbackSucceeded, kind);
  failedBatch.value = {
    files: batch.map((item) => item.file),
    targetDayDate,
    reason: failure.reason,
    kind: failure.kind,
    rollbackSucceeded
  };
  setBannerMessage(failure.reason, { persistent: true, tone: 'error' });
}

async function cancelAndClearBatch(batchId: string) {
  const rollbackSucceeded = await rollbackBatch(batchId);
  cancelRequested.value = false;
  setBannerMessage(
    rollbackSucceeded
      ? 'Upload cancelled. Cleanup completed.'
      : 'Upload cancelled. Some uploaded media could not be removed.',
    { persistent: true, tone: 'warning' }
  );
}

function dismissFailedBatch() {
  failedBatch.value = null;
  setBannerMessage(null);
}

function retryFailedBatch() {
  const failed = failedBatch.value;
  if (!failed || processingUpload.value) return;
  const files = failed.files.slice();
  const targetDayDate = failed.targetDayDate;
  dismissFailedBatch();
  queueBatch(files, targetDayDate);
}

function chooseDifferentFiles() {
  dismissFailedBatch();
  void nextTick(() => openPicker());
}

function dismissUploadMessage() {
  if (failedBatch.value) {
    dismissFailedBatch();
    return;
  }
  setBannerMessage(null);
}

function cancelUploadBatch() {
  if (!activeBatchId.value || (!queueRunning.value && !rollbackRunning.value)) return;
  cancelRequested.value = true;
  setBannerMessage('Cancelling upload and reverting this batch...', { persistent: true, tone: 'warning' });
  for (const item of uploads.value) {
    if (item.batchId === activeBatchId.value) {
      item.abortUpload?.();
    }
  }
}

async function prepareOne(item: UploadItem) {
  if (cancelRequested.value) return;
  item.status = 'preparing';
  item.error = null;
  item.failureKind = null;
  item.progress = 0;
  item.attempts = 0;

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
    item.status = 'ready';
  } catch (err: any) {
    item.status = 'failed';
    const message = String(err?.message || 'Prepare failed');
    item.error = message;
    item.failureKind = classifyUploadFailure(message);
  }
}

async function uploadVideoDirectOnce(item: UploadItem) {
  const s = session.value;
  const original = item.preparedOriginal;
  const thumb = item.preparedThumb;
  if (!s?.uploadPrefix || !original || !thumb || item.mediaKind !== 'video') {
    throw new Error('Video upload is not ready');
  }

  const uploadBase = `/api/media/upload-session/${encodeURIComponent(token.value)}/blob`;
  const uploader = createMultipartUploader(uploadBase, {
    concurrent: 1,
    maxRetry: 0,
    prefix: `${s.uploadPrefix}/${item.mediaId}`
  });

  const originalUpload = uploader(original);
  const thumbUpload = uploader(thumb);

  const updateProgress = () => {
    const originalProgress = Math.round(originalUpload.progress.value);
    const thumbProgress = Math.round(thumbUpload.progress.value);
    item.progress = Math.min(94, Math.round(originalProgress * 0.85 + thumbProgress * 0.1));
  };
  const stopOriginal = watch(originalUpload.progress, updateProgress);
  const stopThumb = watch(thumbUpload.progress, updateProgress);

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
    item.progress = 96;

    return await $fetch<{ ok: boolean; error?: string; dayDate?: string }>(
      `/api/media/upload-session/${encodeURIComponent(token.value)}/attach`,
      {
        method: 'POST',
        body: {
          mediaId: item.mediaId,
          ...(isJournalSession.value ? { dayDate: item.targetDayDate } : {}),
          mediaKind: item.mediaKind,
          originalPathname,
          thumbPathname,
          originalWidth: item.originalWidth,
          originalHeight: item.originalHeight,
          thumbWidth: item.thumbWidth,
          thumbHeight: item.thumbHeight,
          durationMs: item.durationMs,
          posterTimeMs: item.posterTimeMs,
          originalFilename: item.file.name || null
        }
      }
    );
  } catch (err) {
    const cleanupSucceeded = await cleanupUploadedPaths([originalPathname, thumbPathname, item.originalPathname, item.thumbPathname]);
    item.cleanupSucceeded = item.cleanupSucceeded && cleanupSucceeded;
    item.originalPathname = null;
    item.thumbPathname = null;
    throw err;
  } finally {
    stopOriginal();
    stopThumb();
  }
}

function uploadErrorStatus(err: unknown) {
  const detail = err as { status?: unknown; statusCode?: unknown; response?: { status?: unknown } };
  const status = Number(detail?.status ?? detail?.statusCode ?? detail?.response?.status);
  return Number.isFinite(status) ? status : null;
}

function isTransientUploadError(err: unknown) {
  const status = uploadErrorStatus(err);
  if (status !== null) return status === 0 || status === 408 || status === 429 || status >= 500;
  const message = String((err as { message?: unknown })?.message ?? err ?? '').toLowerCase();
  return /network|timed out|timeout|failed to fetch|connection/.test(message);
}

async function uploadOne(item: UploadItem) {
  if (cancelRequested.value) return;
  const MAX_ATTEMPTS = 3;
  const url = `/api/media/upload-session/${encodeURIComponent(token.value)}/upload`;

  const original = item.preparedOriginal;
  const thumb = item.preparedThumb;
  if (!original || !thumb || !item.mediaKind) {
    item.status = 'failed';
    item.error = 'Not prepared';
    item.failureKind = 'unknown';
    return;
  }

  item.status = 'uploading';
  item.error = null;
  item.failureKind = null;
  item.progress = 0;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    item.attempts = attempt;

    if (import.meta.client && navigator.onLine === false) {
      await waitForOnline();
    }

    try {
      let res: { ok: boolean; error?: string; dayDate?: string };
      if (item.mediaKind === 'video') {
        res = await uploadVideoDirectOnce(item);
      } else {
        const s = session.value;
        if (!s?.uploadPrefix) throw new Error('Upload session is not ready');
        const reservationEndpoint = `/api/media/upload-session/${encodeURIComponent(token.value)}/reservations`;
        const originalPathname = `${s.uploadPrefix}/${item.mediaId}/${original.name}`;
        const displayPathname = item.preparedDisplay
          ? `${s.uploadPrefix}/${item.mediaId}/${item.preparedDisplay.name}`
          : null;
        const thumbPathname = `${s.uploadPrefix}/${item.mediaId}/${thumb.name}`;
        if (!item.originalReservationId) {
          const reservation = await $fetch<{ id: string }>(reservationEndpoint, {
            method: 'POST',
            body: {
              mediaId: item.mediaId,
              expectedBytes: original.size,
              contentType: original.type,
              allowedPathnames: [originalPathname],
              batchId: item.batchId
            }
          });
          item.originalReservationId = reservation.id;
          item.originalPathname = originalPathname;
        }
        if (item.preparedDisplay && displayPathname && !item.displayReservationId) {
          const reservation = await $fetch<{ id: string }>(reservationEndpoint, {
            method: 'POST',
            body: {
              mediaId: item.mediaId,
              expectedBytes: item.preparedDisplay.size,
              contentType: item.preparedDisplay.type,
              allowedPathnames: [displayPathname],
              batchId: item.batchId
            }
          });
          item.displayReservationId = reservation.id;
          item.displayPathname = displayPathname;
        }
        if (!item.thumbReservationId) {
          const reservation = await $fetch<{ id: string }>(reservationEndpoint, {
            method: 'POST',
            body: {
              mediaId: item.mediaId,
              expectedBytes: thumb.size,
              contentType: thumb.type,
              allowedPathnames: [thumbPathname],
              batchId: item.batchId
            }
          });
          item.thumbReservationId = reservation.id;
          item.thumbPathname = thumbPathname;
        }
        const abortController = new AbortController();
        item.abortUpload = () => abortController.abort();
        const form = new FormData();
        if (isJournalSession.value) {
          form.append('dayDate', item.targetDayDate);
        }
        form.append('mediaKind', item.mediaKind);
        form.append('mediaId', item.mediaId);
        form.append('originalPathname', originalPathname);
        if (displayPathname && item.displayReservationId && item.preparedDisplay) {
          form.append('displayPathname', displayPathname);
          form.append('displayReservationId', item.displayReservationId);
          form.append('display', item.preparedDisplay, item.preparedDisplay.name);
        }
        form.append('thumbPathname', thumbPathname);
        form.append('originalReservationId', item.originalReservationId);
        form.append('thumbReservationId', item.thumbReservationId);
        form.append('original', original, original.name);
        form.append('thumb', thumb, thumb.name);
        if (item.originalWidth && item.originalHeight) {
          form.append('originalWidth', String(item.originalWidth));
          form.append('originalHeight', String(item.originalHeight));
        }
        if (item.displayWidth && item.displayHeight) {
          form.append('displayWidth', String(item.displayWidth));
          form.append('displayHeight', String(item.displayHeight));
        }
        if (item.thumbWidth && item.thumbHeight) {
          form.append('thumbWidth', String(item.thumbWidth));
          form.append('thumbHeight', String(item.thumbHeight));
        }
        if (item.durationMs !== null) {
          form.append('durationMs', String(item.durationMs));
        }
        if (item.posterTimeMs !== null) {
          form.append('posterTimeMs', String(item.posterTimeMs));
        }

        const uploadQuery = new URLSearchParams({
          mediaId: item.mediaId,
          originalReservationId: item.originalReservationId,
          ...(item.displayReservationId ? { displayReservationId: item.displayReservationId } : {}),
          thumbReservationId: item.thumbReservationId
        });
        res = await postFormDataWithProgress<{ ok: boolean; error?: string; mediaId?: string; dayDate?: string }>(
          `${url}?${uploadQuery.toString()}`,
          form,
          (p) => (item.progress = p),
          abortController.signal
        );
      }

      if (!res?.ok) {
        throw new Error(res?.error || 'Upload failed');
      }

      if (res.dayDate) {
        item.targetDayDate = res.dayDate;
      }
      item.attachedMediaId = (res as { mediaId?: string }).mediaId ?? item.mediaId;
      item.attachedDayDate = item.targetDayDate;
      item.status = 'done';
      item.progress = 100;
      item.error = null;
      item.abortUpload = null;
      return;
    } catch (err: any) {
      item.abortUpload = null;
      const status = uploadErrorStatus(err);
      const message = err?.message ?? 'Upload failed';
      const billingProblem = billingMutationProblem(err);
      if (billingProblem?.resource === 'storage_bytes') {
        item.status = 'failed';
        item.failureKind = billingProblem.limit !== null
          && billingProblem.limit <= PLAN_LIMITS.free.maxStorageBytes
          ? 'storage_free'
          : 'storage_full';
        item.error = uploadFailureReason(item.failureKind);
        return;
      }

      // Token invalid/expired should stop the batch immediately.
      if (status === 410 || String(message).toLowerCase().includes('expired')) {
        setBannerMessage(EXPIRED_LINK_BANNER, { persistent: true, tone: 'error' });
        item.status = 'failed';
        item.error = message;
        item.failureKind = 'link_expired';
        return;
      }

      if (attempt >= MAX_ATTEMPTS || !isTransientUploadError(err)) {
        item.status = 'failed';
        item.error = message;
        item.failureKind = classifyUploadFailure(message, status);
        return;
      }

      item.error = `Retrying (${attempt + 1}/${MAX_ATTEMPTS})…`;
      const baseDelay = 600 * Math.pow(2, attempt - 1);
      const jitter = Math.random() * 250;
      await sleep(Math.min(8000, baseDelay + jitter));
      item.progress = 0;
    }
  }
}

async function runQueue() {
  if (queueRunning.value) return;
  const batchId = activeBatchId.value;
  if (!batchId) return;
  queueRunning.value = true;
  try {
    setBannerMessage(null);

    while (true) {
      if (cancelRequested.value) {
        await cancelAndClearBatch(batchId);
        return;
      }

      const queued = uploads.value.filter((u) => u.batchId === batchId && u.status === 'queued');
      if (queued.length > 0) {
        // Preflight all selected media first before uploading anything.
        await runWithConcurrency(queued, PREPARE_CONCURRENCY, async (item) => {
          await prepareOne(item);
        });

        if (cancelRequested.value) {
          await cancelAndClearBatch(batchId);
          return;
        }

        const failedPreparation = queued.find((u) => u.status === 'failed');
        if (failedPreparation) {
          await failAndRetainBatch(batchId, failedPreparation.error || 'Some media could not be prepared', failedPreparation.failureKind);
          return;
        }
      }

      const ready = uploads.value.filter((u) => u.batchId === batchId && u.status === 'ready');
      if (!ready.length) break;
      const uploadConcurrency = ready.some((item) => item.mediaKind === 'video') ? 1 : UPLOAD_CONCURRENCY;
      await runWithConcurrency(ready, uploadConcurrency, async (item) => {
        await uploadOne(item);
      });

      if (cancelRequested.value) {
        await cancelAndClearBatch(batchId);
        return;
      }

      const failed = uploads.value.find((u) => u.batchId === batchId && u.status === 'failed');
      if (failed) {
        await failAndRetainBatch(batchId, failed.error || 'Upload failed', failed.failureKind);
        return;
      }
    }

    const completed = uploads.value.filter((u) => u.batchId === batchId && u.status === 'done').length;
    try {
      session.value = await $fetch<SessionInfo>(`/api/media/upload-session/${encodeURIComponent(token.value)}`, {
        query: isJournalSession.value ? { dayDate: selectedDayDate.value } : undefined
      });
    } catch {
      // The upload is already complete. A later poll or date change will refresh capacity.
    }
    setBannerMessage(`Uploaded ${completed} ${completed === 1 ? 'item' : 'items'}.`, { tone: 'success' });
    activeBatchId.value = null;
  } finally {
    queueRunning.value = false;
  }
}

const expiresLabel = computed(() => {
  const s = session.value;
  if (!s) return '';
  return new Date(s.expiresAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
});

const isJournalSession = computed(() => session.value?.scope === 'journal');
const journalMaxDayDate = computed(() => {
  const s = session.value;
  return s?.scope === 'journal' ? s.maxDayDate : undefined;
});
const storyDestinationKind = computed(() => {
  const s = session.value;
  if (!s || s.scope !== 'story-event-draft') return '';
  return s.targetKind === 'phase' ? 'Phase' : 'Memory';
});
const storyDestinationTitle = computed(() => {
  const s = session.value;
  return s?.scope === 'story-event-draft' ? s.targetTitle?.trim() || '' : '';
});

watch(
  () => session.value,
  (value) => {
    if (!value) return;
    if (value.scope === 'journal') {
      if (!selectedDayDate.value || syncingSelectedDay.value) selectedDayDate.value = value.dayDate;
    }
  },
  { immediate: true }
);

watch(selectedDayDate, async (dayDate, previousDayDate) => {
  if (!isJournalSession.value || !dayDate || !previousDayDate || dayDate === previousDayDate || syncingSelectedDay.value || processingUpload.value) return;
  syncingSelectedDay.value = true;
  try {
    session.value = await $fetch<JournalSessionInfo>(`/api/media/upload-session/${encodeURIComponent(token.value)}`, {
      query: { dayDate }
    });
    setBannerMessage(null);
  } catch {
    setBannerMessage('Could not load media for that day. Try again.', { persistent: true, tone: 'error' });
    selectedDayDate.value = session.value?.scope === 'journal' ? session.value.dayDate : previousDayDate;
  } finally {
    syncingSelectedDay.value = false;
  }
});

onBeforeUnmount(() => {
  clearBannerTimer();
});
</script>

<template>
  <div class="min-h-screen bg-default text-default">
    <div class="max-w-xl mx-auto px-4 py-6">
      <div class="space-y-1">
        <div class="text-xl font-semibold">Upload media</div>
        <div v-if="session" class="text-sm text-muted">
          Link expires at {{ expiresLabel }}
        </div>
      </div>

      <div class="mt-5">
        <div v-if="sessionPending" class="text-sm text-muted">Validating link…</div>

        <div v-else-if="sessionError" class="rounded-lg border border-error/35 bg-error/10 p-4" role="alert">
          <div class="flex items-start gap-3">
            <UIcon name="i-lucide-link-2-off" class="mt-0.5 size-5 shrink-0 text-error" aria-hidden="true" />
            <div class="min-w-0">
              <p class="font-semibold text-highlighted">{{ sessionFailure.title }}</p>
              <p class="mt-1 text-sm leading-relaxed text-muted">{{ sessionFailure.detail }}</p>
              <UButton
                v-if="sessionFailure.retryable"
                class="mt-3 min-h-11 justify-center"
                color="neutral"
                variant="subtle"
                icon="i-lucide-rotate-cw"
                @click="retrySessionLink"
              >
                Try again
              </UButton>
            </div>
          </div>
        </div>

        <div v-else class="space-y-4">
          <div class="rounded-xl border border-default bg-muted/10 p-3 space-y-3 text-center">
            <div v-if="isJournalSession" class="space-y-1">
              <div class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Journal entry</div>
            </div>
            <div v-else class="space-y-1">
              <div class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">{{ storyDestinationKind }}</div>
              <div v-if="storyDestinationTitle" class="text-sm font-medium text-default">{{ storyDestinationTitle }}</div>
            </div>

            <DatePopoverPicker
              v-if="session && isJournalSession"
              v-model="selectedDayDate"
              size="md"
              trigger-class="w-full"
              :max="journalMaxDayDate"
              :disabled="processingUpload || syncingSelectedDay"
              aria-label="Select upload date"
            />
          </div>

          <div class="flex flex-col items-center justify-center gap-2">
            <input
              ref="picker"
              type="file"
              class="sr-only"
              :accept="MEDIA_UPLOAD_ACCEPT"
              multiple
              @change="onPicked"
            >
            <button
              class="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-inverted disabled:cursor-not-allowed disabled:opacity-60"
              type="button"
              :disabled="!!sessionError || sessionPending || processingUpload || syncingSelectedDay"
              @click="openPicker"
            >
              <span>Choose media</span>
            </button>
          </div>

          <div ref="uploadsAnchor" />

          <div
            v-if="showUploadPill"
            class="rounded-lg border p-4 text-sm text-default transition-colors"
            :class="uploadPillClass"
          >
            <MediaUploadProgress
              v-if="phoneUploadProgress && !rollbackRunning"
              :progress="phoneUploadProgress"
            >
              <template #actions>
                <UButton
                  v-if="phoneUploadProgress.stage !== 'complete' && phoneUploadProgress.stage !== 'failed'"
                  class="min-h-11 justify-center"
                  color="neutral"
                  variant="subtle"
                  @click="cancelUploadBatch"
                >
                  Cancel upload
                </UButton>
              </template>
            </MediaUploadProgress>
            <div v-else class="flex items-start justify-between gap-3" role="status" aria-live="polite">
              <div class="min-w-0">
                <div class="flex items-center gap-2 font-medium">
                  <UIcon :name="uploadPillIcon" class="size-5 shrink-0" :class="uploadPillIconClass" />
                  <span>{{ uploadPillTitle }}</span>
                </div>
              </div>
              <button
                v-if="queueRunning && !rollbackRunning"
                class="min-h-11 shrink-0 rounded-md border border-default bg-default/70 px-3 py-2 text-xs font-medium text-default"
                type="button"
                @click="cancelUploadBatch"
              >
                Cancel
              </button>
              <UButton
                v-else-if="banner"
                class="min-h-11 min-w-11 shrink-0 justify-center"
                color="neutral"
                variant="ghost"
                icon="i-lucide-x"
                aria-label="Dismiss upload message"
                @click="dismissUploadMessage"
              />
            </div>
            <div v-if="uploadPillDetail" class="mt-2 break-words text-sm leading-relaxed text-muted">{{ uploadPillDetail }}</div>
            <div
              v-if="failedBatch?.kind === 'storage_free' && !processingUpload"
              class="mt-3 flex items-start gap-2.5 rounded-md border border-primary/25 bg-primary/10 p-3"
            >
              <UIcon name="i-lucide-crown" class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              <p class="text-sm leading-relaxed text-default">
                On a computer, sign in to All My Days on the web. Open <strong>Settings → Plan</strong>, choose <strong>Upgrade to Pro</strong>, then return here and retry the batch.
              </p>
            </div>
            <div v-if="failedBatch && !processingUpload" class="mt-3 flex flex-wrap gap-2 border-t border-default pt-3">
              <UButton
                v-if="failedBatchCanRetry"
                class="min-h-11 justify-center"
                color="primary"
                variant="subtle"
                icon="i-lucide-rotate-cw"
                @click="retryFailedBatch"
              >
                Retry batch
              </UButton>
              <UButton
                v-if="failedBatchCanReselect"
                class="min-h-11 justify-center whitespace-normal"
                color="neutral"
                variant="subtle"
                @click="chooseDifferentFiles"
              >
                Choose other files
              </UButton>
            </div>
          </div>

          <div v-if="uploads.length > 0" class="space-y-3">
            <div
              v-for="u in uploads"
              :key="u.id"
              class="p-3 rounded-lg border transition-colors"
              :class="u.status === 'preparing' || u.status === 'uploading' ? 'border-primary/35 bg-primary/5' : 'border-default'"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="text-sm truncate">{{ u.name }}</div>
                  <div
                    v-if="(isJournalSession && u.batchId !== activeBatchId) || (u.status === 'uploading' && u.attempts > 1)"
                    class="mt-0.5 text-xs text-muted"
                  >
                    <span v-if="isJournalSession && u.batchId !== activeBatchId">{{ formatLongDate(u.targetDayDate) }}</span>
                    <span v-if="isJournalSession && u.batchId !== activeBatchId && u.status === 'uploading' && u.attempts > 1"> • </span>
                    <span v-if="u.status === 'uploading' && u.attempts > 1">Attempt {{ u.attempts }}/3</span>
                  </div>
                </div>
                <div
                  v-if="u.batchId !== activeBatchId || activeBatchItems.length > 1"
                  class="flex min-h-7 shrink-0 items-center justify-center"
                >
                  <span
                    v-if="u.status === 'queued' || u.status === 'preparing' || u.status === 'ready' || u.status === 'uploading'"
                    class="text-xs font-medium tabular-nums text-muted"
                  >
                    {{ uploadItemState(u) }}
                  </span>
                  <UIcon
                    v-else-if="u.status === 'done'"
                    name="i-lucide-check-circle"
                    class="h-4 w-4 text-green-600 dark:text-green-400"
                  />
                  <UIcon
                    v-else-if="u.status === 'failed'"
                    name="i-lucide-alert-circle"
                    class="h-4 w-4 text-red-500"
                  />
                </div>
              </div>

              <div v-if="u.error" class="mt-2 text-xs text-red-500 whitespace-pre-wrap">{{ u.error }}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
