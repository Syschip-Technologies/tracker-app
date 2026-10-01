<script setup lang="ts">
import { focusStoryInvalidField } from '~/utils/focusStoryInvalidField';
import { useToast } from '@nuxt/ui/composables/useToast';
import { z } from 'zod';
import type { StoryEvent, StoryEventMediaItem } from '~~/lib/domain/story';
import { resolveStoryCategory, storyCategoryColorKey } from '~~/lib/domain/story';
import { dateKeySchema } from '~~/lib/domain/appData';
import { projectStoryDate, storyDateInputSchema, storyDateValueFromProjection, type StoryDateInput, type StoryDatePrecision } from '~~/lib/domain/storyDates';
import { MAX_DAY_MEDIA_ITEMS, type MediaKind } from '~~/lib/domain/media';
import { MEDIA_UPLOAD_ACCEPT, qrDataUrl } from '~~/app/utils/mediaClient';
import { mediaItemLimitMessage, mediaSelectionLimitMessage } from '~/utils/mediaItemLimit';
import { STORY_FORM_DESCRIPTION_MAX_LENGTH, STORY_FORM_TITLE_MAX_LENGTH } from '~~/app/utils/storyFormLimits';
import { storySwatchColorValue } from '~~/app/utils/storyUi';
import { todayKey } from '~/utils/dates';
import type { MediaUploadProgress as MediaUploadProgressState } from '~/types/mediaUpload';

const appApi = useAppApi();
const billingPaywall = useBillingPaywall();
const { status: billingStatus } = useBilling();
const runtimeConfig = useRuntimeConfig();

type DraftMediaFile = {
  id: string;
  file: File;
  mediaKind: MediaKind;
  previewUrl: string;
};

type EventFormPayload = {
  title: string;
  eventDate: string;
  eventDatePrecision: StoryDatePrecision;
  categoryId: string | null;
  colorKey: string;
  description: string | null;
};
type EventDraftFormPayload = Omit<EventFormPayload, 'eventDate' | 'eventDatePrecision'> & {
  eventDate: string | null;
  eventDatePrecision: StoryDatePrecision | null;
};

const props = defineProps<{
  open: boolean;
  mode: 'create' | 'edit' | 'draft';
  event?: StoryEvent | null;
  defaultDate?: string | null;
  defaultDraft?: {
    title?: string;
    eventDate?: string | null;
    eventDatePrecision?: StoryDatePrecision;
    categoryId?: string | null;
    description?: string | null;
  } | null;
  usedCategoryIds?: string[];
  saving?: boolean;
  mediaProgress?: MediaUploadProgressState | null;
  allowKindChange?: boolean;
  embedded?: boolean;
  readonlyExample?: boolean;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  'create-from-example': [];
  'dismiss-example': [];
  save: [payload: {
    id?: string;
    create?: {
      id?: string;
      title: string;
      eventDate: string;
      eventDatePrecision: StoryDatePrecision;
      categoryId: string | null;
      colorKey: string;
      description: string | null;
    };
    patch?: {
      title?: string;
      eventDate?: string;
      eventDatePrecision?: StoryDatePrecision;
      categoryId?: string | null;
      colorKey?: string;
      description?: string | null;
    };
    draft?: EventDraftFormPayload;
    addMediaFiles?: Array<{ id: string; file: File }>;
    phoneDraftId?: string | null;
    close?: boolean;
  }];
  'attach-media': [eventId: string, files: Array<{ id: string; file: File }>, completed: (success: boolean) => void];
  delete: [id: string];
  'phone-media-attached': [eventId: string, items: StoryEventMediaItem[]];
  'category-deleted': [categoryId: string];
  'change-kind': [kind: 'phase', draft: EventDraftFormPayload];
  'clear-media-progress': [];
}>();

const open = computed({
  get: () => props.open,
  set: (value) => emit('update:open', value)
});
const { storyCategories } = useUserPreferences();
const isReadonlyExample = computed(() => props.readonlyExample === true);

const title = ref('');
const eventDate = ref('');
const eventDatePrecision = ref<StoryDatePrecision>('day');
const eventDateInput = ref<StoryDateInput | null>(null);
const categoryId = ref<string | null>(null);
const description = ref<string>('');
const didAttemptSubmit = ref(false);
const error = ref<string | null>(null);
const draftFiles = ref<DraftMediaFile[]>([]);
const uploadInputEl = ref<HTMLInputElement | null>(null);
const toast = useToast();
const { fetchMediaUploadSessionStatus } = useMediaUploadSessionStatus();
const liveMedia = ref<StoryEventMediaItem[] | null>(null);
const exportPreviewOpen = ref(false);

type PhoneSession = {
  token: string;
  uploadUrl: string;
  absoluteUrl: string;
  expiresAt: number;
  targetTitle: string | null;
  targetId: string | null;
};

