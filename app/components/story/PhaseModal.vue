<script setup lang="ts">
import { focusStoryInvalidField } from '~/utils/focusStoryInvalidField';
import { useToast } from '@nuxt/ui/composables/useToast';
import { z } from 'zod';
import type { StoryEventMediaItem, StoryPhase } from '~~/lib/domain/story';
import { resolveStoryCategory, storyCategoryColorKey } from '~~/lib/domain/story';
import { dateKeySchema } from '~~/lib/domain/appData';
import { projectStoryDate, storyDateInputSchema, storyDateValueFromProjection, type StoryDateInput, type StoryDatePrecision } from '~~/lib/domain/storyDates';
import { evaluateStoryPhaseDateRules, evaluateStoryPhaseRules } from '~~/lib/domain/storyPhaseRules';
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

type PhaseFormPayload = {
  id?: string;
  title: string;
  startDate: string;
  startDatePrecision: StoryDatePrecision;
  endDate: string | null;
  endDatePrecision: StoryDatePrecision | null;
  categoryId: string | null;
  colorKey: string;
  description: string | null;
};

type DraftPhaseEndState = 'ongoing' | 'ended' | 'unknown';
type PhaseDraftFormPayload = Omit<PhaseFormPayload, 'startDate' | 'startDatePrecision'> & {
  startDate: string | null;
  startDatePrecision: StoryDatePrecision | null;
  phaseEndState: DraftPhaseEndState;
};

type PhoneSession = {
  token: string;
  uploadUrl: string;
  absoluteUrl: string;
  expiresAt: number;
  targetTitle: string | null;
  targetId: string | null;
};

const props = defineProps<{
  open: boolean;
  mode: 'create' | 'edit' | 'draft';
  phase?: StoryPhase | null;
  defaultStartDate?: string | null;
  defaultDraft?: {
    title?: string;
    startDate?: string | null;
    startDatePrecision?: StoryDatePrecision;
    endDate?: string | null;
    endDatePrecision?: StoryDatePrecision | null;
    phaseEndState?: DraftPhaseEndState;
    categoryId?: string | null;
    colorKey?: string;
    description?: string | null;
  } | null;
  phases: StoryPhase[];
  usedCategoryIds?: string[];
  saving?: boolean;
  mediaProgress?: MediaUploadProgressState | null;
  submitError?: string | null;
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
    create?: PhaseFormPayload;
    patch?: Partial<PhaseFormPayload>;
    draft?: PhaseDraftFormPayload;
    addMediaFiles?: Array<{ id: string; file: File }>;
    phoneDraftId?: string | null;
    close?: boolean;
  }];
  'attach-media': [phaseId: string, files: Array<{ id: string; file: File }>, completed: (success: boolean) => void];
  delete: [id: string];
  'phone-media-attached': [phaseId: string, items: StoryEventMediaItem[]];
  'category-deleted': [categoryId: string];
  'change-kind': [kind: 'memory', draft: PhaseDraftFormPayload];
  'clear-media-progress': [];
}>();

const open = computed({
  get: () => props.open,
  set: (value) => emit('update:open', value)
});
const { storyCategories } = useUserPreferences();
const isReadonlyExample = computed(() => props.readonlyExample === true);

const title = ref('');
const startDate = ref('');
const startDatePrecision = ref<StoryDatePrecision>('day');
const endDate = ref<string>('');
const endDatePrecision = ref<StoryDatePrecision>('day');
const startDateInput = ref<StoryDateInput | null>(null);
const endDateInput = ref<StoryDateInput | null>(null);
const isOngoing = ref(false);
const draftPhaseEndState = ref<DraftPhaseEndState>('unknown');
const categoryId = ref<string | null>(null);
const colorKey = ref('violet');
const description = ref<string>('');
const didAttemptSubmit = ref(false);
const error = ref<string | null>(null);
const exportPreviewOpen = ref(false);
const lastAutoEndDate = ref<string | null>(null);
let isApplyingAutoEndDate = false;
const draftFiles = ref<DraftMediaFile[]>([]);
const uploadInputEl = ref<HTMLInputElement | null>(null);
const toast = useToast();
const { fetchMediaUploadSessionStatus } = useMediaUploadSessionStatus();
const liveMedia = ref<StoryEventMediaItem[] | null>(null);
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
let isApplyingPhaseState = false;
const EDIT_AUTOSAVE_DELAY_MS = 650;
let phoneRefreshRequestId = 0;
let appliedFormKey: string | null = null;
let lastEmittedPhaseSignature: string | null = null;

