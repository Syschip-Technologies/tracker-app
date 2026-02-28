<script setup lang="ts">
import { z } from 'zod';
import { extForType, makeJpegThumbnail, normalizeOriginalImage } from '~~/app/utils/mediaClient';
import { dateKeySchema } from '~~/lib/domain/appData';
import {
  getMilestoneEventCategoryMeta,
  milestoneEventCategoryMeta,
  type MilestoneEvent,
  type MilestoneEventCategory,
  type MilestoneEventMediaItem,
  type MilestonePhase
} from '~~/lib/domain/milestones';

const MAX_FILES_PER_BATCH = 12;
const MAX_UPLOAD_ATTEMPTS = 3;
const UPLOAD_RETRY_BASE_DELAY_MS = 450;

const props = defineProps<{
  open: boolean;
  mode: 'create' | 'edit';
  event?: MilestoneEvent | null;
  phases: MilestonePhase[];
  defaultDate?: string | null;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  save: [payload: {
    id?: string;
    create?: {
      title: string;
      eventDate: string;
      category: MilestoneEventCategory;
      colorKey: string;
      description: string | null;
      phaseId: string | null;
    };
    patch?: {
      title?: string;
      eventDate?: string;
      category?: MilestoneEventCategory;
      colorKey?: string;
      description?: string | null;
      phaseId?: string | null;
    };
  }];
  delete: [id: string];
}>();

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

const open = computed({
  get: () => props.open,
  set: (value) => emit('update:open', value)
});

const toast = useToast();
const supabaseUser = useSupabaseUser();

const authUserId = computed<string | null>(() => {
  const user = supabaseUser.value as any;
  const id = (user?.sub ?? user?.id ?? null) as string | null;
  return typeof id === 'string' && id.length > 0 ? id : null;
});

const title = ref('');
const eventDate = ref('');
const category = ref<MilestoneEventCategory>('none');
const description = ref<string>('');
const phaseId = ref<string | null>(null);
const didAttemptSubmit = ref(false);
const error = ref<string | null>(null);
const desktopPicker = ref<HTMLInputElement | null>(null);
const mediaItems = ref<MilestoneEventMediaItem[]>([]);
const mediaLoading = ref(false);
const mediaError = ref<string | null>(null);
const uploadItems = ref<UploadItem[]>([]);
const uploadQueueRunning = ref(false);
const nextQueueOrder = ref(1);
const libraryOpen = ref(false);
const libraryLoading = ref(false);
const libraryItems = ref<MilestoneEventMediaItem[]>([]);
const libraryError = ref<string | null>(null);
const attachingLibraryIds = ref<string[]>([]);

const currentEventId = computed(() => (props.mode === 'edit' ? (props.event?.id ?? null) : null));
const canManagePhotos = computed(() => !!currentEventId.value && !!authUserId.value);

const categoryOptions = [
  { label: `${milestoneEventCategoryMeta.career.emoji} ${milestoneEventCategoryMeta.career.label}`, value: 'career' },
  { label: `${milestoneEventCategoryMeta.relationship.emoji} ${milestoneEventCategoryMeta.relationship.label}`, value: 'relationship' },
  { label: `${milestoneEventCategoryMeta.health.emoji} ${milestoneEventCategoryMeta.health.label}`, value: 'health' },
  { label: `${milestoneEventCategoryMeta.milestone.emoji} ${milestoneEventCategoryMeta.milestone.label}`, value: 'milestone' },
  { label: `${milestoneEventCategoryMeta.none.emoji} ${milestoneEventCategoryMeta.none.label}`, value: 'none' }
] satisfies Array<{ label: string; value: MilestoneEventCategory }>;

const phaseOptions = computed(() => {
  const items = (props.phases || []).map((p) => ({ label: p.title, value: p.id }));
  return [{ label: 'None', value: null as any }, ...items];
});

const schema = z.object({
  title: z.string().min(1).max(120),
  eventDate: dateKeySchema
});

const titleInvalid = computed(() => didAttemptSubmit.value && title.value.trim().length === 0);
const dateInvalid = computed(() => didAttemptSubmit.value && !dateKeySchema.safeParse(eventDate.value).success);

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
    return acc + Math.max(0, Math.round((item.progressOriginal + item.progressThumb) / 2));
  }, 0);
  return Math.min(100, Math.round(sum / total));
});