const phoneDraftId = ref<string | null>(null);
const phoneDraftMedia = ref<StoryEventMediaItem[]>([]);
const phoneSession = ref<PhoneSession | null>(null);
const phoneQr = ref<string | null>(null);
const phoneDialogOpen = ref(false);
const addMediaPopoverOpen = ref(false);
const phoneSessionCreating = ref(false);
const phoneSessionError = ref<string | null>(null);
const phoneNowTick = ref(Date.now());
const completedSave = ref(false);
const attachingMedia = ref(false);
const createAttemptId = ref(crypto.randomUUID());
let phoneLocalhostHintShown = false;
let phoneRefreshInFlight = false;
let editAutosaveTimer: ReturnType<typeof setTimeout> | null = null;
let isApplyingEventState = false;
const EDIT_AUTOSAVE_DELAY_MS = 650;
let phoneRefreshRequestId = 0;
let appliedFormKey: string | null = null;
let lastEmittedEventSignature: string | null = null;

const existingMedia = computed(() => liveMedia.value ?? props.event?.media ?? []);
const mediaCount = computed(() => existingMedia.value.length + draftFiles.value.length + phoneDraftMedia.value.length);
const hasMediaRail = computed(() => props.mode !== 'draft'
  && (existingMedia.value.length > 0 || draftFiles.value.length > 0 || phoneDraftMedia.value.length > 0));
const formKey = computed(() => (
  props.mode === 'edit'
    ? `edit:${props.event?.id ?? 'pending'}`
    : [
        props.mode,
        props.defaultDate ?? '',
        props.defaultDraft?.title ?? '',
        props.defaultDraft?.eventDate ?? '',
        props.defaultDraft?.eventDatePrecision ?? '',
        props.defaultDraft?.categoryId ?? '',
        props.defaultDraft?.description ?? ''
      ].join(':')
));
const modalContentOptions = { onOpenAutoFocus: (event: Event) => event.preventDefault() };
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
  props.mode === 'draft'
    ? 'flex h-[min(78dvh,36rem)] flex-col overflow-hidden rounded-[1.25rem] bg-[color:var(--habit-modal-flat-bg)] shadow-xl'
    : hasMediaRail.value
      ? 'relative z-10 overflow-hidden rounded-l-[1.25rem] rounded-r-none bg-[color:var(--habit-modal-flat-bg)] shadow-xl md:shadow-none md:after:pointer-events-none md:after:absolute md:after:bottom-0 md:after:right-0 md:after:top-0 md:after:w-px md:after:bg-[color:var(--app-soft-secondary-bg)]'
      : 'overflow-hidden rounded-[1.25rem] bg-[color:var(--habit-modal-flat-bg)] shadow-xl'
));
const extensionPanelClass = 'flex min-h-0 flex-1 flex-col overflow-hidden rounded-[1.25rem] bg-[color:var(--habit-modal-flat-bg)] shadow-xl md:h-[78dvh] md:max-h-[78dvh] md:rounded-tl-none md:shadow-none';
const resolvedCategoryColorKey = computed(() => storyCategoryColorKey(storyCategories.value, categoryId.value, 'neutral'));
const modalHeaderTitle = computed(() => {
  const value = title.value.trim();
  return value || 'New Memory';
});

const mediaSignature = (items: StoryEventMediaItem[]) => (
  items.map((item) => `${item.id}:${item.updatedAt}:${item.thumbUrl}`).join('|')
);
const eventPayloadSignature = (payload: EventFormPayload | null) => (
  payload
    ? JSON.stringify([
        payload.title,
        payload.eventDate,
        payload.eventDatePrecision,
        payload.categoryId,
        payload.colorKey,
        payload.description
      ])
    : null
);

const applyExistingMedia = (eventId: string, items: StoryEventMediaItem[]) => {
  if (mediaSignature(existingMedia.value) === mediaSignature(items)) return;
  liveMedia.value = items;
  emit('phone-media-attached', eventId, items);
};

watch(
  () => props.event?.media ?? [],
  (items) => {
    if (!open.value || props.mode !== 'edit' || !props.event) return;
    const nextItems = items ?? [];
    if (mediaSignature(existingMedia.value) === mediaSignature(nextItems)) return;
    liveMedia.value = nextItems;
  }
);

const draftMediaKind = (file: File): MediaKind | null => {
  const type = (file.type || '').toLowerCase();
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  const name = (file.name || '').toLowerCase();
  if (/\.(heic|heif|jpe?g|png|webp)$/.test(name)) return 'image';
  if (/\.(mp4|webm|mov)$/.test(name)) return 'video';
  return null;
};

function normalizePhoneBaseUrl(base: string) {
  try {
    const url = new URL(base);
    if (url.hostname === '0.0.0.0') url.hostname = '127.0.0.1';
    return url.toString();
  } catch {
    return base;
  }
}

