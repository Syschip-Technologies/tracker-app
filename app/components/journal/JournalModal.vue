<script setup lang="ts">
import type { DayEntry, DayColor } from '../../../lib/domain/appData';
import { extForType, makeJpegThumbnail, normalizeOriginalImage, qrDataUrl } from '~~/app/utils/mediaClient';

const props = defineProps<{
  isOpen: boolean;
  dateKey: string;
  entry?: DayEntry;
}>();

const emit = defineEmits<{
  'update:isOpen': [value: boolean];
  close: [];
  save: [patch: Partial<DayEntry>];
}>();

// Local state for entry data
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

type UploadStatus = 'queued' | 'preparing' | 'uploading' | 'attaching' | 'done' | 'failed';

type UploadItem = {
  localId: string;
  mediaId: string;
  file: File;
  originalName: string;
  status: UploadStatus;
  error: string | null;
  progressOriginal: number;
  progressThumb: number;
  originalPathname: string | null;
  thumbPathname: string | null;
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

const uploadItems = ref<UploadItem[]>([]);
const uploadQueueRunning = ref(false);
const clearUploadTimers = new Map<string, ReturnType<typeof setTimeout>>();

const phoneSession = ref<PhoneSession | null>(null);
const phoneQr = ref<string | null>(null);
let phonePollTimer: ReturnType<typeof setInterval> | null = null;
let phoneLocalhostHintShown = false;

function normalizePhoneBaseUrl(base: string) {
  try {
    const url = new URL(base);
    if (url.hostname === '0.0.0.0') {
      url.hostname = '127.0.0.1';
    }
    return url.toString();
  } catch {
    return base;
  }
}

const desktopPicker = ref<HTMLInputElement | null>(null);

function scheduleUploadItemClear(localId: string, delayMs = 900) {
  const existing = clearUploadTimers.get(localId);
  if (existing) {
    clearTimeout(existing);
  }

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
  for (const timer of clearUploadTimers.values()) {
    clearTimeout(timer);
  }
  clearUploadTimers.clear();
}

const hasChanges = () => {
  const entry = props.entry;
  const baseText = entry?.text ?? '';
  const baseJournal = entry?.journalEntry ?? '';
  const baseColor = entry?.color ?? 'neutral';

  return (
    summary.value !== baseText ||
    journalEntry.value !== baseJournal ||
    color.value !== baseColor
  );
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
  color.value = (color.value === value ? 'neutral' : value);
};

// Local state for modal open/close
const open = computed({
  get: () => props.isOpen,
  set: (value) => {
    emit('update:isOpen', value);
  }
});

// Parse date for display
const dateInfo = computed(() => {
  const [year, month, day] = props.dateKey.split('-').map(v => parseInt(v, 10));
  const dateObj = new Date(year ?? 2024, (month ?? 1) - 1, day ?? 1);
  return {
    weekday: dateObj.toLocaleDateString('en-US', { weekday: 'long' }),
    monthName: dateObj.toLocaleDateString('en-US', { month: 'long' }),
    dayNum: day,
    year
  };
});

// Mood options mapped to journal design tokens (see main.css: --journal-*-bg/fg and --journal-*-badge)
const moodOptions: Array<{ value: DayColor; label: string }> = [
  { value: 'red', label: 'Challenging' },
  { value: 'yellow', label: 'Okay' },
  { value: 'green', label: 'Great' }
];

// Build class strings using Tailwind arbitrary values so Nuxt UI forwards them
const selectedClass = (v: DayColor) => {
  // Keep the same background on hover/focus/active to avoid Nuxt UI default white/neutral hover overlay in dark mode.
  // Use !important Tailwind utilities to ensure our bg overrides internal variant styles.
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
      'bg-[var(--journal-yellow-badge)] text-[var(--journal-yellow-fg)]',
      'hover:!bg-[var(--journal-yellow-badge)] focus:!bg-[var(--journal-yellow-badge)] active:!bg-[var(--journal-yellow-badge)]',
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
  if (v === 'neutral') {
    return 'text-[var(--journal-neutral-fg)] ring-1 ring-inset ring-[var(--journal-neutral-bg)] bg-transparent';
  }
  if (v === 'red') return 'text-[var(--journal-red-fg)] ring-1 ring-inset ring-[var(--journal-red-badge)] bg-transparent';
  if (v === 'yellow') return 'text-[var(--journal-yellow-fg)] ring-1 ring-inset ring-[var(--journal-yellow-badge)] bg-transparent';
  if (v === 'green') return 'text-[var(--journal-green-fg)] ring-1 ring-inset ring-[var(--journal-green-badge)] bg-transparent';
  return '';
};

// Sync local state whenever entry, date, or open state changes
watch(
  [() => props.entry, () => props.dateKey, () => props.isOpen],
  ([entry, _dateKey, openNow]) => {
    if (!openNow) return;

    const entryText = entry?.text ?? '';
    if (entryText !== summary.value) {
      summary.value = entryText;
    }

    const entryJournal = entry?.journalEntry ?? '';
    if (entryJournal !== journalEntry.value) {
      journalEntry.value = entryJournal;
    }

    const entryColor = entry?.color ?? 'neutral';
    if (entryColor !== color.value) {
      color.value = entryColor;
    }
  },
  { immediate: true }
);

async function refreshMedia(opts: { silent?: boolean } = {}) {
  if (!props.isOpen) return;
  const silent = !!opts.silent;
  if (!silent) {
    mediaLoading.value = true;
    mediaError.value = null;
  }
  try {
    const res = await $fetch<{ items: DayMediaItem[] }>(`/api/day/${props.dateKey}/media`);
    mediaItems.value = res.items ?? [];
  } catch (err: any) {
    if (!silent) {
      mediaError.value = err?.statusMessage ?? err?.message ?? 'Failed to load photos';
    }
  } finally {
    if (!silent) {
      mediaLoading.value = false;
    }
  }
}

watch(
  [() => props.isOpen, () => props.dateKey],
  async ([openNow]) => {
    if (!openNow) return;
    await refreshMedia();
  }
);

function openDesktopPicker() {
  if (!canUpload.value) return;
  desktopPicker.value?.click();
}

function enqueueDesktopFiles(files: File[]) {
  const MAX_FILES = 12;
  const slice = files.slice(0, MAX_FILES);
  if (files.length > slice.length) {
    toast.add({ title: `Only the first ${MAX_FILES} photos were queued` });
  }

  for (const file of slice) {
    uploadItems.value.push({
      localId: crypto.randomUUID(),
      mediaId: crypto.randomUUID(),
      file,
      originalName: file.name,
      status: 'queued',
      error: null,
      progressOriginal: 0,
      progressThumb: 0,
      originalPathname: null,
      thumbPathname: null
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

async function uploadOne(item: UploadItem) {
  const userId = authUserId.value;
  if (!userId) {
    item.status = 'failed';
    item.error = 'Uploads are unavailable';
    return;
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

    const prefix = `users/${userId}/media/${item.mediaId}`;
    const uploader = useMultipartUpload('/api/media/blob', { concurrent: 2, maxRetry: 3, prefix });

    const originalExt = extForType(originalNormalized.type || 'image/jpeg');
    const originalForUpload = new File([originalNormalized], `original.${originalExt}`, {
      type: originalNormalized.type || 'image/jpeg',
      lastModified: originalNormalized.lastModified
    });

    const thumbForUpload = new File([thumbFile], 'thumb.jpg', { type: 'image/jpeg', lastModified: Date.now() });

    item.status = 'uploading';
    const originalUpload = uploader(originalForUpload);
    const thumbUpload = uploader(thumbForUpload);

    const stopOriginal = watch(originalUpload.progress, (p) => (item.progressOriginal = Math.round(p)));
    const stopThumb = watch(thumbUpload.progress, (p) => (item.progressThumb = Math.round(p)));

    const [originalRes, thumbRes] = await Promise.all([originalUpload.completed, thumbUpload.completed]);
    stopOriginal();
    stopThumb();

    if (!originalRes?.pathname || !thumbRes?.pathname) {
      throw new Error('Upload failed');
    }

    item.originalPathname = originalRes.pathname;
    item.thumbPathname = thumbRes.pathname;

    item.status = 'attaching';
    const res = await $fetch<{ items: DayMediaItem[] }>(`/api/day/${props.dateKey}/media`, {
      method: 'POST',
      body: {
        mediaId: item.mediaId,
        originalPathname: item.originalPathname,
        thumbPathname: item.thumbPathname
      }
    });

    mediaItems.value = res.items ?? [];
    item.status = 'done';
    scheduleUploadItemClear(item.localId);
    toast.add({ title: 'Photo uploaded' });
  } catch (err: any) {
    item.status = 'failed';
    item.error = err?.statusMessage ?? err?.message ?? 'Upload failed';
  }
}

async function runUploadQueue() {
  if (uploadQueueRunning.value) return;
  uploadQueueRunning.value = true;
  try {
    for (const item of uploadItems.value) {
      if (item.status !== 'queued') continue;
      await uploadOne(item);
    }
  } finally {
    uploadQueueRunning.value = false;
  }
}

function retryUpload(item: UploadItem) {
  if (item.status !== 'failed') return;
  item.status = 'queued';
  item.error = null;
  void runUploadQueue();
}

async function removeMedia(id: string) {
  try {
    await $fetch(`/api/day/${props.dateKey}/media/${id}`, { method: 'DELETE' });
    await refreshMedia();
    toast.add({ title: 'Photo removed' });
  } catch (err: any) {
    toast.add({ title: 'Failed to remove photo', description: err?.statusMessage ?? err?.message ?? '' });
  }
}

async function startPhoneUpload() {
  if (!canUpload.value) return;
  try {
    const res = await $fetch<{ token: string; uploadUrl: string; expiresAt: number }>('/api/media/upload-session', {
      method: 'POST',
      body: { dayDate: props.dateKey }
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
          title: 'Tip: localhost won’t work on your phone',
          description: 'Open the app via your LAN IP (same port) or set NUXT_PUBLIC_PHONE_UPLOAD_BASE_URL.'
        });
      }
    }

    const base = normalizePhoneBaseUrl(configuredBase || window.location.origin);

    const abs = new URL(res.uploadUrl, base).toString();
    phoneSession.value = { token: res.token, uploadUrl: res.uploadUrl, expiresAt: res.expiresAt, absoluteUrl: abs };
    phoneQr.value = null;
    try {
      phoneQr.value = await qrDataUrl(abs, { width: 256 });
    } catch (err: any) {
      toast.add({ title: 'QR code unavailable', description: err?.message ?? '' });
    }

    if (phonePollTimer) clearInterval(phonePollTimer);
    phonePollTimer = setInterval(() => {
      const s = phoneSession.value;
      if (!s || !props.isOpen) return;
      if (Date.now() >= s.expiresAt) return;
      void refreshMedia({ silent: true });
    }, 3000);
  } catch (err: any) {
    toast.add({ title: 'Failed to create phone upload link', description: err?.statusMessage ?? err?.message ?? '' });
  }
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

const handleClose = () => {
  emitSaveIfChanged();
  emit('update:isOpen', false);
  emit('close');
};

function openOriginal(url: string) {
  if (!import.meta.client) return;
  window.open(url, '_blank');
}

watch(
  () => props.isOpen,
  (isOpen, wasOpen) => {
    if (isOpen) {
      suppressCloseSave.value = false;
      return;
    }

    if (wasOpen && !suppressCloseSave.value) {
      emitSaveIfChanged();
    }

    suppressCloseSave.value = false;

    if (phonePollTimer) {
      clearInterval(phonePollTimer);
      phonePollTimer = null;
    }

    clearAllUploadItemTimers();
  }
);
</script>

<template>
  <UModal
    v-model:open="open"
    title="Journal entry"
    description="Edit the day's summary, mood, and photos."
    :close="false"
    :ui="{ header: 'sr-only', content: 'p-0 overflow-hidden', body: 'p-0' }"
  >
    <template #body>
      <div
        class="w-full max-h-[85vh] overflow-y-auto pr-2 rounded-[calc(var(--ui-radius)-1px)] bg-default"
        style="scrollbar-gutter: stable"
      >
        <!-- Date Preview Section -->
        <div class="pb-4 border-b border-default">
          <div class="flex items-center gap-4">
            <div class="flex items-center justify-center w-16 h-16 rounded-full bg-primary text-white text-2xl font-bold">
              {{ dateInfo.dayNum }}
            </div>
            <div>
              <h3 class="text-xl font-semibold text-default">{{ dateInfo.weekday }}</h3>
              <p class="text-sm text-muted">{{ dateInfo.monthName }} {{ dateInfo.dayNum }}, {{ dateInfo.year }}</p>
            </div>
          </div>
        </div>

        <!-- Mood Selector -->
        <div class="py-4 border-b border-default">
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

        <!-- Photos -->
        <div class="py-4 border-b border-default space-y-3">
          <div class="flex items-center justify-between">
            <label class="block text-sm font-medium text-default">Photos</label>
            <div class="flex gap-2">
              <UButton size="xs" color="neutral" variant="soft" :disabled="!canUpload" @click="openDesktopPicker">
                Upload from computer
              </UButton>
              <UButton size="xs" color="neutral" variant="soft" :disabled="!canUpload" @click="startPhoneUpload">
                Upload from phone
              </UButton>
            </div>
          </div>

          <input ref="desktopPicker" type="file" class="hidden" accept="image/*" multiple @change="onDesktopFilesPicked">

          <div v-if="!canUpload" class="text-xs text-muted">
            Uploads are disabled in demo mode.
          </div>

          <div v-if="mediaLoading" class="text-sm text-muted">Loading photos…</div>
          <div v-else-if="mediaError" class="text-sm text-red-500">{{ mediaError }}</div>
          <div v-else-if="mediaItems.length === 0" class="text-sm text-muted">No photos yet.</div>
          <div v-else class="grid grid-cols-3 gap-2">
            <div v-for="m in mediaItems" :key="m.id" class="group relative">
              <button
                type="button"
                class="w-full aspect-square overflow-hidden rounded-lg border border-default bg-muted/20"
                @click="openOriginal(m.originalUrl)"
              >
                <img :src="m.thumbUrl" alt="" class="w-full h-full object-cover" loading="lazy">
              </button>
              <button
                type="button"
                class="absolute top-1 right-1 hidden group-hover:block text-xs px-2 py-1 rounded bg-black/70 text-white"
                @click.stop="removeMedia(m.id)"
              >
                Remove
              </button>
            </div>
          </div>

          <div v-if="uploadItems.length > 0" class="space-y-2">
            <div v-for="u in uploadItems" :key="u.localId" class="p-2 rounded-lg border border-default">
              <div class="flex items-center justify-between gap-3">
                <div class="min-w-0">
                  <div class="text-sm text-default truncate">{{ u.originalName }}</div>
                  <div class="text-xs text-muted">
                    <span v-if="u.status === 'queued'">Queued</span>
                    <span v-else-if="u.status === 'preparing'">Preparing…</span>
                    <span v-else-if="u.status === 'uploading'">Uploading…</span>
                    <span v-else-if="u.status === 'attaching'">Saving…</span>
                    <span v-else-if="u.status === 'done'">Done</span>
                    <span v-else>Failed</span>
                  </div>
                </div>
                <div class="flex items-center gap-2">
                  <UButton v-if="u.status === 'failed'" size="xs" color="neutral" variant="soft" @click="retryUpload(u)">
                    Retry
                  </UButton>
                </div>
              </div>

              <div v-if="u.status === 'uploading' || u.status === 'attaching' || u.status === 'done'" class="mt-2 space-y-1">
                <UProgress :value="Math.round((u.progressOriginal + u.progressThumb) / 2)" />
              </div>
              <div v-if="u.error" class="mt-2 text-xs text-red-500">{{ u.error }}</div>
            </div>
          </div>

          <div v-if="phoneSession" class="p-3 rounded-lg border border-default bg-muted/10">
            <div class="text-sm font-medium text-default">Phone upload link</div>
            <div class="text-xs text-muted">
              Expires at {{ new Date(phoneSession.expiresAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) }}
            </div>
            <div class="mt-3 flex gap-3 items-start">
              <img v-if="phoneQr" :src="phoneQr" alt="QR code" class="w-28 h-28 rounded bg-white p-1">
              <div class="flex-1 space-y-2">
                <UInput :model-value="phoneSession.absoluteUrl" readonly size="sm" />
                <div class="flex gap-2">
                  <UButton size="xs" color="neutral" variant="soft" @click="copyPhoneLink">Copy link</UButton>
                  <UButton size="xs" color="neutral" variant="soft" :to="phoneSession.absoluteUrl" target="_blank">
                    Open
                  </UButton>
                </div>
                <div class="text-xs text-muted">Desktop updates automatically while this modal stays open.</div>
              </div>
            </div>
          </div>
        </div>

        <!-- Content Section -->
        <div class="pt-4 space-y-4">
          <!-- Day Summary -->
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

          <!-- Journal Entry -->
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

        <div class="flex justify-end px-4 py-3 border-t border-default bg-default">
          <UButton color="primary" @click="handleClose">
            Done
          </UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>