onBeforeUnmount(() => {
  clearDraftFiles();
  stopPhonePolling();
  clearEditAutosaveTimer();
});

const existingMedia = computed(() => liveMedia.value ?? props.phase?.media ?? []);
const mediaCount = computed(() => existingMedia.value.length + draftFiles.value.length + phoneDraftMedia.value.length);
const hasMediaRail = computed(() => props.mode !== 'draft'
  && (existingMedia.value.length > 0 || draftFiles.value.length > 0 || phoneDraftMedia.value.length > 0));
const resolvedCategoryColorKey = computed(() => (
  categoryId.value ? storyCategoryColorKey(storyCategories.value, categoryId.value, colorKey.value) : 'neutral'
));
const modalHeaderTitle = computed(() => {
  const value = title.value.trim();
  return value || 'New Phase';
});

const mediaSignature = (items: StoryEventMediaItem[]) => (
  items.map((item) => `${item.id}:${item.updatedAt}:${item.thumbUrl}`).join('|')
);
const phasePayloadSignature = (payload: PhaseFormPayload | null) => (
  payload
    ? JSON.stringify([
        payload.title,
        payload.startDate,
        payload.startDatePrecision,
        payload.endDate,
        payload.endDatePrecision,
        payload.categoryId,
        payload.colorKey,
        payload.description
      ])
    : null
);

const applyExistingMedia = (phaseId: string, items: StoryEventMediaItem[]) => {
  if (mediaSignature(existingMedia.value) === mediaSignature(items)) return;
  liveMedia.value = items;
  emit('phone-media-attached', phaseId, items);
};

watch(
  () => props.phase?.media ?? [],
  (items) => {
    if (!open.value || props.mode !== 'edit' || !props.phase) return;
    const nextItems = items ?? [];
    if (mediaSignature(existingMedia.value) === mediaSignature(nextItems)) return;
    liveMedia.value = nextItems;
  }
);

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
      ? 'relative z-10 flex max-h-[78dvh] flex-col overflow-hidden rounded-l-[1.25rem] rounded-r-none bg-[color:var(--habit-modal-flat-bg)] shadow-xl md:shadow-none md:after:pointer-events-none md:after:absolute md:after:bottom-0 md:after:top-0 md:after:w-px md:after:bg-[color:var(--app-soft-secondary-bg)]'
      : 'flex max-h-[78dvh] flex-col overflow-hidden rounded-[1.25rem] bg-[color:var(--habit-modal-flat-bg)] shadow-xl'
));
const extensionPanelClass = 'flex min-h-0 flex-1 flex-col overflow-hidden rounded-[1.25rem] bg-[color:var(--habit-modal-flat-bg)] shadow-xl md:h-[78dvh] md:max-h-[78dvh] md:rounded-tl-none md:shadow-none';

const encodeFileId = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2);
const formKey = computed(() => (
  props.mode === 'edit'
    ? `edit:${props.phase?.id ?? 'pending'}`
    : [
        props.mode,
        props.defaultStartDate ?? '',
        props.defaultDraft?.title ?? '',
        props.defaultDraft?.startDate ?? '',
        props.defaultDraft?.startDatePrecision ?? '',
        props.defaultDraft?.endDate ?? '',
        props.defaultDraft?.endDatePrecision ?? '',
        props.defaultDraft?.phaseEndState ?? '',
        props.defaultDraft?.categoryId ?? '',
        props.defaultDraft?.description ?? ''
      ].join(':')
));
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