const clearDraftFiles = () => {
  for (const item of draftFiles.value) {
    try { URL.revokeObjectURL(item.previewUrl); } catch { /* ignore */ }
  }
  draftFiles.value = [];
};

function clearEditAutosaveTimer() {
  if (!editAutosaveTimer) return;
  clearTimeout(editAutosaveTimer);
  editAutosaveTimer = null;
}

const encodeFileId = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2);

onBeforeUnmount(() => {
  clearDraftFiles();
  stopPhonePolling();
  clearEditAutosaveTimer();
});

watch(
  [() => props.open, () => formKey.value],
  ([isOpen, key]) => {
    if (!isOpen) {
      appliedFormKey = null;
      return;
    }
    if (appliedFormKey === key) return;
    appliedFormKey = key;

    isApplyingEventState = true;
    didAttemptSubmit.value = false;
    error.value = null;
    completedSave.value = false;
    createAttemptId.value = crypto.randomUUID();
    lastEmittedEventSignature = null;
    clearDraftFiles();
    liveMedia.value = null;
    const targetId = props.mode === 'edit' ? props.event?.id ?? null : null;
    const shouldPreservePhoneSession = !!targetId
      && !!phoneSession.value
      && phoneSession.value.targetId === targetId
      && Date.now() < phoneSession.value.expiresAt;
    phoneDraftId.value = props.mode === 'draft' ? null : shouldPreservePhoneSession ? phoneDraftId.value : encodeFileId();
    phoneDraftMedia.value = [];
    if (!shouldPreservePhoneSession) {
      phoneSession.value = null;
      phoneQr.value = null;
    }
    phoneDialogOpen.value = false;
    phoneNowTick.value = Date.now();

    if (props.mode === 'edit' && props.event) {
      title.value = props.event.title;
      eventDate.value = props.event.eventDate;
      eventDatePrecision.value = props.event.eventDatePrecision;
      eventDateInput.value = { value: storyDateValueFromProjection(props.event.eventDate, props.event.eventDatePrecision), precision: props.event.eventDatePrecision };
      categoryId.value = props.event.categoryId ?? null;
      description.value = props.event.description ?? '';
      queueMicrotask(() => {
        lastEmittedEventSignature = eventPayloadSignature(buildEventPayload());
        isApplyingEventState = false;
      });
      return;
    }

    title.value = props.defaultDraft?.title?.trim() ?? '';
    eventDate.value = props.defaultDraft?.eventDate ?? (props.mode === 'draft' ? '' : props.defaultDate ?? '');
    eventDatePrecision.value = props.defaultDraft?.eventDatePrecision ?? 'day';
    eventDateInput.value = eventDate.value
      ? { value: storyDateValueFromProjection(eventDate.value, eventDatePrecision.value), precision: eventDatePrecision.value }
      : null;
    categoryId.value = props.defaultDraft?.categoryId ?? null;
    description.value = props.defaultDraft?.description?.trim() ?? '';
    queueMicrotask(() => {
      isApplyingEventState = false;
    });
  },
  { immediate: true }
);

const schema = z.object({
  title: z.string().min(1).max(STORY_FORM_TITLE_MAX_LENGTH),
  eventDate: dateKeySchema
});

const formRoot = ref<HTMLElement | null>(null);
const showRequiredErrors = computed(() => didAttemptSubmit.value);
const titleInvalid = computed(() => showRequiredErrors.value && title.value.trim().length === 0);
const eventDateInvalid = computed(() => showRequiredErrors.value && !storyDateInputSchema.safeParse(eventDateInput.value).success);

function openComputerUpload() {
  if (isReadonlyExample.value) return;
  if (attachingMedia.value) return;
  if (mediaCount.value >= MAX_DAY_MEDIA_ITEMS) {
    toast.add({ title: 'Media limit reached', description: mediaItemLimitMessage('memory'), color: 'warning' });
    return;
  }
  const status = billingStatus.value;
  if (status?.quotaEnforcementEnabled
    && status.usage.storageBytes.totalChargedBytes >= status.usage.storageBytes.limitBytes) {
    void billingPaywall.admit({ resource: 'storage_bytes', action: 'media' });
    return;
  }
  uploadInputEl.value?.click();
}

function chooseComputerUpload() {
  addMediaPopoverOpen.value = false;
  queueMicrotask(openComputerUpload);
}

