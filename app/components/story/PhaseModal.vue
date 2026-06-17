<script setup lang="ts">
import { z } from 'zod';
import type { StoryEventMediaItem, StoryPhase } from '~~/lib/domain/story';
import { dateKeySchema } from '~~/lib/domain/appData';
import { evaluateStoryPhaseRules } from '~~/lib/domain/storyPhaseRules';
import type { MediaKind } from '~~/lib/domain/media';
import { MEDIA_UPLOAD_ACCEPT, qrDataUrl } from '~~/app/utils/mediaClient';

type DraftMediaFile = {
  id: string;
  file: File;
  mediaKind: MediaKind;
  previewUrl: string;
};

type PhoneSession = {
  token: string;
  uploadUrl: string;
  absoluteUrl: string;
  expiresAt: number;
};

const props = defineProps<{
  open: boolean;
  mode: 'create' | 'edit';
  phase?: StoryPhase | null;
  defaultStartDate?: string | null;
  phases: StoryPhase[];
  saving?: boolean;
  submitError?: string | null;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  save: [payload: {
    id?: string;
    create?: { title: string; startDate: string; endDate: string | null; colorKey: string; description: string | null };
    patch?: { title?: string; startDate?: string; endDate?: string | null; colorKey?: string; description?: string | null };
    addMediaFiles?: File[];
    phoneDraftId?: string | null;
    removeMediaIds?: string[];
  }];
  delete: [id: string];
}>();

const open = computed({
  get: () => props.open,
  set: (value) => emit('update:open', value)
});
const { weekStartsOn } = useUserPreferences();

const title = ref('');
const startDate = ref('');
const endDate = ref<string>('');
const isOngoing = ref(false);
const colorKey = ref('violet');
const description = ref<string>('');
const didAttemptSubmit = ref(false);
const error = ref<string | null>(null);
const lastAutoEndDate = ref<string | null>(null);
let isApplyingAutoEndDate = false;
const draftFiles = ref<DraftMediaFile[]>([]);
const removeMediaIds = ref<string[]>([]);
const uploadInputEl = ref<HTMLInputElement | null>(null);
const toast = useToast();
const phoneDraftId = ref<string | null>(null);
const phoneDraftMedia = ref<StoryEventMediaItem[]>([]);
const phoneSession = ref<PhoneSession | null>(null);
const phoneQr = ref<string | null>(null);
const phoneDialogOpen = ref(false);
const phoneSessionCreating = ref(false);
const phoneNowTick = ref(Date.now());
const completedSave = ref(false);
let phonePollTimer: ReturnType<typeof setInterval> | null = null;
let phoneLocalhostHintShown = false;

onBeforeUnmount(() => {
  clearDraftFiles();
  stopPhonePolling();
});

const categoryOptions = [
  { label: 'Work', value: 'blue' },
  { label: 'Relationships', value: 'rose' },
  { label: 'Health', value: 'emerald' },
  { label: 'Home', value: 'amber' },
  { label: 'Learning', value: 'violet' }
];

const dropdownContent = { align: 'start' as const, style: { width: 'var(--reka-combobox-trigger-width)', minWidth: 'var(--reka-combobox-trigger-width)' } };
const phaseCategoryColor = (value: string) => `var(--story-phase-${value}-500)`;
const existingMedia = computed(() => props.phase?.media ?? []);
const visibleExistingMedia = computed(() => existingMedia.value.filter((item) => !mediaMarkedForRemoval(item.id)));
const mediaPreviewCount = computed(() => visibleExistingMedia.value.length + draftFiles.value.length + phoneDraftMedia.value.length);
const hasMediaRail = computed(() => existingMedia.value.length > 0 || draftFiles.value.length > 0 || phoneDraftMedia.value.length > 0);
const modalContentClass = computed(() => (
  `w-[calc(100vw-1.5rem)] max-w-[calc(100vw-1.5rem)] !top-[11dvh] !-translate-y-0 !p-0 !overflow-visible !rounded-none border-0 bg-transparent shadow-none ring-0 transition-[width] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-[width] sm:max-w-none ${
    hasMediaRail.value
      ? 'sm:w-[min(72rem,calc(100vw-1.5rem))]'
      : 'sm:w-[min(27rem,calc(100vw-1.5rem))]'
  }`
));
const modalShellClass = computed(() => (
  hasMediaRail.value
    ? 'grid w-full grid-cols-1 gap-0 md:grid-cols-[27rem_minmax(0,1fr)] md:items-start'
    : 'grid w-full grid-cols-1 gap-0 md:grid-cols-[27rem] md:items-start'
));
const coreSurfaceClass = computed(() => (
  hasMediaRail.value
    ? 'relative z-10 overflow-hidden rounded-l-[1.25rem] rounded-r-none bg-[color:var(--habit-modal-flat-bg)] shadow-xl md:shadow-none md:after:pointer-events-none md:after:absolute md:after:bottom-0 md:after:right-0 md:after:top-0 md:after:w-px md:after:bg-[color:var(--app-soft-secondary-bg)]'
    : 'overflow-hidden rounded-[1.25rem] bg-[color:var(--habit-modal-flat-bg)] shadow-xl'
));
const extensionPanelClass = 'flex min-h-0 flex-1 flex-col overflow-hidden rounded-[1.25rem] bg-[color:var(--habit-modal-flat-bg)] shadow-xl md:h-[78dvh] md:max-h-[78dvh] md:rounded-tl-none md:shadow-none';