function clearEditAutosaveTimer() {
  if (!editAutosaveTimer) return;
  clearTimeout(editAutosaveTimer);
  editAutosaveTimer = null;
}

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
const clampDateKeyToToday = (key: string) => {
  if (!dateKeySchema.safeParse(key).success) return '';
  const today = todayKey();
  return key > today ? today : key;
};
const defaultEndDateForStart = (startKey: string) => {
  if (!dateKeySchema.safeParse(startKey).success) return '';
  const oneYearOnward = addYearsToKey(startKey, 1);
  return ongoingAllowedForStart(startKey) ? todayKey() : oneYearOnward;
};
const ongoingAllowedForStart = (startKey: string) => {
  if (!dateKeySchema.safeParse(startKey).success) return false;
  return startKey <= todayKey();
};
const setAutoEndDateForStart = (startKey: string) => {
  const nextEndDate = defaultEndDateForStart(startKey);
  if (!nextEndDate) return;
  isApplyingAutoEndDate = true;
  endDate.value = nextEndDate;
  endDatePrecision.value = 'day';
  endDateInput.value = { value: nextEndDate, precision: 'day' };
  lastAutoEndDate.value = nextEndDate;
  queueMicrotask(() => {
    isApplyingAutoEndDate = false;
  });
};
const applyStartDateAutomation = (startKey: string) => {
  if (!dateKeySchema.safeParse(startKey).success) return;
  if (!isOngoing.value && endDate.value) return;
  setAutoEndDateForStart(startKey);
  isOngoing.value = ongoingAllowedForStart(startKey);
};

watch(
  [() => props.open, () => formKey.value],
  ([isOpen, key]) => {
    if (!isOpen) {
      appliedFormKey = null;
      return;
    }
    if (appliedFormKey === key) return;
    appliedFormKey = key;

    isApplyingPhaseState = true;
    didAttemptSubmit.value = false;
    error.value = null;
    completedSave.value = false;
    createAttemptId.value = crypto.randomUUID();
    lastEmittedPhaseSignature = null;
    startDateInput.value = null;
    endDateInput.value = null;
    clearDraftFiles();
    liveMedia.value = null;
    const targetId = props.mode === 'edit' ? props.phase?.id ?? null : null;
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

    if (props.mode === 'edit' && props.phase) {
      const phaseStartDate = dateKeySchema.safeParse(props.phase.startDate).success ? props.phase.startDate : todayKey();
      title.value = props.phase.title;
      startDate.value = phaseStartDate;
      startDatePrecision.value = props.phase.startDatePrecision;
      startDateInput.value = { value: storyDateValueFromProjection(phaseStartDate, props.phase.startDatePrecision), precision: props.phase.startDatePrecision };
      if (props.phase.endDate) {
        endDate.value = props.phase.endDate;
        endDatePrecision.value = props.phase.endDatePrecision ?? 'day';
        endDateInput.value = { value: storyDateValueFromProjection(endDate.value, endDatePrecision.value), precision: endDatePrecision.value };
        isOngoing.value = false;
      } else {
        endDate.value = defaultEndDateForStart(phaseStartDate);
        endDatePrecision.value = 'day';
        endDateInput.value = { value: endDate.value, precision: 'day' };
        isOngoing.value = ongoingAllowedForStart(phaseStartDate);
      }
      lastAutoEndDate.value = null;
      categoryId.value = props.phase.categoryId ?? null;
      colorKey.value = props.phase.colorKey || 'violet';
      description.value = props.phase.description ?? '';
      queueMicrotask(() => {
        lastEmittedPhaseSignature = phasePayloadSignature(buildPhasePayload());
        isApplyingPhaseState = false;
      });
    } else if (props.mode === 'draft') {
      const draftStartDate = props.defaultDraft?.startDate;
      const startIsValid = dateKeySchema.safeParse(draftStartDate).success;
      title.value = props.defaultDraft?.title?.trim() ?? '';
      startDate.value = startIsValid ? draftStartDate! : '';
      startDatePrecision.value = props.defaultDraft?.startDatePrecision ?? 'day';
      startDateInput.value = startIsValid
        ? { value: storyDateValueFromProjection(startDate.value, startDatePrecision.value), precision: startDatePrecision.value }
        : null;
      draftPhaseEndState.value = props.defaultDraft?.phaseEndState ?? 'unknown';
      const draftEndDate = props.defaultDraft?.endDate;
      const endIsValid = dateKeySchema.safeParse(draftEndDate).success;
      endDate.value = endIsValid ? draftEndDate! : '';
      endDatePrecision.value = props.defaultDraft?.endDatePrecision ?? 'day';
      endDateInput.value = endIsValid
        ? { value: storyDateValueFromProjection(endDate.value, endDatePrecision.value), precision: endDatePrecision.value }
        : null;
      isOngoing.value = draftPhaseEndState.value === 'ongoing';
      lastAutoEndDate.value = null;
      categoryId.value = props.defaultDraft?.categoryId ?? null;
      colorKey.value = props.defaultDraft?.colorKey ?? 'neutral';
      description.value = props.defaultDraft?.description?.trim() ?? '';
      queueMicrotask(() => {
        isApplyingPhaseState = false;
      });
    } else {
      title.value = '';
      startDate.value = todayKey();
      startDatePrecision.value = 'day';
      endDatePrecision.value = 'day';
      startDateInput.value = { value: startDate.value, precision: 'day' };
      isOngoing.value = true;
      setAutoEndDateForStart(startDate.value);
      categoryId.value = null;
      colorKey.value = 'neutral';
      description.value = '';
      queueMicrotask(() => {
        isApplyingPhaseState = false;
      });
    }
  },
  { immediate: true }
);