const onFilesPicked = (event: Event) => {
  if (props.mode === 'draft' || isReadonlyExample.value) return;
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = '';
  if (!files.length) return;

  const remaining = Math.max(0, MAX_DAY_MEDIA_ITEMS - mediaCount.value);
  const supportedFiles = files.filter(file => draftMediaKind(file));
  if (supportedFiles.length > remaining) {
    toast.add({
      title: remaining > 0 ? 'Some media was not added' : 'Media limit reached',
      description: mediaSelectionLimitMessage(remaining, 'memory'),
      color: 'warning'
    });
  }

  const next: DraftMediaFile[] = [];
  for (const file of supportedFiles.slice(0, remaining)) {
    const mediaKind = draftMediaKind(file);
    if (!mediaKind) continue;
    const previewUrl = URL.createObjectURL(file);
    next.push({ id: encodeFileId(), file, mediaKind, previewUrl });
  }

  if (!next.length) return;
  if (props.mode === 'edit' && props.event) {
    if (!buildEventPayload()) {
      toast.add({ title: 'Save the memory details before adding media.' });
      for (const item of next) {
        try { URL.revokeObjectURL(item.previewUrl); } catch { /* ignore */ }
      }
      return;
    }
    draftFiles.value = [...draftFiles.value, ...next];
    attachingMedia.value = true;
    emit('attach-media', props.event.id, next.map(({ id, file }) => ({ id, file })), (success) => {
      attachingMedia.value = false;
      if (!success) return;
      for (const item of next) removeDraftFile(item.id);
    });
    return;
  }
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

const resolveColorKey = () => resolvedCategoryColorKey.value;

const phoneSessionExpired = computed(() => {
  const s = phoneSession.value;
  if (!s) return false;
  return phoneNowTick.value >= s.expiresAt;
});

const refreshPhoneDraftMedia = async () => {
  if (phoneRefreshInFlight) return;
  const draftId = phoneDraftId.value;
  if (!draftId) return;
  phoneRefreshInFlight = true;
  const session = phoneSession.value;
  const requestId = ++phoneRefreshRequestId;
  const isCurrentRequest = () => requestId === phoneRefreshRequestId && open.value;

  try {
    if (session) {
      try {
        const res = await fetchMediaUploadSessionStatus(session.token);
        if (!isCurrentRequest()) return;
        if (res.scope !== 'story-event-draft' || res.draftId !== draftId) return;
        if (phoneSession.value?.token !== session.token) return;

        if (props.mode === 'edit' && props.event?.id) {
          const eventId = props.event.id;
          let handled = false;
          if (res.targetId === eventId && res.targetKind === 'memory' && res.targetItems) {
            applyExistingMedia(eventId, res.targetItems);
            handled = true;
          }
          if (res.draftItems.length > 0) {
            const attachRes = await appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/event-media-drafts/${encodeURIComponent(draftId)}/attach`, {
              method: 'POST',
              body: { eventId }
            });
            if (!isCurrentRequest()) return;
            phoneDraftMedia.value = [];
            applyExistingMedia(eventId, attachRes.items ?? []);
            handled = true;
          }
          if (handled) {
            return;
          }
        } else {
          phoneDraftMedia.value = res.draftItems;
          return;
        }
      } catch {
        // Fall back to the direct media endpoints below.
      }
    }

    if (props.mode === 'edit' && props.event?.id) {
      const eventId = props.event.id;
      const [targetResult, draftResult] = await Promise.allSettled([
        appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/events/${encodeURIComponent(eventId)}/media`),
        appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/event-media-drafts/${encodeURIComponent(draftId)}`)
      ]);
      if (!isCurrentRequest()) return;

      if (targetResult.status === 'fulfilled') {
        applyExistingMedia(eventId, targetResult.value.items ?? []);
      }

      if (draftResult.status === 'fulfilled') {
        const draftItems = draftResult.value.items ?? [];
        if (draftItems.length > 0) {
          const attachRes = await appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/event-media-drafts/${encodeURIComponent(draftId)}/attach`, {
            method: 'POST',
            body: { eventId }
          });
          if (!isCurrentRequest()) return;
          phoneDraftMedia.value = [];
          const items = attachRes.items ?? [];
          applyExistingMedia(eventId, items);
        }
      }
      return;
    }

    try {
      const res = await appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/event-media-drafts/${encodeURIComponent(draftId)}`);
      if (!isCurrentRequest()) return;
      phoneDraftMedia.value = res.items ?? [];
    } catch {
      // Draft refresh is best-effort while the phone upload page is active.
    }
  } finally {
    phoneRefreshInFlight = false;
  }
};

const phonePolling = useForegroundPolling({
  isActive: () => {
    phoneNowTick.value = Date.now();
    return Boolean(open.value && phoneSession.value && phoneNowTick.value < phoneSession.value.expiresAt);
  },
  poll: async () => {
    await refreshPhoneDraftMedia();
    return mediaSignature(existingMedia.value) + mediaSignature(phoneDraftMedia.value);
  }
});

function startPhonePolling() { phonePolling.start(); }
function stopPhonePolling() { phonePolling.stop(); }

async function startPhoneUpload(opts: { force?: boolean } = {}) {
  const draftId = phoneDraftId.value;
  if (!draftId) return;
  const force = !!opts.force;
  const existingSession = phoneSession.value;
  const targetTitle = title.value.trim() || null;
  const targetId = props.mode === 'edit' ? props.event?.id ?? null : null;
  const hasPackedToken = existingSession?.token.startsWith('1~') ?? false;
  if (!force && hasPackedToken && existingSession && existingSession.targetTitle === targetTitle && existingSession.targetId === targetId && Date.now() < existingSession.expiresAt - 10_000) return;

  phoneSessionCreating.value = true;
  phoneSessionError.value = null;
  try {
    const res = await appApi.fetchApi<{ token: string; uploadUrl: string; expiresAt: number }>('/api/media/upload-session', {
      method: 'POST',
      body: {
        scope: 'story-event-draft',
        draftId,
        targetKind: 'memory',
        targetTitle: targetTitle ?? undefined,
        targetId: targetId ?? undefined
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
    phoneSession.value = { token: res.token, uploadUrl: res.uploadUrl, expiresAt: res.expiresAt, absoluteUrl: abs, targetTitle, targetId };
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
  if (isReadonlyExample.value) return;
  if (attachingMedia.value) return;
  if (mediaCount.value >= MAX_DAY_MEDIA_ITEMS) {
    toast.add({ title: 'Media limit reached', description: mediaItemLimitMessage('memory'), color: 'warning' });
    return;
  }
  if (!await billingPaywall.admit({
    resource: 'storage_bytes', action: 'media', onUnlocked: openPhoneUploadDialog
  })) return;
  phoneSessionError.value = null;
  phoneDialogOpen.value = true;
  void startPhoneUpload();
}

function choosePhoneUpload() {
  addMediaPopoverOpen.value = false;
  queueMicrotask(() => void openPhoneUploadDialog());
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
  const res = await appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/event-media-drafts/${encodeURIComponent(draftId)}/media/${encodeURIComponent(mediaId)}`, {
    method: 'DELETE'
  });
  phoneDraftMedia.value = res.items ?? [];
};

const removeExistingMedia = async (mediaId: string) => {
  const eventId = props.event?.id;
  if (props.mode !== 'edit' || !eventId) return;

  const previous = existingMedia.value;
  if (!previous.some((item) => item.id === mediaId)) return;

  const optimistic = previous.filter((item) => item.id !== mediaId);
  liveMedia.value = optimistic;
  emit('phone-media-attached', eventId, optimistic);

  try {
    const res = await appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/events/${encodeURIComponent(eventId)}/media/${encodeURIComponent(mediaId)}`, {
      method: 'DELETE'
    });
    const items = res.items ?? [];
    liveMedia.value = items;
    emit('phone-media-attached', eventId, items);
  } catch (err: any) {
    liveMedia.value = previous;
    emit('phone-media-attached', eventId, previous);
    toast.add({ title: 'Could not remove media', description: err?.statusMessage ?? err?.message ?? '' });
  }
};

function orderByIds<T extends { id: string }>(items: T[], ids: string[]) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const seen = new Set<string>();
  const ordered: T[] = [];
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

const reorderDraftFiles = (ids: string[]) => {
  draftFiles.value = orderByIds(draftFiles.value, ids);
};

const reorderPhoneDraftMedia = async (ids: string[]) => {
  const draftId = phoneDraftId.value;
  if (!draftId) return;
  const previous = phoneDraftMedia.value;
  phoneDraftMedia.value = orderByIds(previous, ids);
  try {
    const res = await appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/event-media-drafts/${encodeURIComponent(draftId)}/order`, {
      method: 'PUT',
      body: { mediaIds: ids }
    });
    phoneDraftMedia.value = res.items ?? [];
  } catch (err: any) {
    phoneDraftMedia.value = previous;
    toast.add({ title: 'Could not reorder media', description: err?.statusMessage ?? err?.message ?? '' });
  }
};