const encodeFileId = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2);
const draftMediaKind = (file: File): MediaKind | null => {
  const type = (file.type || '').toLowerCase();
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  const name = (file.name || '').toLowerCase();
  if (/\.(heic|heif|jpe?g|png|webp)$/.test(name)) return 'image';
  if (/\.(mp4|webm|mov)$/.test(name)) return 'video';
  return null;
};
const clearDraftFiles = () => {
  for (const item of draftFiles.value) {
    try { URL.revokeObjectURL(item.previewUrl); } catch { /* ignore */ }
  }
  draftFiles.value = [];
};

const dateKeyToUTC = (key: string) => {
  const [yStr = '0', mStr = '1', dStr = '1'] = key.split('-');
  const y = Number.parseInt(yStr, 10);
  const m = Number.parseInt(mStr, 10);
  const d = Number.parseInt(dStr, 10);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
};
const utcDateToKey = (dt: Date) => {
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};
const addYearsToKey = (key: string, years: number) => {
  const base = dateKeyToUTC(key);
  const next = new Date(base.getTime());
  next.setUTCFullYear(next.getUTCFullYear() + years);
  return utcDateToKey(next);
};
const defaultEndDateForStart = (startKey: string) => {
  if (!dateKeySchema.safeParse(startKey).success) return '';
  const oneYearOnward = addYearsToKey(startKey, 1);
  const today = todayKey();
  return oneYearOnward > today ? oneYearOnward : today;
};
const setAutoEndDateForStart = (startKey: string) => {
  const nextEndDate = defaultEndDateForStart(startKey);
  if (!nextEndDate) return;
  isApplyingAutoEndDate = true;
  endDate.value = nextEndDate;
  lastAutoEndDate.value = nextEndDate;
  queueMicrotask(() => {
    isApplyingAutoEndDate = false;
  });
};

watch(
  () => [props.open, props.mode, props.phase?.id] as const,
  ([isOpen]) => {
    if (!isOpen) return;
    didAttemptSubmit.value = false;
    error.value = null;
    completedSave.value = false;
    clearDraftFiles();
    removeMediaIds.value = [];
    phoneDraftId.value = encodeFileId();
    phoneDraftMedia.value = [];
    phoneSession.value = null;
    phoneQr.value = null;
    phoneDialogOpen.value = false;

    if (props.mode === 'edit' && props.phase) {
      title.value = props.phase.title;
      startDate.value = props.phase.startDate;
      endDate.value = props.phase.endDate ?? '';
      lastAutoEndDate.value = null;
      isOngoing.value = !props.phase.endDate;
      colorKey.value = props.phase.colorKey || 'violet';
      description.value = props.phase.description ?? '';
    } else {
      title.value = '';
      startDate.value = props.defaultStartDate ?? '';
      isOngoing.value = false;
      if (startDate.value) {
        setAutoEndDateForStart(startDate.value);
      } else {
        endDate.value = '';
        lastAutoEndDate.value = null;
      }
      colorKey.value = 'violet';
      description.value = '';
    }
  },
  { immediate: true }
);

const schema = z.object({
  title: z.string().min(1).max(120),
  startDate: dateKeySchema,
  endDate: dateKeySchema.nullable()
}).refine((data) => {
  if (!data.endDate) return true;
  return data.endDate >= data.startDate;
}, { message: 'End date must be on/after start date' });