const schema = z.object({
  title: z.string().min(1).max(STORY_FORM_TITLE_MAX_LENGTH),
  startDate: dateKeySchema,
  endDate: dateKeySchema.nullable()
}).refine((data) => {
  if (!data.endDate) return true;
  return data.endDate >= data.startDate;
}, { message: 'End date must be on/after start date' });

const formRoot = ref<HTMLElement | null>(null);
const showRequiredErrors = computed(() => didAttemptSubmit.value);
const titleInvalid = computed(() => showRequiredErrors.value && title.value.trim().length === 0);
const startDateInvalid = computed(() => showRequiredErrors.value && !storyDateInputSchema.safeParse(startDateInput.value).success);
const endDateInvalid = computed(() => showRequiredErrors.value
  && (props.mode === 'draft' ? draftPhaseEndState.value === 'ended' : !isOngoing.value)
  && !storyDateInputSchema.safeParse(endDateInput.value).success);
const phaseEndStateInvalid = computed(() => props.mode === 'draft' && showRequiredErrors.value && draftPhaseEndState.value === 'unknown');
const canUseOngoingForStart = computed(() => ongoingAllowedForStart(startDate.value));
const phaseHasNoEnd = computed(() => props.mode === 'draft'
  ? draftPhaseEndState.value !== 'ended'
  : isOngoing.value);

const phaseRuleEvaluation = computed(() => {
  if (props.mode === 'draft') {
    const parsedStart = storyDateInputSchema.safeParse(startDateInput.value);
    const parsedEnd = draftPhaseEndState.value === 'ended'
      ? storyDateInputSchema.safeParse(endDateInput.value)
      : null;
    if (!parsedStart.success || (parsedEnd && !parsedEnd.success)) {
      return { blockingMessage: null, advisoryMessage: null, durationDays: null };
    }
    return evaluateStoryPhaseDateRules({
      startDate: projectStoryDate(parsedStart.data, 'start'),
      startDatePrecision: parsedStart.data.precision,
      endDate: parsedEnd?.success ? projectStoryDate(parsedEnd.data, 'end', todayKey()) : null,
      endDatePrecision: parsedEnd?.success ? parsedEnd.data.precision : null
    }, todayKey());
  }
  const parsed = schema.safeParse({
    title: title.value.trim(),
    startDate: startDate.value,
    endDate: phaseHasNoEnd.value ? null : (endDate.value ? endDate.value : null)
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
      startDatePrecision: startDatePrecision.value,
      endDate: parsed.data.endDate,
      endDatePrecision: parsed.data.endDate ? endDatePrecision.value : null
    },
    todayDate: todayKey()
  });
});

const visibleError = computed(() => error.value ?? props.submitError
  ?? (props.mode !== 'draft' || didAttemptSubmit.value ? phaseRuleEvaluation.value.blockingMessage : null));
const durationWarning = computed(() => phaseRuleEvaluation.value.blockingMessage ? null : phaseRuleEvaluation.value.advisoryMessage);