const uploadSummaryText = computed(() => {
  const counters = uploadCounters.value;
  return `${counters.done}/${counters.total} done${counters.failed ? `, ${counters.failed} failed` : ''}${counters.active ? `, ${counters.active} active` : ''}`;
});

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

async function refreshMedia() {
  const eventId = currentEventId.value;
  if (!eventId || !props.open) {
    mediaItems.value = [];
    return;
  }

  mediaLoading.value = true;
  mediaError.value = null;
  try {
    const res = await $fetch<{ items: MilestoneEventMediaItem[] }>(`/api/milestones/events/${eventId}/media`);
    mediaItems.value = res.items ?? [];
  } catch (err: any) {
    mediaError.value = err?.statusMessage ?? err?.message ?? 'Failed to load photos';
  } finally {
    mediaLoading.value = false;
  }
}

async function refreshLibrary() {
  if (!libraryOpen.value || !props.open || !authUserId.value) return;
  libraryLoading.value = true;
  libraryError.value = null;
  try {
    const res = await $fetch<{ items: MilestoneEventMediaItem[] }>('/api/media/library', {
      query: { source: 'journal', limit: 48 }
    });
    libraryItems.value = res.items ?? [];
  } catch (err: any) {
    libraryError.value = err?.statusMessage ?? err?.message ?? 'Failed to load journal photos';
  } finally {
    libraryLoading.value = false;
  }
}

watch(
  () => [props.open, props.mode, props.event?.id, props.defaultDate] as const,
  async ([isOpen]) => {
    if (!isOpen) return;
    didAttemptSubmit.value = false;
    error.value = null;
    mediaError.value = null;
    libraryError.value = null;
    libraryOpen.value = false;
    uploadItems.value = [];
    nextQueueOrder.value = 1;

    if (props.mode === 'edit' && props.event) {
      title.value = props.event.title;
      eventDate.value = props.event.eventDate;
      category.value = props.event.category ?? 'none';
      description.value = props.event.description ?? '';
      phaseId.value = props.event.phaseId ?? null;
      await refreshMedia();
      return;
    }

    title.value = '';
    eventDate.value = props.defaultDate ?? '';
    category.value = 'none';
    description.value = '';
    phaseId.value = null;
    mediaItems.value = [];
  },
  { immediate: true }
);

watch(
  () => libraryOpen.value,
  (isOpen) => {
    if (isOpen) {
      void refreshLibrary();
    }
  }
);

const handleSave = () => {
  didAttemptSubmit.value = true;
  error.value = null;

  const parsed = schema.safeParse({
    title: title.value.trim(),
    eventDate: eventDate.value
  });
  if (!parsed.success) {
    error.value = parsed.error.issues[0]?.message ?? 'Invalid values';
    return;
  }

  const categoryMeta = getMilestoneEventCategoryMeta(category.value);
  const payload = {
    title: parsed.data.title,
    eventDate: parsed.data.eventDate,
    category: category.value,
    colorKey: categoryMeta.colorKey,
    description: description.value.trim() ? description.value.trim() : null,
    phaseId: phaseId.value ?? null
  };

  if (props.mode === 'edit' && props.event) {
    emit('save', { id: props.event.id, patch: payload });
  } else {
    emit('save', { create: payload });
  }

  emit('update:open', false);
};

const handleDelete = () => {
  if (!props.event) return;
  if (!confirm('Delete this event?')) return;
  emit('delete', props.event.id);
  emit('update:open', false);
};