const titleInvalid = computed(() => didAttemptSubmit.value && title.value.trim().length === 0);
const startInvalid = computed(() => didAttemptSubmit.value && !dateKeySchema.safeParse(startDate.value).success);
const endInvalid = computed(() => {
  if (!didAttemptSubmit.value) return false;
  if (!endDate.value) return false;
  return !dateKeySchema.safeParse(endDate.value).success;
});

const phaseRuleEvaluation = computed(() => {
  const parsed = schema.safeParse({
    title: title.value.trim(),
    startDate: startDate.value,
    endDate: isOngoing.value ? null : (endDate.value ? endDate.value : null)
  });
  if (!parsed.success) {
    return {
      blockingMessage: null,
      advisoryMessage: null,
      durationDays: null
    };
  }

  return evaluateStoryPhaseRules({
    phases: props.phases,
    phaseId: props.mode === 'edit' ? (props.phase?.id ?? null) : null,
    draft: {
      id: props.mode === 'edit' ? (props.phase?.id ?? null) : null,
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate
    },
    todayDate: todayKey()
  });
});

const visibleError = computed(() => error.value ?? props.submitError ?? phaseRuleEvaluation.value.blockingMessage);
const durationWarning = computed(() => phaseRuleEvaluation.value.blockingMessage ? null : phaseRuleEvaluation.value.advisoryMessage);

const handleStartDateUpdate = (value: string) => {
  startDate.value = value;
  if (!isOngoing.value && dateKeySchema.safeParse(value).success) {
    setAutoEndDateForStart(value);
  }
};
const handleEndDateUpdate = (value: string) => {
  endDate.value = value;
};

const onFilesPicked = (event: Event) => {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = '';
  if (!files.length) return;

  const next: DraftMediaFile[] = [];
  for (const file of files) {
    const mediaKind = draftMediaKind(file);
    if (!mediaKind) continue;
    const previewUrl = URL.createObjectURL(file);
    next.push({ id: encodeFileId(), file, mediaKind, previewUrl });
  }

  if (!next.length) return;
  draftFiles.value = [...draftFiles.value, ...next];
};

const removeDraftFile = (id: string) => {
  const idx = draftFiles.value.findIndex((item) => item.id === id);
  if (idx === -1) return;
  const [removed] = draftFiles.value.splice(idx, 1);
  if (removed) {
    try { URL.revokeObjectURL(removed.previewUrl); } catch { /* ignore */ }
  }
};

const toggleRemoveExistingMedia = (mediaId: string) => {
  const set = new Set(removeMediaIds.value);
  if (set.has(mediaId)) set.delete(mediaId);
  else set.add(mediaId);
  removeMediaIds.value = Array.from(set);
};

const mediaMarkedForRemoval = (mediaId: string) => removeMediaIds.value.includes(mediaId);

function normalizePhoneBaseUrl(base: string) {
  try {
    const url = new URL(base);
    if (url.hostname === '0.0.0.0') url.hostname = '127.0.0.1';
    return url.toString();
  } catch {
    return base;
  }
}

const phoneSessionExpired = computed(() => {
  const s = phoneSession.value;
  if (!s) return false;
  return phoneNowTick.value >= s.expiresAt;
});

const refreshPhoneDraftMedia = async () => {
  const draftId = phoneDraftId.value;
  if (!draftId) return;
  try {
    const res = await $fetch<{ items: StoryEventMediaItem[] }>(`/api/story/event-media-drafts/${encodeURIComponent(draftId)}`);
    phoneDraftMedia.value = res.items ?? [];
  } catch {
    // Draft refresh is best-effort while the phone upload page is active.
  }
};

function startPhonePolling() {
  if (phonePollTimer) clearInterval(phonePollTimer);
  void refreshPhoneDraftMedia();
  phonePollTimer = setInterval(() => {
    phoneNowTick.value = Date.now();
    const s = phoneSession.value;
    if (!s || !open.value) return;
    if (Date.now() >= s.expiresAt) {
      stopPhonePolling();
      return;
    }
    void refreshPhoneDraftMedia();
  }, 2500);
}

function stopPhonePolling() {
  if (phonePollTimer) {
    clearInterval(phonePollTimer);
    phonePollTimer = null;
  }
}

