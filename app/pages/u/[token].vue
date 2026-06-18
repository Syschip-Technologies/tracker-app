<script setup lang="ts">
import { extForType, MEDIA_UPLOAD_ACCEPT, normalizeMediaFile } from '~~/app/utils/mediaClient';
import type { MediaKind } from '~~/lib/domain/media';

definePageMeta({
  layout: false
});

type JournalSessionInfo = {
  scope: 'journal';
  dayDate: string;
  maxDayDate: string;
  expiresAt: number;
  uploadPrefix: string;
};

type StorySessionInfo = {
  scope: 'story-event-draft';
  draftId: string;
  targetKind: 'memory' | 'phase';
  targetTitle: string | null;
  expiresAt: number;
  uploadPrefix: string;
};

type SessionInfo = JournalSessionInfo | StorySessionInfo;

type UploadStatus = 'queued' | 'preparing' | 'ready' | 'uploading' | 'done' | 'failed';

type UploadItem = {
  id: string;
  mediaId: string;
  file: File;
  name: string;
  mediaKind: MediaKind | null;
  targetDayDate: string;
  status: UploadStatus;
  progress: number;
  error: string | null;
  attempts: number;
  preparedOriginal: File | null;
  preparedThumb: File | null;
  originalPathname: string | null;
  thumbPathname: string | null;
  originalWidth: number | null;
  originalHeight: number | null;
  thumbWidth: number | null;
  thumbHeight: number | null;
  durationMs: number | null;
  posterTimeMs: number | null;
};

const PREPARE_CONCURRENCY = 2;
const UPLOAD_CONCURRENCY = 2;
const BANNER_AUTO_CLEAR_MS = 4000;
const EXPIRED_LINK_BANNER = 'This upload link expired. Go back to your desktop to generate a new link.';

const route = useRoute();
const token = computed(() => String(route.params.token || ''));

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
const banner = ref<string | null>(null);
const uploadsAnchor = ref<HTMLElement | null>(null);
const selectedDayDate = ref('');
let bannerTimer: ReturnType<typeof setTimeout> | null = null;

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

function setBannerMessage(message: string | null, opts: { persistent?: boolean } = {}) {
  clearBannerTimer();
  banner.value = message;
  if (!message || opts.persistent) return;
  bannerTimer = setTimeout(() => {
    if (banner.value === message) {
      banner.value = null;
    }
    bannerTimer = null;
  }, BANNER_AUTO_CLEAR_MS);
}

const activeUploadCount = computed(() => uploads.value.filter((item) => (
  item.status === 'queued'
  || item.status === 'preparing'
  || item.status === 'ready'
  || item.status === 'uploading'
)).length);

function uploadStatusLabel(item: UploadItem) {
  if (item.status === 'queued') return 'Queued';
  if (item.status === 'preparing') return item.mediaKind === 'video' ? 'Preparing video poster...' : 'Preparing media...';
  if (item.status === 'ready') return 'Ready to upload';
  if (item.status === 'uploading') {
    if (item.mediaKind === 'video') {
      if (item.progress >= 96) return 'Saving video to journal...';
      return 'Uploading video and poster...';
    }
    return 'Uploading media...';
  }
  if (item.status === 'done') return 'Done';
  return 'Failed';
}

function uploadProgressWidth(item: UploadItem) {
  if (item.status === 'done') return '100%';
  if (item.status === 'preparing') return '18%';
  if (item.status === 'uploading') return `${Math.max(8, item.progress)}%`;
  return `${item.progress}%`;
}