function openComputerUpload() {
  if (isReadonlyExample.value) return;
  if (attachingMedia.value) return;
  if (mediaCount.value >= MAX_DAY_MEDIA_ITEMS) {
    toast.add({ title: 'Media limit reached', description: mediaItemLimitMessage('phase'), color: 'warning' });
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
      description: mediaSelectionLimitMessage(remaining, 'phase'),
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
  if (props.mode === 'edit' && props.phase) {
    if (!buildPhasePayload()) {
      toast.add({ title: 'Save the phase details before adding media.' });
      for (const item of next) {
        try { URL.revokeObjectURL(item.previewUrl); } catch { /* ignore */ }
      }
      return;
    }
    draftFiles.value = [...draftFiles.value, ...next];
    attachingMedia.value = true;
    emit('attach-media', props.phase.id, next.map(({ id, file }) => ({ id, file })), (success) => {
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

        if (props.mode === 'edit' && props.phase?.id) {
          const phaseId = props.phase.id;
          let handled = false;
          if (res.targetId === phaseId && res.targetKind === 'phase' && res.targetItems) {
            applyExistingMedia(phaseId, res.targetItems);
            handled = true;
          }
          if (res.draftItems.length > 0) {
            const attachRes = await appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/event-media-drafts/${encodeURIComponent(draftId)}/attach`, {
              method: 'POST',
              body: { phaseId }
            });
            if (!isCurrentRequest()) return;
            phoneDraftMedia.value = [];
            applyExistingMedia(phaseId, attachRes.items ?? []);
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

    if (props.mode === 'edit' && props.phase?.id) {
      const phaseId = props.phase.id;
      const [targetResult, draftResult] = await Promise.allSettled([
        appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/phases/${encodeURIComponent(phaseId)}/media`),
        appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/event-media-drafts/${encodeURIComponent(draftId)}`)
      ]);
      if (!isCurrentRequest()) return;

      if (targetResult.status === 'fulfilled') {
        applyExistingMedia(phaseId, targetResult.value.items ?? []);
      }

      if (draftResult.status === 'fulfilled') {
        const draftItems = draftResult.value.items ?? [];
        if (draftItems.length > 0) {
          const attachRes = await appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/event-media-drafts/${encodeURIComponent(draftId)}/attach`, {
            method: 'POST',
            body: { phaseId }
          });
          if (!isCurrentRequest()) return;
          phoneDraftMedia.value = [];
          const items = attachRes.items ?? [];
          applyExistingMedia(phaseId, items);
        }
      }
      return;
    }

    try {
      const res = await appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/event-media-drafts/${encodeURIComponent(draftId)}`);
      const items = res.items ?? [];
      if (!isCurrentRequest()) return;
      phoneDraftMedia.value = items;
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
  const targetId = props.mode === 'edit' ? props.phase?.id ?? null : null;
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
        targetKind: 'phase',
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
    toast.add({ title: 'Media limit reached', description: mediaItemLimitMessage('phase'), color: 'warning' });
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
  const phaseId = props.phase?.id;
  if (props.mode !== 'edit' || !phaseId) return;

  const previous = existingMedia.value;
  if (!previous.some((item) => item.id === mediaId)) return;

  const optimistic = previous.filter((item) => item.id !== mediaId);
  liveMedia.value = optimistic;
  emit('phone-media-attached', phaseId, optimistic);

  try {
    const res = await appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/phases/${encodeURIComponent(phaseId)}/media/${encodeURIComponent(mediaId)}`, {
      method: 'DELETE'
    });
    const items = res.items ?? [];
    liveMedia.value = items;
    emit('phone-media-attached', phaseId, items);
  } catch (err: any) {
    liveMedia.value = previous;
    emit('phone-media-attached', phaseId, previous);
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
  const phaseId = props.phase?.id;
  if (props.mode !== 'edit' || !phaseId) return;

  const previous = existingMedia.value;
  const optimistic = orderByIds(previous, ids);
  liveMedia.value = optimistic;
  emit('phone-media-attached', phaseId, optimistic);

  try {
    const res = await appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/phases/${encodeURIComponent(phaseId)}/media/order`, {
      method: 'PUT',
      body: { mediaIds: ids }
    });
    const items = res.items ?? [];
    liveMedia.value = items;
    emit('phone-media-attached', phaseId, items);
  } catch (err: any) {
    liveMedia.value = previous;
    emit('phone-media-attached', phaseId, previous);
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

watch(isOngoing, (v) => {
  if (isApplyingPhaseState || props.mode === 'draft') return;
  if (v) {
    if (!ongoingAllowedForStart(startDate.value)) {
      isOngoing.value = false;
      return;
    }
    if (!endDate.value && dateKeySchema.safeParse(startDate.value).success) {
      setAutoEndDateForStart(startDate.value);
    }
    return;
  }
  if (!endDate.value && dateKeySchema.safeParse(startDate.value).success) {
    setAutoEndDateForStart(startDate.value);
  }
});

watch(draftPhaseEndState, (state) => {
  if (props.mode !== 'draft') return;
  isOngoing.value = state === 'ongoing';
});

watch(startDate, (value, previousValue) => {
  if (isApplyingPhaseState || props.mode === 'draft' || !dateKeySchema.safeParse(value).success) return;
  if (previousValue === value) return;
  const clampedValue = clampDateKeyToToday(value);
  if (clampedValue && clampedValue !== value) {
    startDate.value = clampedValue;
    return;
  }
  applyStartDateAutomation(value);
});

watch(startDateInput, (input) => {
  const parsed = storyDateInputSchema.safeParse(input);
  if (!parsed.success) { startDate.value = ''; return; }
  startDate.value = projectStoryDate(parsed.data, 'start');
  startDatePrecision.value = parsed.data.precision;
});

watch(endDateInput, (input) => {
  const parsed = storyDateInputSchema.safeParse(input);
  if (!parsed.success) { if (!isOngoing.value) endDate.value = ''; return; }
  endDate.value = projectStoryDate(parsed.data, 'end', todayKey());
  endDatePrecision.value = parsed.data.precision;
  if (props.mode === 'draft' && draftPhaseEndState.value === 'unknown') draftPhaseEndState.value = 'ended';
});

watch(endDate, (value) => {
  if (isApplyingPhaseState) return;
  const clampedValue = clampDateKeyToToday(value);
  if (clampedValue && clampedValue !== value) {
    endDate.value = clampedValue;
    return;
  }
  if (isApplyingAutoEndDate) return;
  if (value !== lastAutoEndDate.value) {
    lastAutoEndDate.value = null;
  }
});

const handleClose = () => {
  if (props.saving || attachingMedia.value) return;
  clearEditAutosaveTimer();
  if (props.mode === 'edit' && !isReadonlyExample.value) {
    void emitPhaseSave({ close: false, includeMedia: false });
  }
  open.value = false;
};

function buildPhasePayload(): PhaseFormPayload | null {
  const parsedStart = storyDateInputSchema.safeParse(startDateInput.value);
  const parsedEnd = phaseHasNoEnd.value ? null : storyDateInputSchema.safeParse(endDateInput.value);
  if (!parsedStart.success || (parsedEnd && !parsedEnd.success)) return null;
  startDate.value = projectStoryDate(parsedStart.data, 'start');
  startDatePrecision.value = parsedStart.data.precision;
  if (parsedEnd?.success) {
    endDate.value = projectStoryDate(parsedEnd.data, 'end', todayKey());
    endDatePrecision.value = parsedEnd.data.precision;
  }
  const parsed = schema.safeParse({
    title: title.value.trim(),
    startDate: startDate.value,
    endDate: phaseHasNoEnd.value ? null : (endDate.value ? endDate.value : null)
  });
  if (!parsed.success || phaseRuleEvaluation.value.blockingMessage) return null;

  return {
    title: parsed.data.title,
    startDate: parsed.data.startDate,
    startDatePrecision: startDatePrecision.value,
    endDate: parsed.data.endDate,
    endDatePrecision: parsed.data.endDate ? endDatePrecision.value : null,
    categoryId: categoryId.value,
    colorKey: resolvedCategoryColorKey.value,
    description: description.value.trim() ? description.value.trim().slice(0, STORY_FORM_DESCRIPTION_MAX_LENGTH) : null
  };
}

function buildPhaseDraftPayload(): PhaseDraftFormPayload {
  const parsedStart = storyDateInputSchema.safeParse(startDateInput.value);
  const parsedEnd = draftPhaseEndState.value === 'ended'
    ? storyDateInputSchema.safeParse(endDateInput.value)
    : null;
  return {
    title: title.value.trim(),
    startDate: parsedStart.success ? projectStoryDate(parsedStart.data, 'start') : null,
    startDatePrecision: parsedStart.success ? parsedStart.data.precision : null,
    endDate: parsedEnd?.success ? projectStoryDate(parsedEnd.data, 'end', todayKey()) : null,
    endDatePrecision: parsedEnd?.success ? parsedEnd.data.precision : null,
    phaseEndState: draftPhaseEndState.value,
    categoryId: categoryId.value,
    colorKey: resolvedCategoryColorKey.value,
    description: description.value.trim() || null
  };
}

const persistedPhaseSignature = computed(() => props.phase
  ? phasePayloadSignature({
      title: props.phase.title,
      startDate: props.phase.startDate,
      startDatePrecision: props.phase.startDatePrecision,
      endDate: props.phase.endDate,
      endDatePrecision: props.phase.endDatePrecision,
      categoryId: props.phase.categoryId ?? null,
      colorKey: storyCategoryColorKey(storyCategories.value, props.phase.categoryId, props.phase.colorKey),
      description: props.phase.description?.trim() || null
    })
  : null);
const exportHasUnsavedChanges = computed(() => props.mode === 'edit' && Boolean(
  draftFiles.value.length
  || phoneDraftMedia.value.length
  || phasePayloadSignature(buildPhasePayload()) !== persistedPhaseSignature.value
));
const exportBlockedReason = computed(() => exportHasUnsavedChanges.value ? 'Save changes before downloading.' : 'Download story card');
const exportCategory = computed(() => resolveStoryCategory(storyCategories.value, props.phase?.categoryId));
const exportCategoryColor = computed(() => storySwatchColorValue(storyCategoryColorKey(storyCategories.value, props.phase?.categoryId, props.phase?.colorKey)));

function emitPhaseSave(options: { close: boolean; includeMedia: boolean }) {
  if (isReadonlyExample.value) return false;
  if (props.mode === 'draft') {
    emit('save', { draft: buildPhaseDraftPayload(), close: true });
    return true;
  }
  const payload = buildPhasePayload();
  if (!payload) return false;

  if (props.mode === 'edit' && props.phase) {
    const signature = phasePayloadSignature(payload);
    if (!options.includeMedia && signature === lastEmittedPhaseSignature) return true;
    lastEmittedPhaseSignature = signature;
    emit('save', {
      id: props.phase.id,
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

function emitPhaseAutosave() {
  if (props.mode !== 'edit') return;
  void emitPhaseSave({ close: false, includeMedia: false });
}

function queuePhaseAutosave() {
  if (props.mode !== 'edit' || isApplyingPhaseState || isReadonlyExample.value) return;
  clearEditAutosaveTimer();
  editAutosaveTimer = setTimeout(() => {
    editAutosaveTimer = null;
    emitPhaseAutosave();
  }, EDIT_AUTOSAVE_DELAY_MS);
}

const handleSave = () => {
  if (isReadonlyExample.value) return;
  didAttemptSubmit.value = true;
  error.value = null;

  if (attachingMedia.value) {
    error.value = 'Wait for the current media upload to finish.';
    return;
  }

  if (titleInvalid.value || startDateInvalid.value || endDateInvalid.value || phaseEndStateInvalid.value) {
    void focusStoryInvalidField(formRoot.value);
    return;
  }
  if (phaseRuleEvaluation.value.blockingMessage) return;
  if (props.mode === 'draft') {
    emitPhaseSave({ close: true, includeMedia: false });
    emit('update:open', false);
    return;
  }

  if (!buildPhasePayload()) {
    const parsed = schema.safeParse({
      title: title.value.trim(),
      startDate: startDate.value,
      endDate: phaseHasNoEnd.value ? null : (endDate.value ? endDate.value : null)
    });
    error.value = parsed.success
      ? phaseRuleEvaluation.value.blockingMessage ?? 'Invalid values'
      : parsed.error.issues[0]?.message ?? 'Invalid values';
    return;
  }

  const didEmit = emitPhaseSave({ close: true, includeMedia: true });
  if (!didEmit) return;
};

const handleDelete = () => {
  if (isReadonlyExample.value) return;
  if (!props.phase) return;
  emit('delete', props.phase.id);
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
  [title, startDateInput, endDateInput, isOngoing, categoryId, description],
  () => queuePhaseAutosave()
);
</script>

<template>
  <StoryModalHost
    v-model:open="open"
    :embedded="embedded"
    :title="isReadonlyExample ? 'Example Phase' : mode === 'create' ? 'New Phase' : 'Edit Phase'"
    :description="isReadonlyExample ? 'View this example phase.' : mode === 'draft' ? 'Update this Life Setup proposal.' : 'Create or edit a story phase.'"
    :close="false"
    :content="modalContentOptions"
    :ui="{ header: 'sr-only', content: modalContentClass, body: '!overflow-visible !p-0' }"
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
              <div class="relative shrink-0 overflow-hidden bg-default/95">
                <div class="flex h-16 items-center justify-between gap-4 px-4 sm:px-5">
                  <div class="min-w-0">
                    <p class="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">Phase</p>
                    <h3 class="truncate text-base font-semibold text-default">{{ modalHeaderTitle }}</h3>
                  </div>
                  <div class="flex shrink-0 items-center gap-1">
                    <UTooltip v-if="mode === 'edit' && phase && !isReadonlyExample" :text="exportBlockedReason">
                      <span class="inline-flex">
                        <UButton icon="i-lucide-download" variant="ghost" color="neutral" aria-label="Download phase card" :disabled="exportHasUnsavedChanges" @click="exportPreviewOpen = true" />
                      </span>
                    </UTooltip>
                    <UButton icon="i-lucide-x" variant="ghost" color="error" class="web-close-x" aria-label="Close phase composer" @click="handleClose" />
                  </div>
                </div>
              </div>

              <ExampleReadonlyNotice
                v-if="isReadonlyExample"
                action-label="Add phase"
                dismissible
                dismiss-label="Hide example memory and phase"
                @action="emit('create-from-example')"
                @dismiss="emit('dismiss-example')"
              />

              <div class="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
                <div class="flex flex-col gap-4">
                  <StoryKindSwitch
                    v-if="allowKindChange && !isReadonlyExample"
                    :model-value="'phase'"
                    @update:model-value="$event === 'memory' && emit('change-kind', 'memory', buildPhaseDraftPayload())"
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

                  <div class="space-y-4">
                    <div>
                      <StorySetupDateField v-model="startDateInput" label="Start" label-class="block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted" required :disabled="isReadonlyExample" :invalid="startDateInvalid" :max-date="todayKey()" />
                    </div>
                    <div>
                      <StorySetupDateField
                        v-model="endDateInput"
                        label="End"
                        :required="!isOngoing"
                        label-class="block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted"
                        :disabled="isOngoing || isReadonlyExample"
                        :invalid="!isOngoing && (endDateInvalid || phaseEndStateInvalid)"
                        :max-date="todayKey()"
                      >
                        <template #after-label>
                          <div class="mb-2 flex items-center justify-start">
                            <label
                              class="flex items-center gap-2 text-xs text-muted"
                              :class="canUseOngoingForStart ? '' : 'opacity-50'"
                            >
                              <UCheckbox
                                v-model="isOngoing"
                                :disabled="!canUseOngoingForStart || isReadonlyExample"
                                @update:model-value="if ($event) draftPhaseEndState = 'ongoing'; else if (draftPhaseEndState === 'ongoing') draftPhaseEndState = 'ended';"
                              />
                              Ongoing
                            </label>
                          </div>
                        </template>
                      </StorySetupDateField>
                    </div>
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

                  <UAlert v-if="visibleError" color="error" variant="soft" :title="visibleError" />
                  <UAlert v-else-if="durationWarning" color="warning" variant="soft" :title="durationWarning" />
                </div>
              </div>

              <div v-if="!isReadonlyExample" class="flex shrink-0 items-center justify-between border-t border-default bg-default/95 px-4 py-3 sm:px-5">
                <UButton v-if="mode === 'edit'" color="error" variant="ghost" @click="handleDelete">Delete</UButton>
                <div v-else />
                <div class="flex items-center gap-2">
                  <UButton v-if="mode !== 'edit'" variant="ghost" color="neutral" @click="handleClose">Cancel</UButton>
                  <AppButton
                    :loading="Boolean(saving)"
                    :disabled="attachingMedia || Boolean(saving) || (mode !== 'draft' && !!phaseRuleEvaluation.blockingMessage)"
                    @click="handleSave"
                  >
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
    v-if="mode === 'edit' && phase && !isReadonlyExample"
    v-model:open="exportPreviewOpen"
    kind="phase"
    :item="phase"
    :category-label="exportCategory?.label"
    :category-color="exportCategoryColor"
  />

  <UModal
    v-if="mode !== 'draft' && !isReadonlyExample"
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