async function startPhoneUpload(opts: { force?: boolean } = {}) {
  const draftId = phoneDraftId.value;
  if (!draftId) return;
  const force = !!opts.force;
  if (!force && phoneSession.value && Date.now() < phoneSession.value.expiresAt - 10_000) return;

  phoneSessionCreating.value = true;
  try {
    const res = await $fetch<{ token: string; uploadUrl: string; expiresAt: number }>('/api/media/upload-session', {
      method: 'POST',
      body: {
        scope: 'story-event-draft',
        draftId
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

const removePhoneDraftMedia = async (mediaId: string) => {
  const draftId = phoneDraftId.value;
  if (!draftId) return;
  const res = await $fetch<{ items: StoryEventMediaItem[] }>(`/api/story/event-media-drafts/${encodeURIComponent(draftId)}/media/${encodeURIComponent(mediaId)}`, {
    method: 'DELETE'
  });
  phoneDraftMedia.value = res.items ?? [];
};

const discardPhoneDraft = async () => {
  const draftId = phoneDraftId.value;
  if (!draftId || completedSave.value) return;
  if (!phoneDraftMedia.value.length && !phoneSession.value) return;
  await $fetch(`/api/story/event-media-drafts/${encodeURIComponent(draftId)}`, { method: 'DELETE' }).catch(() => {});
  phoneDraftMedia.value = [];
};

watch(isOngoing, (v) => {
  if (v) {
    lastAutoEndDate.value = null;
    endDate.value = '';
    return;
  }
  if (!endDate.value && dateKeySchema.safeParse(startDate.value).success) {
    setAutoEndDateForStart(startDate.value);
  }
});

watch(startDate, (value, previousValue) => {
  if (!dateKeySchema.safeParse(value).success || isOngoing.value) return;
  const shouldApplyDefault = !endDate.value
    || endDate.value === lastAutoEndDate.value
    || (previousValue && endDate.value === defaultEndDateForStart(previousValue));
  if (shouldApplyDefault) {
    setAutoEndDateForStart(value);
  }
});

watch(endDate, (value) => {
  if (isApplyingAutoEndDate) return;
  if (value !== lastAutoEndDate.value) {
    lastAutoEndDate.value = null;
  }
});

const handleSave = () => {
  didAttemptSubmit.value = true;
  error.value = null;

  const parsed = schema.safeParse({
    title: title.value.trim(),
    startDate: startDate.value,
    endDate: isOngoing.value ? null : (endDate.value ? endDate.value : null)
  });
  if (!parsed.success) {
    error.value = parsed.error.issues[0]?.message ?? 'Invalid values';
    return;
  }
  if (phaseRuleEvaluation.value.blockingMessage) {
    error.value = phaseRuleEvaluation.value.blockingMessage;
    return;
  }

  const payload = {
    title: parsed.data.title,
    startDate: parsed.data.startDate,
    endDate: parsed.data.endDate,
    colorKey: colorKey.value,
    description: description.value.trim() ? description.value.trim() : null
  };
  const addMediaFiles = draftFiles.value.map((item) => item.file);
  const removeIds = [...removeMediaIds.value];
  const draftId = phoneDraftMedia.value.length ? phoneDraftId.value : null;
  completedSave.value = true;

  if (props.mode === 'edit' && props.phase) {
    emit('save', {
      id: props.phase.id,
      patch: payload,
      addMediaFiles,
      phoneDraftId: draftId,
      removeMediaIds: removeIds
    });
  } else {
    emit('save', {
      create: payload,
      addMediaFiles,
      phoneDraftId: draftId,
      removeMediaIds: []
    });
  }
};

const handleDelete = () => {
  if (!props.phase) return;
  // Minimal confirm: we can swap for a dedicated confirm modal later if needed.
  if (!confirm('Delete this phase?')) return;
  emit('delete', props.phase.id);
  emit('update:open', false);
};

watch(
  () => phoneDialogOpen.value,
  (isOpen) => {
    if (isOpen && phoneSession.value && !phoneSessionExpired.value) startPhonePolling();
  }
);

watch(
  [() => open.value, () => phoneSession.value?.token ?? null, () => phoneSessionExpired.value],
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
  () => open.value,
  (isOpen, wasOpen) => {
    if (!isOpen && wasOpen) {
      stopPhonePolling();
      void discardPhoneDraft();
    }
  }
);
</script>

<template>
  <UModal
    v-model:open="open"
    title="Phase"
    description="Create or edit a story phase."
    :close="false"
    :ui="{ header: 'sr-only', content: modalContentClass, body: '!p-0' }"
  >
    <template #body>
      <div class="w-full overflow-visible">
        <input
          ref="uploadInputEl"
          type="file"
          class="absolute pointer-events-none h-px w-px opacity-0 -z-10"
          :accept="MEDIA_UPLOAD_ACCEPT"
          multiple
          tabindex="-1"
          aria-hidden="true"
          @change="onFilesPicked"
        >

        <div :class="modalShellClass">
          <div class="relative w-full md:w-[27rem] md:self-start">
            <div :class="coreSurfaceClass">
              <div class="relative overflow-hidden bg-default/95">
                <div class="flex h-16 items-center justify-between gap-4 px-4 sm:px-5">
                  <div class="min-w-0">
                    <p class="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">Phase</p>
                    <h3 class="truncate text-base font-semibold text-default">{{ mode === 'edit' ? 'Edit phase' : 'New phase' }}</h3>
                  </div>
                  <UButton icon="i-lucide-x" variant="ghost" color="neutral" aria-label="Close phase composer" @click="open = false" />
                </div>
              </div>

              <div class="flex flex-col gap-4 px-4 py-4 sm:px-5">
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div class="space-y-2">
                    <label class="block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Title</label>
                    <UInput v-model="title" autofocus class="w-full" :ui="titleInvalid ? { base: 'ring-2 ring-error' } : undefined" />
                  </div>

                  <div class="space-y-2">
                    <label class="block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Category</label>
                    <USelectMenu v-model="colorKey" :items="categoryOptions" value-key="value" label-key="label" :search-input="false" :content="dropdownContent" class="w-full">
                      <template #leading>
                        <span class="h-2.5 w-2.5 rounded-full" :style="{ backgroundColor: phaseCategoryColor(colorKey) }" />
                      </template>
                      <template #item-leading="{ item }">
                        <span class="h-2.5 w-2.5 rounded-full" :style="{ backgroundColor: phaseCategoryColor(item.value) }" />
                      </template>
                    </USelectMenu>
                  </div>
                </div>

                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div class="space-y-2">
                    <label class="block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Start</label>
                    <DatePopoverPicker
                      :model-value="startDate"
                      :week-starts-on="weekStartsOn"
                      size="md"
                      trigger-class="w-full"
                      :invalid="startInvalid"
                      aria-label="Select start date"
                      @update:model-value="handleStartDateUpdate"
                    />
                  </div>
                  <div class="space-y-2">
                    <div class="flex items-center justify-between gap-3">
                      <label class="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">End</label>
                      <label class="flex items-center gap-2 text-xs text-muted">
                        Ongoing
                        <UCheckbox v-model="isOngoing" />
                      </label>
                    </div>
                    <div :class="isOngoing ? 'opacity-50 pointer-events-none' : ''">
                      <DatePopoverPicker
                        :model-value="endDate"
                        :week-starts-on="weekStartsOn"
                        size="md"
                        trigger-class="w-full"
                        :invalid="endInvalid"
                        aria-label="Select end date"
                        @update:model-value="handleEndDateUpdate"
                      />
                    </div>
                  </div>
                </div>

                <div class="space-y-2">
                  <label class="block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Description</label>
                  <UTextarea v-model="description" :rows="7" autoresize class="w-full" placeholder="Optional notes about this period." />
                </div>

                <div class="rounded-md bg-muted/15 p-3">
                  <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div class="text-sm font-medium text-default">Add media</div>
                    <div class="flex flex-wrap gap-2">
                      <UButton size="sm" color="neutral" variant="outline" icon="i-lucide-computer" class="app-soft-primary-action" @click="uploadInputEl?.click()">
                        From computer
                      </UButton>
                      <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-smartphone" @click="openPhoneUploadDialog">
                        From phone
                      </UButton>
                    </div>
                  </div>
                </div>

                <UAlert v-if="visibleError" color="error" variant="soft" :title="visibleError" />
                <UAlert v-else-if="durationWarning" color="warning" variant="soft" :title="durationWarning" />
              </div>

              <div class="flex items-center justify-between border-t border-default bg-default/95 px-4 py-3 sm:px-5">
                <UButton v-if="mode === 'edit'" color="error" variant="ghost" @click="handleDelete">Delete</UButton>
                <div v-else />
                <div class="flex items-center gap-2">
                  <UButton variant="ghost" color="neutral" @click="open = false">Cancel</UButton>
                  <UButton color="neutral" variant="outline" class="app-soft-primary-action" :loading="!!saving" :disabled="!!saving || !!phaseRuleEvaluation.blockingMessage" @click="handleSave">
                    {{ mode === 'edit' ? 'Save' : 'Create' }}
                  </UButton>
                </div>
              </div>
            </div>
          </div>

          <section v-if="hasMediaRail" :class="extensionPanelClass">
            <div class="relative flex h-16 items-center justify-between gap-3 bg-default/95 px-4 sm:px-5">
              <div class="flex min-w-[8rem]" />
              <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div class="inline-flex items-center gap-2 text-lg font-semibold text-default">
                  <span>Media</span>
                  <span class="inline-flex size-6 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-[11px] font-semibold text-primary">
                    {{ mediaPreviewCount }}
                  </span>
                </div>
              </div>
              <div class="flex min-w-[8rem] justify-end">
                <UButton size="sm" color="neutral" variant="outline" icon="i-lucide-computer" class="app-soft-primary-action" @click="uploadInputEl?.click()">
                  Add
                </UButton>
              </div>
            </div>

            <div class="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
              <div class="grid grid-cols-2 gap-3 md:grid-cols-3">
                <div v-for="item in existingMedia" :key="item.id" class="group relative">
                  <div class="aspect-square overflow-hidden rounded-md bg-muted/20" :class="mediaMarkedForRemoval(item.id) ? 'opacity-35 grayscale' : ''">
                    <img :src="item.thumbUrl" alt="" class="h-full w-full object-cover" loading="lazy" decoding="async">
                    <div v-if="item.mediaKind === 'video'" class="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/10">
                      <span class="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md">
                        <UIcon name="i-lucide-play" class="ml-0.5 h-4 w-4 fill-current" />
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    class="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black"
                    :aria-label="mediaMarkedForRemoval(item.id) ? 'Restore media' : 'Remove media'"
                    @click="toggleRemoveExistingMedia(item.id)"
                  >
                    <UIcon :name="mediaMarkedForRemoval(item.id) ? 'i-lucide-undo-2' : 'i-lucide-x'" class="h-4 w-4" />
                  </button>
                </div>

                <div v-for="item in draftFiles" :key="item.id" class="group relative">
                  <div class="aspect-square overflow-hidden rounded-md bg-muted/20 ring-1 ring-primary/25">
                    <img v-if="item.mediaKind === 'image'" :src="item.previewUrl" alt="" class="h-full w-full object-cover" loading="lazy" decoding="async">
                    <video v-else :src="item.previewUrl" class="h-full w-full object-cover" muted playsinline preload="metadata" />
                    <div v-if="item.mediaKind === 'video'" class="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/10">
                      <span class="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md">
                        <UIcon name="i-lucide-play" class="ml-0.5 h-4 w-4 fill-current" />
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    class="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black"
                    aria-label="Remove pending media"
                    @click="removeDraftFile(item.id)"
                  >
                    <UIcon name="i-lucide-x" class="h-4 w-4" />
                  </button>
                </div>

                <div v-for="item in phoneDraftMedia" :key="item.id" class="group relative">
                  <div class="aspect-square overflow-hidden rounded-md bg-muted/20 ring-1 ring-primary/25">
                    <img :src="item.thumbUrl" alt="" class="h-full w-full object-cover" loading="lazy" decoding="async">
                    <div v-if="item.mediaKind === 'video'" class="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/10">
                      <span class="flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md">
                        <UIcon name="i-lucide-play" class="ml-0.5 h-4 w-4 fill-current" />
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    class="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black"
                    aria-label="Remove pending phone media"
                    @click="removePhoneDraftMedia(item.id)"
                  >
                    <UIcon name="i-lucide-x" class="h-4 w-4" />
                  </button>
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
    title="Upload media from phone"
    description="Scan the QR code or open the link on your phone. Keep this phase modal open for live updates."
    :ui="{ content: 'sm:max-w-lg border-0 ring-0 shadow-none' }"
  >
    <template #body>
      <div class="space-y-4">
        <div v-if="phoneSessionCreating" class="flex items-center gap-2 text-sm text-muted">
          <UIcon name="i-lucide-loader-2" class="h-4 w-4 animate-spin" />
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
            <img v-if="phoneQr" :src="phoneQr" alt="QR code" class="h-28 w-28 rounded border border-default bg-white p-1">
            <div class="min-w-0 flex-1 space-y-2">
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
</template>