const reorderExistingMedia = async (ids: string[]) => {
  const eventId = props.event?.id;
  if (props.mode !== 'edit' || !eventId) return;

  const previous = existingMedia.value;
  const optimistic = orderByIds(previous, ids);
  liveMedia.value = optimistic;
  emit('phone-media-attached', eventId, optimistic);

  try {
    const res = await appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/events/${encodeURIComponent(eventId)}/media/order`, {
      method: 'PUT',
      body: { mediaIds: ids }
    });
    const items = res.items ?? [];
    liveMedia.value = items;
    emit('phone-media-attached', eventId, items);
  } catch (err: any) {
    liveMedia.value = previous;
    emit('phone-media-attached', eventId, previous);
    toast.add({ title: 'Could not reorder media', description: err?.statusMessage ?? err?.message ?? '' });
  }
};

const discardPhoneDraft = async () => {
  const draftId = phoneDraftId.value;
  if (!draftId || completedSave.value) return;
  if (!phoneDraftMedia.value.length && !phoneSession.value) return;
  await appApi.fetchApi(`/api/story/event-media-drafts/${encodeURIComponent(draftId)}`, { method: 'DELETE' }).catch(() => {});
  phoneDraftMedia.value = [];
};

function buildEventPayload(): EventFormPayload | null {
  const dateInput = storyDateInputSchema.safeParse(eventDateInput.value);
  if (!dateInput.success) return null;
  eventDate.value = projectStoryDate(dateInput.data, 'event');
  eventDatePrecision.value = dateInput.data.precision;
  const parsed = schema.safeParse({
    title: title.value.trim(),
    eventDate: eventDate.value
  });
  if (!parsed.success) return null;

  return {
    title: parsed.data.title,
    eventDate: parsed.data.eventDate,
    eventDatePrecision: eventDatePrecision.value,
    categoryId: categoryId.value,
    colorKey: resolveColorKey(),
    description: description.value.trim() ? description.value.trim().slice(0, STORY_FORM_DESCRIPTION_MAX_LENGTH) : null
  };
}

function buildEventDraftPayload(): EventDraftFormPayload {
  const dateInput = storyDateInputSchema.safeParse(eventDateInput.value);
  return {
    title: title.value.trim(),
    eventDate: dateInput.success ? projectStoryDate(dateInput.data, 'event') : null,
    eventDatePrecision: dateInput.success ? dateInput.data.precision : null,
    categoryId: categoryId.value,
    colorKey: resolveColorKey(),
    description: description.value.trim() || null
  };
}

const persistedEventSignature = computed(() => props.event
  ? eventPayloadSignature({
      title: props.event.title,
      eventDate: props.event.eventDate,
      eventDatePrecision: props.event.eventDatePrecision,
      categoryId: props.event.categoryId ?? null,
      colorKey: storyCategoryColorKey(storyCategories.value, props.event.categoryId, props.event.colorKey),
      description: props.event.description?.trim() || null
    })
  : null);
const exportHasUnsavedChanges = computed(() => props.mode === 'edit' && Boolean(
  draftFiles.value.length
  || phoneDraftMedia.value.length
  || eventPayloadSignature(buildEventPayload()) !== persistedEventSignature.value
));
const exportBlockedReason = computed(() => exportHasUnsavedChanges.value ? 'Save changes before downloading.' : 'Download story card');
const exportCategory = computed(() => resolveStoryCategory(storyCategories.value, props.event?.categoryId));
const exportCategoryColor = computed(() => storySwatchColorValue(storyCategoryColorKey(storyCategories.value, props.event?.categoryId, props.event?.colorKey)));

function emitEventSave(options: { close: boolean; includeMedia: boolean }) {
  if (isReadonlyExample.value) return false;
  if (props.mode === 'draft') {
    emit('save', { draft: buildEventDraftPayload(), close: true });
    return true;
  }
  const payload = buildEventPayload();
  if (!payload) return false;

  if (props.mode === 'edit' && props.event) {
    const signature = eventPayloadSignature(payload);
    if (!options.includeMedia && signature === lastEmittedEventSignature) return true;
    lastEmittedEventSignature = signature;
    emit('save', {
      id: props.event.id,
      patch: payload,
      addMediaFiles: options.includeMedia
        ? draftFiles.value.map((item) => ({ id: item.id, file: item.file }))
        : undefined,
      close: options.close
    });
  } else {
    const addMediaFiles = draftFiles.value.map((item) => ({ id: item.id, file: item.file }));
    const draftId = phoneDraftMedia.value.length ? phoneDraftId.value : null;
    if (options.includeMedia && draftId) completedSave.value = true;
    emit('save', {
      create: { ...payload, id: createAttemptId.value },
      addMediaFiles,
      phoneDraftId: draftId,
      close: true
    });
  }
  return true;
}

function emitEventAutosave() {
  if (props.mode !== 'edit') return;
  void emitEventSave({ close: false, includeMedia: false });
}

function queueEventAutosave() {
  if (props.mode !== 'edit' || isApplyingEventState || isReadonlyExample.value) return;
  clearEditAutosaveTimer();
  editAutosaveTimer = setTimeout(() => {
    editAutosaveTimer = null;
    emitEventAutosave();
  }, EDIT_AUTOSAVE_DELAY_MS);
}

const handleClose = () => {
  if (props.saving || attachingMedia.value) return;
  clearEditAutosaveTimer();
  if (props.mode === 'edit' && !isReadonlyExample.value) {
    void emitEventSave({ close: false, includeMedia: false });
  }
  open.value = false;
};

const handleSave = () => {
  if (isReadonlyExample.value) return;
  didAttemptSubmit.value = true;
  error.value = null;

  if (attachingMedia.value) {
    error.value = 'Wait for the current media upload to finish.';
    return;
  }

  if (titleInvalid.value || eventDateInvalid.value) {
    void focusStoryInvalidField(formRoot.value);
    return;
  }
  if (props.mode === 'draft') {
    emitEventSave({ close: true, includeMedia: false });
    emit('update:open', false);
    return;
  }

  if (!buildEventPayload()) {
    const parsed = schema.safeParse({ title: title.value.trim(), eventDate: eventDate.value });
    error.value = parsed.success ? 'Invalid values' : parsed.error.issues[0]?.message ?? 'Invalid values';
    return;
  }

  const didEmit = emitEventSave({ close: true, includeMedia: true });
  if (!didEmit) return;

};

const handleDelete = () => {
  if (isReadonlyExample.value) return;
  if (!props.event) return;
  emit('delete', props.event.id);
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

watch(
  [title, eventDateInput, categoryId, description],
  () => queueEventAutosave()
);
</script>

<template>
  <StoryModalHost
    v-model:open="open"
    :embedded="embedded"
    :title="isReadonlyExample ? 'Example Memory' : mode === 'create' ? 'New Memory' : 'Edit Memory'"
    :description="isReadonlyExample ? 'View this example memory.' : mode === 'draft' ? 'Update this Life Setup proposal.' : mode === 'edit' ? 'Update memory details and media.' : 'Capture a memory with optional media.'"
    :close="false"
    :content="modalContentOptions"
    :ui="{ header: 'sr-only', content: modalContentClass, body: '!p-0' }"
  >
    <template #body>
      <div ref="formRoot" class="w-full overflow-visible">
        <input
          v-if="mode !== 'draft' && !isReadonlyExample"
          ref="uploadInputEl"
          type="file"
          class="absolute pointer-events-none h-px w-px opacity-0 -z-10"
          :accept="MEDIA_UPLOAD_ACCEPT"
          multiple
          tabindex="-1"
          aria-hidden="true"
          @change="onFilesPicked"
        >

        <div :class="modalShellClass" @click.self="handleClose">
          <div class="relative w-full md:w-[27rem] md:self-start">
            <div :class="coreSurfaceClass">
              <div class="relative overflow-hidden bg-default/95">
                <div class="flex h-16 items-center justify-between gap-4 px-4 sm:px-5">
                  <div class="min-w-0">
                    <p class="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">Memory</p>
                    <h3 class="truncate text-base font-semibold text-default">{{ modalHeaderTitle }}</h3>
                  </div>
                  <div class="flex shrink-0 items-center gap-1">
                    <UTooltip v-if="mode === 'edit' && event && !isReadonlyExample" :text="exportBlockedReason">
                      <span class="inline-flex">
                        <UButton icon="i-lucide-download" variant="ghost" color="neutral" aria-label="Download memory card" :disabled="exportHasUnsavedChanges" @click="exportPreviewOpen = true" />
                      </span>
                    </UTooltip>
                    <UButton icon="i-lucide-x" variant="ghost" color="error" class="web-close-x" aria-label="Close memory composer" @click="handleClose" />
                  </div>
                </div>
              </div>

              <ExampleReadonlyNotice
                v-if="isReadonlyExample"
                action-label="Add memory"
                dismissible
                dismiss-label="Hide example memory and phase"
                @action="emit('create-from-example')"
                @dismiss="emit('dismiss-example')"
              />

              <div class="flex flex-col gap-4 px-4 py-4 sm:px-5" :class="mode === 'draft' ? 'min-h-0 flex-1 overflow-y-auto overscroll-contain' : ''">
                <StoryKindSwitch
                  v-if="allowKindChange && !isReadonlyExample"
                  :model-value="'memory'"
                  @update:model-value="$event === 'phase' && emit('change-kind', 'phase', buildEventDraftPayload())"
                />
                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div class="space-y-2" :data-story-invalid="titleInvalid || undefined">
                    <label class="block text-[10px] font-semibold uppercase tracking-[0.12em]" :class="titleInvalid ? 'text-error' : 'text-muted'">Title</label>
                    <UInput
                      v-model="title"
                      :maxlength="STORY_FORM_TITLE_MAX_LENGTH"
                      :aria-invalid="titleInvalid"
                      aria-required="true"
                      :disabled="isReadonlyExample"
                      variant="ghost"
                      class="w-full"
                      :ui="{ base: ['h-10 min-h-10 rounded-md border-transparent bg-default/95 px-3.5 text-sm leading-6 shadow-none hover:!bg-default/95 focus:!bg-default/95', titleInvalid ? '!ring-2 !ring-error' : '!ring-0 focus-visible:!ring-0'].join(' ') }"
                    />
                    <span v-if="titleInvalid" class="sr-only">Required title</span>
                  </div>
                  <div class="space-y-2">
                    <label class="block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Category</label>
                    <StoryCategoryPicker
                      v-model="categoryId"
                      :used-category-ids="usedCategoryIds"
                      :allow-edit="mode !== 'draft'"
                      :disabled="isReadonlyExample"
                      @category-deleted="emit('category-deleted', $event)"
                    />
                  </div>
                </div>

                <div>
                  <StorySetupDateField v-model="eventDateInput" label="Date" label-class="block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted" required :disabled="isReadonlyExample" :invalid="eventDateInvalid" :max-date="todayKey()" />
                </div>

                <div class="space-y-2">
                  <label class="block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Notes</label>
                  <UTextarea
                    v-model="description"
                    :rows="4"
                    :maxlength="STORY_FORM_DESCRIPTION_MAX_LENGTH"
                    :disabled="isReadonlyExample"
                    autoresize
                    variant="ghost"
                    class="w-full"
                    :ui="{ base: 'rounded-md border-transparent !ring-0 bg-default/95 px-3.5 py-3 text-sm leading-6 shadow-none hover:!bg-default/95 focus:!bg-default/95 focus:ring-0 focus-visible:!ring-0' }"
                  />
                </div>

                <p v-if="mode === 'draft'" class="rounded-md border border-default bg-default/70 px-3 py-2 text-xs leading-5 text-muted">
                  You can add photos and videos after adding this item to My Story.
                </p>

                <div v-if="mode !== 'draft' && !isReadonlyExample" class="flex justify-center">
                  <UPopover v-model:open="addMediaPopoverOpen" :content="{ side: 'bottom', align: 'center', sideOffset: 6 }">
                    <AppButton
                      trailing-icon="i-lucide-chevron-down"
                    >
                      Add media
                    </AppButton>
                    <template #content>
                      <div class="w-44 space-y-1 p-1.5">
                        <button
                          type="button"
                          class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-default transition-colors hover:bg-muted/20"
                          @click="choosePhoneUpload"
                        >
                          <UIcon name="i-lucide-smartphone" class="h-4 w-4 text-primary" />
                          <span>From phone</span>
                        </button>
                        <button
                          type="button"
                          class="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-default transition-colors hover:bg-muted/20"
                          @click="chooseComputerUpload"
                        >
                          <UIcon name="i-lucide-computer" class="h-4 w-4 text-primary" />
                          <span>From computer</span>
                        </button>
                      </div>
                    </template>
                  </UPopover>
                </div>

                <UAlert v-if="error" color="error" variant="soft" :title="error" />
              </div>

              <div v-if="!isReadonlyExample" class="flex items-center justify-between border-t border-default bg-default/95 px-4 py-3 sm:px-5">
                <UButton v-if="mode === 'edit'" color="error" variant="ghost" @click="handleDelete">Delete</UButton>
                <div v-else />
                <div class="flex items-center gap-2">
                  <UButton v-if="mode !== 'edit'" variant="ghost" color="neutral" @click="handleClose">Cancel</UButton>
                  <AppButton :loading="Boolean(saving)" :disabled="attachingMedia || Boolean(saving)" @click="handleSave">
                    {{ mode === 'create' ? 'Create' : 'Done' }}
                  </AppButton>
                </div>
              </div>
            </div>
          </div>

          <StoryMediaRail
            v-if="hasMediaRail"
            :panel-class="extensionPanelClass"
            :existing-media="existingMedia"
            :draft-files="draftFiles"
            :phone-draft-media="phoneDraftMedia"
            :progress="mediaProgress"
            :readonly="isReadonlyExample"
            @add-computer="openComputerUpload"
            @add-phone="openPhoneUploadDialog"
            @remove-existing="removeExistingMedia"
            @remove-draft="removeDraftFile"
            @remove-phone="removePhoneDraftMedia"
            @reorder-existing="reorderExistingMedia"
            @reorder-draft="reorderDraftFiles"
            @reorder-phone="reorderPhoneDraftMedia"
            @dismiss-progress="emit('clear-media-progress')"
          />
        </div>
      </div>
    </template>
  </StoryModalHost>

  <StoryExportModal
    v-if="mode === 'edit' && event && !isReadonlyExample"
    v-model:open="exportPreviewOpen"
    kind="memory"
    :item="event"
    :category-label="exportCategory?.label"
    :category-color="exportCategoryColor"
  />

  <UModal
    v-if="mode !== 'draft' && !isReadonlyExample"
    v-model:open="phoneDialogOpen"
    :close="false"
    :ui="{ content: 'sm:max-w-lg' }"
  >
    <template #header>
      <div class="w-full space-y-1">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-base font-semibold text-highlighted">Upload from phone</h2>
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
        <p class="text-sm text-muted">Scan the QR code or open the link on your phone. Keep this memory modal open for live updates.</p>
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

        <div v-if="phoneSessionError" class="flex justify-end">
          <UButton size="sm" color="neutral" variant="outline" icon="i-lucide-refresh-cw" @click="regeneratePhoneUploadLink">
            Try again
          </UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>