function uploadProgressClass(item: UploadItem) {
  return [
    'h-full rounded-full transition-[width] duration-300 ease-out',
    item.status === 'preparing' || (item.status === 'uploading' && item.progress === 0)
      ? 'animate-pulse bg-primary/70'
      : item.status === 'failed'
        ? 'bg-red-500'
        : 'bg-primary'
  ];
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
  setBannerMessage('You appear to be offline. Waiting to resume uploads…', { persistent: true });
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

function onPicked(e: Event) {
  try {
    setBannerMessage(null);
    const input = e.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;

    const MAX_FILES = 12;
    const slice = files.slice(0, MAX_FILES);
    if (files.length > slice.length) {
      setBannerMessage(`Only the first ${MAX_FILES} media items were queued.`);
    }

    for (const file of slice) {
      const localId = makeId();
      uploads.value.push({
        id: localId,
        mediaId: makeId(),
        file,
        name: file.name || 'media',
        mediaKind: null,
        targetDayDate: isJournalSession.value ? selectedDayDate.value : '',
        status: 'queued',
        progress: 0,
        error: null,
        attempts: 0,
        preparedOriginal: null,
        preparedThumb: null,
        originalPathname: null,
        thumbPathname: null,
        originalWidth: null,
        originalHeight: null,
        thumbWidth: null,
        thumbHeight: null,
        durationMs: null,
        posterTimeMs: null
      });
    }

    void nextTick(() => {
      uploadsAnchor.value?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    void runQueue();
  } catch (err: any) {
    setBannerMessage(err?.message ?? 'Could not queue files.');
  }
}

function postFormDataWithProgress<T>(url: string, formData: FormData, onProgress: (pct: number) => void) {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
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
          resolve((text ? JSON.parse(text) : null) as T);
        } catch {
          // Fall back to empty object so callers can produce a useful error.
          resolve({} as T);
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
        const err = new Error(String(msg)) as Error & { status?: number };
        err.status = xhr.status;
        reject(err);
      } catch {
        const err = new Error(raw || xhr.statusText || 'Upload failed') as Error & { status?: number };
        err.status = xhr.status;
        reject(err);
      }
    };
    xhr.onerror = () => reject(new Error('Network error'));
    xhr.ontimeout = () => reject(new Error('Timed out'));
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
  if (!unique.length) return;

  await Promise.all(unique.map(async (pathname) => {
    try {
      await $fetch(`/api/media/upload-session/${encodeURIComponent(token.value)}/blob/remove/${encodePathForApi(pathname)}`, {
        method: 'DELETE'
      });
    } catch {
      // Best-effort cleanup only.
    }
  }));
}

async function prepareOne(item: UploadItem) {
  item.status = 'preparing';
  item.error = null;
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
    item.preparedThumb = new File([prepared.previewFile], 'thumb.jpg', {
      type: 'image/jpeg',
      lastModified: Date.now()
    });
    item.originalWidth = prepared.originalWidth;
    item.originalHeight = prepared.originalHeight;
    item.thumbWidth = prepared.previewWidth;
    item.thumbHeight = prepared.previewHeight;
    item.durationMs = prepared.durationMs;
    item.posterTimeMs = prepared.posterTimeMs;
    item.status = 'ready';
  } catch (err: any) {
    item.status = 'failed';
    item.error = err?.message ?? 'Prepare failed';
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
  const uploader = useMultipartUpload(uploadBase, {
    concurrent: 1,
    maxRetry: 3,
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
    await cleanupUploadedPaths([originalPathname, thumbPathname, item.originalPathname, item.thumbPathname]);
    item.originalPathname = null;
    item.thumbPathname = null;
    throw err;
  } finally {
    stopOriginal();
    stopThumb();
  }
}

async function uploadOne(item: UploadItem) {
  const MAX_ATTEMPTS = 3;
  const url = `/api/media/upload-session/${encodeURIComponent(token.value)}/upload`;

  const original = item.preparedOriginal;
  const thumb = item.preparedThumb;
  if (!original || !thumb || !item.mediaKind) {
    item.status = 'failed';
    item.error = 'Not prepared';
    return;
  }

  item.status = 'uploading';
  item.error = null;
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
        const form = new FormData();
        if (isJournalSession.value) {
          form.append('dayDate', item.targetDayDate);
        }
        form.append('mediaKind', item.mediaKind);
        form.append('original', original, original.name);
        form.append('thumb', thumb, thumb.name);
        if (item.originalWidth && item.originalHeight) {
          form.append('originalWidth', String(item.originalWidth));
          form.append('originalHeight', String(item.originalHeight));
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

        res = await postFormDataWithProgress<{ ok: boolean; error?: string; dayDate?: string }>(url, form, (p) => (item.progress = p));
      }

      if (!res?.ok) {
        throw new Error(res?.error || 'Upload failed');
      }

      if (res.dayDate) {
        item.targetDayDate = res.dayDate;
      }
      item.status = 'done';
      item.progress = 100;
      item.error = null;
      return;
    } catch (err: any) {
      const status = err?.status as number | undefined;
      const message = err?.message ?? 'Upload failed';

      // Token invalid/expired should stop the batch immediately.
      if (status === 410 || String(message).toLowerCase().includes('expired')) {
        setBannerMessage(EXPIRED_LINK_BANNER, { persistent: true });
        item.status = 'failed';
        item.error = message;
        return;
      }

      if (attempt >= MAX_ATTEMPTS) {
        item.status = 'failed';
        item.error = message;
        return;
      }

      // Retry with exponential backoff + jitter for intermittent connections.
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
  queueRunning.value = true;
  try {
    setBannerMessage(null);

    while (true) {
      const queued = uploads.value.filter((u) => u.status === 'queued');
      if (queued.length > 0) {
        // Preflight all selected media first before uploading anything.
        await runWithConcurrency(queued, PREPARE_CONCURRENCY, async (item) => {
          await prepareOne(item);
        });

        const anyPrepFailed = queued.some((u) => u.status === 'failed');
        if (anyPrepFailed) {
          setBannerMessage('Some media could not be prepared. Fix failed items and retry; nothing was uploaded yet.', { persistent: true });
          return;
        }
      }

      const ready = uploads.value.filter((u) => u.status === 'ready');
      if (!ready.length) break;
      const uploadConcurrency = ready.some((item) => item.mediaKind === 'video') ? 1 : UPLOAD_CONCURRENCY;
      await runWithConcurrency(ready, uploadConcurrency, async (item) => {
        await uploadOne(item);
      });
      if (banner.value === EXPIRED_LINK_BANNER) return;
    }
  } finally {
    queueRunning.value = false;
  }
}

function retry(item: UploadItem) {
  if (item.status !== 'failed') return;
  item.error = null;
  item.progress = 0;
  item.attempts = 0;
  if (item.preparedOriginal && item.preparedThumb) {
    item.status = 'ready';
  } else {
    item.status = 'queued';
  }
  void runQueue();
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
const selectedDateLabel = computed(() => selectedDayDate.value ? formatLongDate(selectedDayDate.value) : '');
const storyDestinationLabel = computed(() => {
  const s = session.value;
  if (!s || s.scope !== 'story-event-draft') return '';
  const kind = s.targetKind === 'phase' ? 'Phase' : 'Memory';
  const title = s.targetTitle?.trim();
  return title ? `Uploading to ${kind}: ${title}` : `Uploading to ${kind}`;
});

watch(
  () => session.value,
  (value) => {
    if (!value) return;
    if (value.scope === 'journal') {
      selectedDayDate.value = value.dayDate;
    }
  },
  { immediate: true }
);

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
          {{ isJournalSession ? 'Journal upload' : 'Story upload' }} • Link expires at {{ expiresLabel }}
        </div>
      </div>

      <div class="mt-5">
        <div v-if="sessionPending" class="text-sm text-muted">Validating link…</div>

        <div v-else-if="sessionError" class="space-y-3">
          <div class="text-sm text-red-500">This upload link is expired or invalid.</div>
          <button class="px-3 py-2 rounded-md border border-default text-sm" type="button" @click="retrySessionLink">
            Retry
          </button>
        </div>

        <div v-else class="space-y-4">
          <div class="rounded-xl border border-default bg-muted/10 p-3 space-y-3">
            <div v-if="isJournalSession" class="space-y-1">
              <div class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Uploading to Journal</div>
              <div class="text-sm font-medium text-default">{{ selectedDateLabel }}</div>
            </div>
            <div v-else class="space-y-1">
              <div class="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Uploading to</div>
              <div class="text-sm font-medium text-default">{{ storyDestinationLabel }}</div>
            </div>

            <DatePopoverPicker
              v-if="session && isJournalSession"
              v-model="selectedDayDate"
              size="md"
              trigger-class="w-full"
              :max="journalMaxDayDate"
              aria-label="Select upload date"
            />
          </div>

          <p class="text-sm text-muted">
            Choose photos or videos and keep this tab open until uploads finish.
          </p>

          <p v-if="banner" class="text-sm text-amber-700 dark:text-amber-300">{{ banner }}</p>

          <div class="flex items-center gap-3">
            <input
              ref="picker"
              type="file"
              class="sr-only"
              :accept="MEDIA_UPLOAD_ACCEPT"
              multiple
              @change="onPicked"
            >
            <button
              class="px-4 py-2 rounded-lg bg-primary text-inverted text-sm font-medium disabled:opacity-60"
              type="button"
              :disabled="!!sessionError || sessionPending"
              @click="openPicker"
            >
              Choose media
            </button>
            <div v-if="queueRunning" class="text-xs font-medium text-primary">Uploading… keep this tab open</div>
          </div>

          <div ref="uploadsAnchor" />

          <div
            v-if="activeUploadCount > 0"
            class="rounded-xl border border-primary/25 bg-primary/10 p-3 text-sm text-default"
          >
            <div class="flex items-center gap-2 font-medium">
              <UIcon name="i-lucide-loader-2" class="h-4 w-4 animate-spin text-primary" />
              <span>Uploading {{ activeUploadCount }} {{ activeUploadCount === 1 ? 'item' : 'items' }}</span>
            </div>
            <div class="mt-1 text-xs text-muted">Keep this page open until every item says Done.</div>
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
                  <div class="mt-0.5 text-xs text-muted">
                    <span>{{ uploadStatusLabel(u) }}</span>
                    <span v-if="isJournalSession"> • {{ formatLongDate(u.targetDayDate) }}</span>
                    <span v-if="u.status === 'uploading' && u.attempts > 1"> • attempt {{ u.attempts }}/3</span>
                  </div>
                </div>
                <div class="flex h-7 w-7 shrink-0 items-center justify-center">
                  <UIcon
                    v-if="u.status === 'preparing' || u.status === 'uploading'"
                    name="i-lucide-loader-2"
                    class="h-4 w-4 animate-spin text-primary"
                  />
                  <UIcon
                    v-else-if="u.status === 'done'"
                    name="i-lucide-check-circle"
                    class="h-4 w-4 text-green-600 dark:text-green-400"
                  />
                  <button
                    v-else-if="u.status === 'failed'"
                    class="px-2 py-1 rounded-md border border-default text-xs"
                    type="button"
                    @click="retry(u)"
                  >
                    Retry
                  </button>
                </div>
              </div>

              <div class="mt-2">
                <div class="h-2 w-full rounded bg-muted/40 overflow-hidden">
                  <div :class="uploadProgressClass(u)" :style="{ width: uploadProgressWidth(u) }" />
                </div>
                <div class="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted">
                  <span>{{ uploadStatusLabel(u) }}</span>
                  <span>{{ u.status === 'preparing' ? 'Preparing' : `${u.progress}%` }}</span>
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