function openDesktopPicker() {
  if (!canManagePhotos.value) return;
  const picker = desktopPicker.value;
  if (!picker) return;

  const maybeShowPicker = (picker as HTMLInputElement & { showPicker?: () => void }).showPicker;
  if (typeof maybeShowPicker === 'function') {
    try {
      maybeShowPicker.call(picker);
      return;
    } catch {
      // Fall back to click when showPicker is unavailable.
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
  if (!files.length || !canManagePhotos.value) return;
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
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

async function cleanupUploadedPaths(pathnames: Array<string | null | undefined>) {
  const unique = Array.from(new Set(pathnames.filter((pathname): pathname is string => !!pathname)));
  if (!unique.length) return;

  await Promise.all(unique.map(async (pathname) => {
    try {
      await $fetch(`/api/media/blob/remove/${encodePathForApi(pathname)}`, { method: 'DELETE' });
    } catch {
      // Best-effort cleanup only.
    }
  }));
}

async function prepareUploadItem(item: UploadItem) {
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
  const eventId = currentEventId.value;
  const userId = authUserId.value;
  if (!eventId || !userId) {
    throw new Error('Save the event before attaching photos');
  }
  if (!item.preparedOriginal || !item.preparedThumb) {
    throw new Error('Upload item is not prepared');
  }

  const prefix = `users/${userId}/media/${item.mediaId}`;
  const uploader = useMultipartUpload('/api/media/blob', { concurrent: 2, maxRetry: 3, prefix });

  item.status = 'uploading';
  const originalUpload = uploader(item.preparedOriginal);
  const thumbUpload = uploader(item.preparedThumb);
  const stopOriginal = watch(originalUpload.progress, (progress) => { item.progressOriginal = Math.round(progress); });
  const stopThumb = watch(thumbUpload.progress, (progress) => { item.progressThumb = Math.round(progress); });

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

    const res = await $fetch<{ items: MilestoneEventMediaItem[] }>(`/api/milestones/events/${eventId}/media`, {
      method: 'POST',
      body: {
        mediaId: item.mediaId,
        originalPathname,
        thumbPathname,
        originalFilename: item.originalName
      }
    });

    mediaItems.value = res.items ?? [];
    item.progressOriginal = 100;
    item.progressThumb = 100;
    item.status = 'done';
    item.error = null;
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

    const readyItems = uploadItems.value
      .filter((item) => item.status === 'ready')
      .sort((a, b) => a.queueOrder - b.queueOrder);
    for (const item of readyItems) {
      await uploadWithRetry(item);
    }

    if (uploadCounters.value.done > 0) {
      toast.add({ title: `Attached ${uploadCounters.value.done} photo${uploadCounters.value.done === 1 ? '' : 's'}` });
    }
  } finally {
    uploadQueueRunning.value = false;
  }
}

function retryUpload(item: UploadItem) {
  if (item.status !== 'failed') return;
  item.error = null;
  item.attemptCount = 0;
  item.status = item.preparedOriginal && item.preparedThumb ? 'ready' : 'queued';
  void runUploadQueue();
}

function retryFailedUploads() {
  let hasFailed = false;
  for (const item of uploadItems.value) {
    if (item.status !== 'failed') continue;
    hasFailed = true;
    item.error = null;
    item.attemptCount = 0;
    item.status = item.preparedOriginal && item.preparedThumb ? 'ready' : 'queued';
  }
  if (hasFailed) {
    void runUploadQueue();
  }
}

function dismissCompletedUploads() {
  uploadItems.value = uploadItems.value.filter((item) => item.status !== 'done');
}

async function removeMedia(mediaId: string) {
  const eventId = currentEventId.value;
  if (!eventId) return;

  const previous = mediaItems.value;
  mediaItems.value = previous.filter((item) => item.id !== mediaId);
  mediaError.value = null;

  try {
    await $fetch(`/api/milestones/events/${eventId}/media/${mediaId}`, { method: 'DELETE' });
  } catch (err: any) {
    mediaItems.value = previous;
    mediaError.value = err?.statusMessage ?? err?.message ?? 'Failed to remove photo';
  }
}

async function attachLibraryMedia(item: MilestoneEventMediaItem) {
  const eventId = currentEventId.value;
  if (!eventId) return;

  attachingLibraryIds.value = [...attachingLibraryIds.value, item.id];
  libraryError.value = null;
  try {
    const res = await $fetch<{ items: MilestoneEventMediaItem[] }>(`/api/milestones/events/${eventId}/media`, {
      method: 'POST',
      body: { mediaId: item.id }
    });
    mediaItems.value = res.items ?? [];
    toast.add({ title: 'Photo attached' });
  } catch (err: any) {
    libraryError.value = err?.statusMessage ?? err?.message ?? 'Failed to attach photo';
  } finally {
    attachingLibraryIds.value = attachingLibraryIds.value.filter((id) => id !== item.id);
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="mode === 'edit' ? 'Edit Event' : 'New Event'"
    description="Edit the event details and attached photos."
  >
    <template #content>
      <UCard class="w-full max-w-3xl">
        <template #header>
          <div class="flex items-center justify-between">
            <h3 class="text-base font-semibold tracking-tight">{{ mode === 'edit' ? 'Edit Event' : 'New Event' }}</h3>
            <UButton icon="i-lucide-x" variant="ghost" color="neutral" size="sm" @click="open = false" />
          </div>
        </template>

        <div class="space-y-5">
          <input
            ref="desktopPicker"
            type="file"
            accept="image/*"
            multiple
            tabindex="-1"
            aria-hidden="true"
            class="absolute pointer-events-none h-px w-px opacity-0"
            @change="onDesktopFilesPicked"
          >

          <div class="space-y-2">
            <div class="text-sm font-medium text-default">Title</div>
            <UInput v-model="title" :ui="titleInvalid ? { base: 'ring-2 ring-error' } : undefined" />
          </div>

          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div class="space-y-2">
              <div class="text-sm font-medium text-default">Date</div>
              <DatePopoverPicker
                v-model="eventDate"
                size="md"
                trigger-class="w-full"
                :invalid="dateInvalid"
                aria-label="Select date"
              />
            </div>
            <div class="space-y-2">
              <div class="text-sm font-medium text-default">Category</div>
              <USelect v-model="category" :items="categoryOptions" value-key="value" label-key="label" class="w-full" />
            </div>
          </div>

          <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div class="space-y-2">
              <div class="text-sm font-medium text-default">Phase (optional)</div>
              <USelect v-model="phaseId" :items="phaseOptions" value-key="value" label-key="label" class="w-full" />
            </div>
            <div class="rounded-xl border border-default/70 bg-muted/20 p-3">
              <div class="text-xs font-semibold uppercase tracking-[0.08em] text-muted">Rendered label</div>
              <div class="mt-2 inline-flex max-w-full items-center rounded-full border border-default/70 bg-default/90 px-3 py-1 text-sm font-medium text-default">
                {{ getMilestoneEventCategoryMeta(category).emoji }} {{ title.trim() || 'Untitled event' }}
              </div>
            </div>
          </div>

          <div class="space-y-2">
            <div class="text-sm font-medium text-default">Description</div>
            <UTextarea v-model="description" :rows="4" placeholder="Optional" />
          </div>

          <div class="space-y-3 rounded-2xl border border-default/70 bg-muted/15 p-4">
            <div class="flex items-center justify-between gap-3">
              <div>
                <div class="text-sm font-medium text-default">Photos</div>
                <div class="text-xs text-muted">Upload new photos or attach existing journal photos.</div>
              </div>
              <div class="flex items-center gap-2">
                <UButton size="sm" color="neutral" variant="soft" :disabled="!canManagePhotos" @click="libraryOpen = !libraryOpen">
                  {{ libraryOpen ? 'Hide journal library' : 'Add from journal' }}
                </UButton>
                <UButton size="sm" color="primary" variant="soft" :disabled="!canManagePhotos" @click="openDesktopPicker">
                  Add photos
                </UButton>
              </div>
            </div>

            <div v-if="!currentEventId" class="rounded-xl border border-dashed border-default px-3 py-2 text-sm text-muted">
              Save the event first to attach photos.
            </div>

            <div v-if="!authUserId && currentEventId" class="rounded-xl border border-dashed border-default px-3 py-2 text-sm text-muted">
              Media attachments are unavailable without an authenticated user session.
            </div>

            <div v-if="uploadItems.length > 0" class="space-y-3 rounded-xl border border-default p-3">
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

              <div class="space-y-2">
                <div v-for="item in uploadItems" :key="item.localId" class="rounded-lg border border-default p-2.5 bg-default/80">
                  <div class="flex items-center justify-between gap-3">
                    <div class="min-w-0">
                      <div class="truncate text-sm text-default">{{ item.originalName }}</div>
                      <div class="text-xs text-muted">{{ uploadStatusLabel(item) }}</div>
                    </div>
                    <UBadge :color="uploadStatusColor(item)" variant="soft">{{ item.status }}</UBadge>
                  </div>

                  <div v-if="item.status !== 'queued' && item.status !== 'preparing'" class="mt-2">
                    <UProgress :value="Math.round((item.progressOriginal + item.progressThumb) / 2)" />
                  </div>

                  <div v-if="item.error" class="mt-2 text-xs text-error">{{ item.error }}</div>
                  <div v-if="item.status === 'failed'" class="mt-2">
                    <UButton size="xs" color="neutral" variant="soft" icon="i-lucide-refresh-cw" @click="retryUpload(item)">
                      Retry
                    </UButton>
                  </div>
                </div>
              </div>
            </div>

            <div v-if="libraryOpen && currentEventId" class="space-y-3 rounded-xl border border-default p-3">
              <div class="flex items-center justify-between gap-3">
                <div>
                  <div class="text-sm font-medium text-default">Journal library</div>
                  <div class="text-xs text-muted">Most recent journal photos already stored for this account.</div>
                </div>
                <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-refresh-cw" :loading="libraryLoading" @click="refreshLibrary">
                  Refresh
                </UButton>
              </div>

              <div v-if="libraryError" class="text-sm text-error">{{ libraryError }}</div>
              <div v-else-if="libraryLoading" class="text-sm text-muted">Loading journal photos…</div>
              <div v-else-if="libraryItems.length === 0" class="text-sm text-muted">No journal photos available yet.</div>
              <div v-else class="grid grid-cols-3 gap-2 sm:grid-cols-4">
                <div v-for="item in libraryItems" :key="item.id" class="space-y-2 rounded-xl border border-default p-2">
                  <img
                    :src="withCacheVersion(item.thumbUrl, item.createdAt)"
                    alt=""
                    class="aspect-square w-full rounded-lg object-cover"
                    loading="lazy"
                    decoding="async"
                  >
                  <UButton
                    size="xs"
                    color="neutral"
                    variant="soft"
                    class="w-full justify-center"
                    :loading="attachingLibraryIds.includes(item.id)"
                    @click="attachLibraryMedia(item)"
                  >
                    Attach
                  </UButton>
                </div>
              </div>
            </div>

            <div>
              <div class="mb-2 text-sm font-medium text-default">Attached photos</div>
              <div v-if="mediaLoading" class="text-sm text-muted">Loading photos…</div>
              <div v-else-if="mediaError" class="text-sm text-error">{{ mediaError }}</div>
              <div v-else-if="mediaItems.length === 0" class="text-sm text-muted">No photos attached.</div>
              <div v-else class="grid grid-cols-3 gap-2 sm:grid-cols-4">
                <div v-for="item in mediaItems" :key="item.id" class="group relative overflow-hidden rounded-xl border border-default bg-default">
                  <a :href="withCacheVersion(item.originalUrl, item.createdAt)" target="_blank" rel="noreferrer">
                    <img
                      :src="withCacheVersion(item.thumbUrl, item.createdAt)"
                      alt=""
                      class="aspect-square w-full object-cover"
                      loading="lazy"
                      decoding="async"
                    >
                  </a>
                  <button
                    type="button"
                    class="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white"
                    :disabled="!currentEventId"
                    @click.prevent="removeMedia(item.id)"
                  >
                    <UIcon name="i-lucide-x" class="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <UAlert v-if="error" color="error" variant="soft" :title="error" />
        </div>

        <template #footer>
          <div class="flex items-center justify-between">
            <UButton
              v-if="mode === 'edit'"
              color="error"
              variant="ghost"
              @click="handleDelete"
            >
              Delete
            </UButton>
            <div v-else />
            <div class="flex items-center gap-2">
              <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
              <UButton color="primary" variant="solid" @click="handleSave">
                {{ mode === 'edit' ? 'Save' : 'Create' }}
              </UButton>
            </div>
          </div>
        </template>
      </UCard>
    </template>
  </UModal>
</template>
