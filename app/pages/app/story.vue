<script setup lang="ts">
import { useToast } from '@nuxt/ui/composables/useToast';
import { z } from 'zod';
import { defineAsyncComponent } from 'vue';
import { dateKeySchema } from '~~/lib/domain/appData';
import { buildStoryExampleEvent, buildStoryExamplePhase } from '~~/lib/domain/firstLoadExamples';
import type { StoryEvent, StoryEventMediaItem, StoryPhase } from '~~/lib/domain/story';
import type { StorySectionMode } from '~~/lib/domain/storySpineLayout';
import { extForType, normalizeMediaFile } from '~~/app/utils/mediaClient';
import type { MobileStoryEditorSave, MobileStorySelection } from '~/types/mobileStory';

type EventModalSavePayload = {
  id?: string;
  create?: {
    title: string;
    eventDate: string;
    categoryId: string | null;
    colorKey: string;
    description: string | null;
  };
  patch?: {
    title?: string;
    eventDate?: string;
    categoryId?: string | null;
    colorKey?: string;
    description?: string | null;
  };
  addMediaFiles?: File[];
  phoneDraftId?: string | null;
  close?: boolean;
};

type PhaseModalSavePayload = {
  id?: string;
  create?: {
    title: string;
    startDate: string;
    endDate: string | null;
    categoryId: string | null;
    colorKey: string;
    description: string | null;
  };
  patch?: {
    title?: string;
    startDate?: string;
    endDate?: string | null;
    categoryId?: string | null;
    colorKey?: string;
    description?: string | null;
  };
  addMediaFiles?: File[];
  phoneDraftId?: string | null;
  close?: boolean;
};

type StoryDeleteTarget = {
  kind: 'phase' | 'event';
  id: string;
  title: string;
};

const StoryDeleteConfirmModal = defineAsyncComponent(() => import('~/components/story/StoryDeleteConfirmModal.vue'));

definePageMeta({
  middleware: 'auth',
  appView: 'story'
});

const {
  storyBirthDate,
  storyTimeZone,
  storyDescriptionDisplayMode,
  storyCategories,
  storyLifeExpectancyYears,
  weekStartsOn,
  examplesDismissed,
  dismissExample,
  setStoryBirthDate,
  persistNow,
  loading: prefsLoading
} = useUserPreferences();
const { useMobileShell } = useMobileShellRuntime();
const supabaseUser = useSupabaseUser();
const toast = useToast();
const appApi = useAppApi();
const createMultipartUploader = useAppMultipartUpload();

const {
  phases,
  events,
  loading: storyStoreLoading,
  dataReady,
  error: storyStoreError,
  load: loadStory,
  createPhase,
  updatePhase,
  deletePhase,
  createEvent,
  updateEvent,
  deleteEvent,
  attachEventMedia,
  attachPhaseMedia,
  detachEventMedia,
  detachPhaseMedia,
  reorderEventMedia,
  reorderPhaseMedia
} = useStoryData();
const route = useRoute();
const router = useRouter();
const firstQueryValue = (value: unknown) => Array.isArray(value) ? value[0] : value;
const {
  memoryDetailsDraft,
  clearMemoryDetailsDraft
} = useHomeComposerDrafts();

const birthDateReady = computed(() => !!storyBirthDate.value);
const birthDateForCanvas = computed(() => storyBirthDate.value ?? '1970-01-01');
const storyPageData = useStoryPageData(storyBirthDate);
const storyLoading = computed(() => (
  (storyStoreLoading.value || storyPageData.pending.value)
  && !dataReady.value
));
const storyLoadError = computed(() => {
  const pageError = storyPageData.error.value;
  if (pageError) {
    return pageError instanceof Error
      ? pageError.message
      : String((pageError as { message?: string })?.message ?? pageError);
  }
  return storyStoreError.value;
});
const storyCanvasReady = computed(() => birthDateReady.value && dataReady.value && !storyLoading.value);
const storyWaitingForData = computed(() => birthDateReady.value && !dataReady.value && !storyLoadError.value);
const storyExample = computed(() => (
  dataReady.value
  && phases.value.length === 0
  && events.value.length === 0
  && !examplesDismissed.value.story
    ? {
        phase: buildStoryExamplePhase(),
        event: buildStoryExampleEvent()
      }
    : null
));
const storyCanvasPhases = computed(() => storyExample.value ? [storyExample.value.phase] : phases.value);
const storyCanvasEvents = computed(() => storyExample.value ? [storyExample.value.event] : events.value);

const hoveredPhaseId = ref<string | null>(null);
const hoveredMonthKey = ref<string | null>(null);
const storyViewportYear = ref<number | null>(null);
const storyViewportDateKey = ref<string | null>(null);
const storyCanvasRef = ref<{
  scrollToDateKey: (dateKey: string) => void;
  scrollToSectionKey: (sectionKey: string) => void;
} | null>(null);

const STORY_RIGHT_PANEL_DEFAULT_WIDTH = 260;
const rightPanelOpen = useState<boolean>('story.rightPanelOpen', () => true);
const rightPanelWidthPx = useState<number>('story.rightPanelWidthPx', () => STORY_RIGHT_PANEL_DEFAULT_WIDTH);
if (import.meta.client && rightPanelWidthPx.value !== STORY_RIGHT_PANEL_DEFAULT_WIDTH) {
  rightPanelWidthPx.value = STORY_RIGHT_PANEL_DEFAULT_WIDTH;
}
const rightPanelWidthClamped = computed(() => STORY_RIGHT_PANEL_DEFAULT_WIDTH);
const sectionMode = useState<StorySectionMode>('story.sectionMode', () => 'calendar');
const canvasReservedRight = computed(() => {
  if (!birthDateReady.value) return '0px';
  if (!rightPanelOpen.value) return '0px';
  // Reserve the full panel width so the story gutters never sit under the panel.
  return `${Math.max(0, rightPanelWidthClamped.value)}px`;
});
const scrollStoryToYear = (year: number) => {
  storyCanvasRef.value?.scrollToDateKey(`${year}-07-01`);
};
const scrollStoryToSection = (sectionKey: string) => {
  storyCanvasRef.value?.scrollToSectionKey(sectionKey);
};
const scrollStoryToDate = (dateKey: string) => {
  storyCanvasRef.value?.scrollToDateKey(dateKey);
};

const phaseModalOpen = ref(false);
const phaseModalMode = ref<'create' | 'edit'>('create');
const editingPhaseId = ref<string | null>(null);
const phaseModalDefaultStartDate = ref<string | null>(null);
const phaseModalSaving = ref(false);
const phaseModalSubmitError = ref<string | null>(null);

const eventModalOpen = ref(false);
const eventModalMode = ref<'create' | 'edit'>('create');
const editingEventId = ref<string | null>(null);
const eventModalDefaultDate = ref<string | null>(null);
const eventModalDraft = ref<{ title?: string; eventDate?: string | null; description?: string | null } | null>(null);
const handledHomeComposeKey = ref<string | null>(null);
const handledResurfacingSourceKey = ref<string | null>(null);
const deleteConfirmOpen = ref(false);
const pendingDeleteTarget = ref<StoryDeleteTarget | null>(null);
const deleteConfirmLoading = ref(false);

const editingPhase = computed(() => phases.value.find((p) => p.id === editingPhaseId.value) ?? null);
const editingEvent = computed(() => events.value.find((e) => e.id === editingEventId.value) ?? null);
const usedStoryCategoryIds = computed(() => {
  const ids = new Set<string>();
  for (const phase of phases.value) {
    if (phase.categoryId) ids.add(phase.categoryId);
  }
  for (const event of events.value) {
    if (event.categoryId) ids.add(event.categoryId);
  }
  return [...ids];
});

const openCreatePhase = (startDate?: string | null) => {
  editingPhaseId.value = null;
  phaseModalMode.value = 'create';
  phaseModalDefaultStartDate.value = startDate ?? todayKey();
  phaseModalSubmitError.value = null;
  phaseModalOpen.value = true;
};
const openEditPhase = (id: string) => {
  if (id.startsWith('example-')) return;
  editingPhaseId.value = id;
  phaseModalMode.value = 'edit';
  phaseModalDefaultStartDate.value = null;
  phaseModalSubmitError.value = null;
  phaseModalOpen.value = true;
};

const handleSavePhase = async (payload: PhaseModalSavePayload) => {
  phaseModalSaving.value = true;
  phaseModalSubmitError.value = null;

  try {
    let savedPhaseId: string | null = null;

    if (payload?.id && payload?.patch) {
      const updated = await updatePhase(payload.id, payload.patch);
      savedPhaseId = updated?.id ?? payload.id;
    } else if (payload?.create) {
      const created = await createPhase(payload.create);
      savedPhaseId = created?.id ?? null;
    }

    if (!savedPhaseId) {
      throw new Error('Could not save phase');
    }

    const files = (payload.addMediaFiles ?? []).filter((candidate): candidate is File => candidate instanceof File);
    for (const file of files) {
      const items = await uploadAndAttachStoryMedia({
        target: 'phase',
        targetId: savedPhaseId,
        file
      });
      replacePhaseMediaInStoryState(savedPhaseId, items);
    }

    if (payload.phoneDraftId) {
      const res = await appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/event-media-drafts/${encodeURIComponent(payload.phoneDraftId)}/attach`, {
        method: 'POST',
        body: { phaseId: savedPhaseId }
      });
      replacePhaseMediaInStoryState(savedPhaseId, res.items ?? []);
    }

    if (payload.close !== false) {
      phaseModalOpen.value = false;
    }
  } catch (error: any) {
    phaseModalSubmitError.value = error?.statusMessage ?? error?.message ?? 'Could not save phase.';
  } finally {
    phaseModalSaving.value = false;
  }
};
const requestDeletePhase = (id: string) => {
  const phase = phases.value.find((item) => item.id === id);
  if (!phase) return;
  pendingDeleteTarget.value = { kind: 'phase', id, title: phase.title };
  deleteConfirmOpen.value = true;
};

const replacePhaseMediaInStoryState = (phaseId: string, items: StoryEventMediaItem[]) => {
  const idx = phases.value.findIndex((phase) => phase.id === phaseId);
  if (idx === -1) return;
  const next = [...phases.value];
  const existing = next[idx];
  if (existing) next.splice(idx, 1, { ...existing, media: items });
  phases.value = next;
};

const replaceEventMediaInStoryState = (eventId: string, items: StoryEventMediaItem[]) => {
  const idx = events.value.findIndex((event) => event.id === eventId);
  if (idx === -1) return;
  const next = [...events.value];
  const existing = next[idx];
  if (existing) next.splice(idx, 1, { ...existing, media: items });
  events.value = next;
};

const storyMediaUploadQueues = new Map<string, Promise<void>>();

const enqueueStoryMediaUploads = async (args: {
  target: 'event' | 'phase';
  targetId: string;
  files: File[];
  replaceMedia: (targetId: string, items: StoryEventMediaItem[]) => void;
}) => {
  const queueKey = `${args.target}:${args.targetId}`;
  const previous = storyMediaUploadQueues.get(queueKey);
  const base = previous ? previous.catch(() => {}) : Promise.resolve();
  const run = base.then(async () => {
    for (const file of args.files) {
      const items = await uploadAndAttachStoryMedia({
        target: args.target,
        targetId: args.targetId,
        file
      });
      args.replaceMedia(args.targetId, items);
    }
  });
  const tracked = run.finally(() => {
    if (storyMediaUploadQueues.get(queueKey) === tracked) {
      storyMediaUploadQueues.delete(queueKey);
    }
  });

  storyMediaUploadQueues.set(queueKey, tracked);
  await tracked;
};

const handleAttachPhaseMedia = async (phaseId: string, files: File[]) => {
  const phaseExists = phases.value.some((phase) => phase.id === phaseId);
  if (!phaseExists) return;

  try {
    await enqueueStoryMediaUploads({
      target: 'phase',
      targetId: phaseId,
      files,
      replaceMedia: replacePhaseMediaInStoryState
    });
  } catch (error: any) {
    toast.add({
      title: 'Could not add phase media',
      description: error?.statusMessage ?? error?.message ?? 'Please try again.',
      color: 'error'
    });
  }
};

const handleAttachEventMedia = async (eventId: string, files: File[]) => {
  const eventExists = events.value.some((event) => event.id === eventId);
  if (!eventExists) return;

  try {
    await enqueueStoryMediaUploads({
      target: 'event',
      targetId: eventId,
      files,
      replaceMedia: replaceEventMediaInStoryState
    });
  } catch (error: any) {
    toast.add({
      title: 'Could not add memory media',
      description: error?.statusMessage ?? error?.message ?? 'Please try again.',
      color: 'error'
    });
  }
};

const handleStoryCategoryDeleted = async (categoryId: string) => {
  const phaseUpdates = phases.value
    .filter((phase) => phase.categoryId === categoryId)
    .map((phase) => updatePhase(phase.id, { categoryId: null, colorKey: 'neutral' }));
  const eventUpdates = events.value
    .filter((event) => event.categoryId === categoryId)
    .map((event) => updateEvent(event.id, { categoryId: null, colorKey: 'neutral' }));

  await Promise.allSettled([...phaseUpdates, ...eventUpdates]);
};

watch(phaseModalOpen, (isOpen) => {
  if (isOpen) return;
  phaseModalSaving.value = false;
  phaseModalSubmitError.value = null;
});

const openCreateEvent = (dateKey?: string) => {
  editingEventId.value = null;
  eventModalMode.value = 'create';
  eventModalDefaultDate.value = dateKey ?? todayKey();
  eventModalOpen.value = true;
};
const openEditEvent = (id: string) => {
  if (id.startsWith('example-')) return;
  editingEventId.value = id;
  eventModalMode.value = 'edit';
  eventModalDefaultDate.value = null;
  eventModalDraft.value = null;
  eventModalOpen.value = true;
};

const clearHomeEventComposeQuery = async () => {
  const nextQuery = { ...route.query };
  delete nextQuery.compose;
  delete nextQuery.modal;
  await router.replace({ query: nextQuery });
};

const clearResurfacingSourceQuery = async () => {
  const nextQuery = { ...route.query };
  delete nextQuery.source;
  delete nextQuery.sourceId;
  await router.replace({ query: nextQuery });
};

watch(
  () => [route.query.compose, route.query.modal] as const,
  async ([compose, modal]) => {
    if (useMobileShell.value) return;
    if (compose !== 'home' || (modal !== 'event' && modal !== 'phase')) {
      handledHomeComposeKey.value = null;
      return;
    }

    const key = `${compose}:${modal}`;
    if (handledHomeComposeKey.value === key) return;
    handledHomeComposeKey.value = key;

    if (modal === 'event') {
      eventModalDraft.value = memoryDetailsDraft.value
        ? {
            title: memoryDetailsDraft.value.title,
            eventDate: memoryDetailsDraft.value.eventDate,
            description: memoryDetailsDraft.value.description ?? null
          }
        : {
            eventDate: todayKey()
          };
      openCreateEvent(eventModalDraft.value.eventDate ?? todayKey());
    } else {
      eventModalDraft.value = null;
      clearMemoryDetailsDraft();
      openCreatePhase(todayKey());
    }
    await clearHomeEventComposeQuery();
  },
  { immediate: true }
);

watch(
  () => [route.query.source, route.query.sourceId, dataReady.value] as const,
  async ([source, sourceId, ready]) => {
    if (useMobileShell.value) return;
    if (!ready || (source !== 'event' && source !== 'phase') || typeof sourceId !== 'string' || !sourceId) {
      if (!source || !sourceId) handledResurfacingSourceKey.value = null;
      return;
    }

    const key = `${source}:${sourceId}`;
    if (handledResurfacingSourceKey.value === key) return;

    const sourceExists = source === 'event'
      ? events.value.some((event) => event.id === sourceId)
      : phases.value.some((phase) => phase.id === sourceId);
    if (!sourceExists) {
      await clearResurfacingSourceQuery();
      return;
    }

    handledResurfacingSourceKey.value = key;
    if (source === 'event') openEditEvent(sourceId);
    else openEditPhase(sourceId);
    await clearResurfacingSourceQuery();
  },
  { immediate: true, flush: 'post' }
);

const authUserId = computed<string | null>(() => {
  const user = supabaseUser.value as any;
  const id = (user?.sub ?? user?.id ?? null) as string | null;
  return typeof id === 'string' && id.length > 0 ? id : null;
});

const encodePathForApi = (pathname: string) => {
  return pathname
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
};

const cleanupUploadedPaths = async (pathnames: Array<string | null | undefined>) => {
  const unique = Array.from(new Set(pathnames.filter((pathname): pathname is string => !!pathname)));
  if (!unique.length) return;

  await Promise.all(unique.map(async (pathname) => {
    try {
      await appApi.fetchApi(`/api/media/blob/remove/${encodePathForApi(pathname)}`, { method: 'DELETE' });
    } catch {
      // Best-effort blob cleanup.
    }
  }));
};

const uploadAndAttachStoryMedia = async (args: {
  target: 'event' | 'phase';
  targetId: string;
  file: File;
  mediaId?: string;
}): Promise<StoryEventMediaItem[]> => {
  const userId = authUserId.value;
  if (!userId) {
    throw new Error('Uploads are unavailable. Please sign in again.');
  }

  const normalized = await normalizeMediaFile(args.file);
  const mediaId = args.mediaId ?? globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2);

  const originalExt = extForType(normalized.originalFile.type || (normalized.mediaKind === 'video' ? 'video/mp4' : 'image/jpeg'));
  const originalFile = new File([normalized.originalFile], `original.${originalExt}`, {
    type: normalized.originalFile.type || (normalized.mediaKind === 'video' ? 'video/mp4' : 'image/jpeg'),
    lastModified: normalized.originalFile.lastModified
  });
  const thumbExt = extForType(normalized.previewFile.type || 'image/jpeg');
  const thumbFile = new File([normalized.previewFile], `thumb.${thumbExt}`, {
    type: normalized.previewFile.type || 'image/jpeg',
    lastModified: normalized.previewFile.lastModified || Date.now()
  });

  const prefix = `users/${userId}/media/${mediaId}`;
  const uploader = createMultipartUploader('/api/media/blob', { concurrent: 2, maxRetry: 3, prefix });

  let originalPathname: string | null = null;
  let thumbPathname: string | null = null;
  let attachmentStarted = false;

  try {
    const [originalRes, thumbRes] = await Promise.all([
      uploader(originalFile).completed,
      uploader(thumbFile).completed
    ]);
    originalPathname = originalRes?.pathname ?? null;
    thumbPathname = thumbRes?.pathname ?? null;
    if (!originalPathname || !thumbPathname) {
      throw new Error('Media upload failed');
    }

    const payload = {
      mediaId,
      mediaKind: normalized.mediaKind,
      originalPathname,
      thumbPathname,
      originalWidth: normalized.originalWidth,
      originalHeight: normalized.originalHeight,
      thumbWidth: normalized.previewWidth,
      thumbHeight: normalized.previewHeight,
      durationMs: normalized.durationMs,
      posterTimeMs: normalized.posterTimeMs,
      originalFilename: args.file.name || null,
      source: useMobileShell.value ? 'phone' as const : 'desktop' as const
    };
    attachmentStarted = true;
    if (args.target === 'event') {
      return await attachEventMedia(args.targetId, payload);
    }
    return await attachPhaseMedia(args.targetId, payload);
  } catch (error) {
    if (!attachmentStarted) await cleanupUploadedPaths([originalPathname, thumbPathname]);
    throw error;
  }
};

const handleSaveEvent = async (payload: EventModalSavePayload) => {
  try {
    let savedEventId: string | null = null;

    if (payload?.id && payload?.patch) {
      const updated = await updateEvent(payload.id, payload.patch);
      savedEventId = updated?.id ?? payload.id;
    } else if (payload?.create) {
      const created = await createEvent(payload.create);
      savedEventId = created?.id ?? null;
    }

    if (!savedEventId) {
      throw new Error('Could not save memory');
    }

    const files = (payload.addMediaFiles ?? []).filter((candidate): candidate is File => candidate instanceof File);
    for (const file of files) {
      const items = await uploadAndAttachStoryMedia({
        target: 'event',
        targetId: savedEventId,
        file
      });
      replaceEventMediaInStoryState(savedEventId, items);
    }

    if (payload.phoneDraftId) {
      const res = await appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/event-media-drafts/${encodeURIComponent(payload.phoneDraftId)}/attach`, {
        method: 'POST',
        body: { eventId: savedEventId }
      });
      replaceEventMediaInStoryState(savedEventId, res.items ?? []);
    }

    clearMemoryDetailsDraft();
    eventModalDraft.value = null;
    if (payload.close !== false) {
      eventModalOpen.value = false;
    }
  } catch (error: any) {
    toast.add({
      title: 'Could not save memory',
      description: error?.statusMessage ?? error?.message ?? 'Please try again.',
      color: 'error'
    });
    throw error;
  }
};

const requestDeleteEvent = (id: string) => {
  const event = events.value.find((item) => item.id === id);
  if (!event) return;
  pendingDeleteTarget.value = { kind: 'event', id, title: event.title };
  deleteConfirmOpen.value = true;
};

const confirmStoryDelete = async (target: StoryDeleteTarget) => {
  if (deleteConfirmLoading.value) return;
  deleteConfirmLoading.value = true;

  try {
    if (target.kind === 'phase') {
      await deletePhase(target.id);
      if (editingPhaseId.value === target.id) {
        phaseModalOpen.value = false;
        editingPhaseId.value = null;
      }
    } else {
      await deleteEvent(target.id);
      if (editingEventId.value === target.id) {
        eventModalOpen.value = false;
        editingEventId.value = null;
      }
    }
    deleteConfirmOpen.value = false;
    pendingDeleteTarget.value = null;
  } catch (error: any) {
    toast.add({
      title: target.kind === 'phase' ? 'Could not delete phase' : 'Could not delete memory',
      description: error?.statusMessage ?? error?.message ?? 'Please try again.',
      color: 'error'
    });
  } finally {
    deleteConfirmLoading.value = false;
  }
};

watch(deleteConfirmOpen, (isOpen) => {
  if (isOpen) return;
  if (deleteConfirmLoading.value) return;
  pendingDeleteTarget.value = null;
});

watch(eventModalOpen, (isOpen) => {
  if (isOpen) return;
  eventModalDraft.value = null;
  clearMemoryDetailsDraft();
});

// Setup form (only shown until birthdate is set)
const formBirthDate = ref<string>(storyBirthDate.value ?? '');
const formError = ref<string | null>(null);
const didAttemptSubmit = ref(false);
const maxBirthDateIso = computed(() => {
  const now = new Date();
  const y = String(now.getFullYear()).padStart(4, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
});
const minBirthDateIso = '1900-01-01';

const setupSchema = z.object({
  birthDate: dateKeySchema.refine((d) => d <= maxBirthDateIso.value, {
    message: 'Birth date cannot be in the future'
  })
});

const birthDateInvalid = computed(() => {
  if (!didAttemptSubmit.value) return false;
  return !setupSchema.shape.birthDate.safeParse(formBirthDate.value).success;
});

const handleConfirm = () => {
  didAttemptSubmit.value = true;
  formError.value = null;

  const parsed = setupSchema.safeParse({
    birthDate: formBirthDate.value
  });
  if (!parsed.success) {
    formError.value = parsed.error.issues[0]?.message ?? 'Invalid values';
    return;
  }

  setStoryBirthDate(parsed.data.birthDate);
  void persistNow();
};

const mobileInitialKind = computed<'memory' | 'phase' | null>(() => {
  const source = firstQueryValue(route.query.source);
  return source === 'event' ? 'memory' : source === 'phase' ? 'phase' : null;
});
const mobileInitialId = computed(() => {
  const sourceId = firstQueryValue(route.query.sourceId);
  return typeof sourceId === 'string' && sourceId ? sourceId : null;
});
const mobileInitialCompose = computed<'memory' | 'phase' | null>(() => {
  if (firstQueryValue(route.query.compose) !== 'home') return null;
  const modal = firstQueryValue(route.query.modal);
  return modal === 'event' ? 'memory' : modal === 'phase' ? 'phase' : null;
});
const clearMobileStoryQuery = async () => {
  const query = { ...route.query };
  delete query.source;
  delete query.sourceId;
  delete query.compose;
  delete query.modal;
  clearMemoryDetailsDraft();
  await router.replace({ query });
};

const saveMobileStoryItem = async (payload: MobileStoryEditorSave, onProgress: (current: number, total: number) => void): Promise<StoryEvent | StoryPhase> => {
  const values = payload.values;
  let saved: StoryEvent | StoryPhase;
  const totalSteps = 1 + payload.removedMediaIds.length + payload.files.length + (payload.mediaOrderIds.length ? 1 : 0);
  let completedSteps = 0;
  onProgress(completedSteps, totalSteps);

  if (payload.kind === 'memory') {
    if (!values.eventDate) throw new Error('Choose a date for this memory.');
    saved = payload.id
      ? await updateEvent(payload.id, {
          title: values.title,
          eventDate: values.eventDate,
          categoryId: values.categoryId,
          colorKey: values.colorKey,
          description: values.description
        }) as StoryEvent
      : await createEvent({
          id: payload.clientId,
          title: values.title,
          eventDate: values.eventDate,
          categoryId: values.categoryId,
          colorKey: values.colorKey,
          description: values.description
        });
  } else {
    if (!values.startDate) throw new Error('Choose when this phase began.');
    saved = payload.id
      ? await updatePhase(payload.id, {
          title: values.title,
          startDate: values.startDate,
          endDate: values.endDate ?? null,
          categoryId: values.categoryId,
          colorKey: values.colorKey,
          description: values.description
        }) as StoryPhase
      : await createPhase({
          id: payload.clientId,
          title: values.title,
          startDate: values.startDate,
          endDate: values.endDate ?? null,
          categoryId: values.categoryId,
          colorKey: values.colorKey,
          description: values.description
        });
  }
  completedSteps += 1;
  onProgress(completedSteps, totalSteps);

  const targetId = saved.id;
  try {
    for (const mediaId of payload.removedMediaIds) {
      if (payload.kind === 'memory') await detachEventMedia(targetId, mediaId);
      else await detachPhaseMedia(targetId, mediaId);
      completedSteps += 1;
      onProgress(completedSteps, totalSteps);
    }
    for (const staged of payload.files) {
      await uploadAndAttachStoryMedia({ target: payload.kind === 'memory' ? 'event' : 'phase', targetId, file: staged.file, mediaId: staged.id });
      completedSteps += 1;
      onProgress(completedSteps, totalSteps);
    }

    if (payload.mediaOrderIds.length) {
      if (payload.kind === 'memory') await reorderEventMedia(targetId, payload.mediaOrderIds);
      else await reorderPhaseMedia(targetId, payload.mediaOrderIds);
      completedSteps += 1;
      onProgress(completedSteps, totalSteps);
    }
  } catch (error: any) {
    throw new Error(`Your ${payload.kind} was saved, but some media changes did not finish. Retry to continue safely. ${error?.message ?? ''}`.trim());
  }

  return payload.kind === 'memory'
    ? events.value.find(item => item.id === targetId) ?? saved
    : phases.value.find(item => item.id === targetId) ?? saved;
};

const deleteMobileStoryItem = async (selection: Exclude<MobileStorySelection, null>) => {
  if (selection.kind === 'memory') await deleteEvent(selection.item.id);
  else await deletePhase(selection.item.id);
};

const saveMobileBirthDate = async (date: string) => {
  setStoryBirthDate(date);
  await persistNow();
};
const clearMobileStoryCategoryReferences = async (categoryIds: string[]) => {
  const targets = new Set(categoryIds);
  await Promise.all([
    ...phases.value.filter(phase => phase.categoryId && targets.has(phase.categoryId)).map(phase => updatePhase(phase.id, { categoryId: null, colorKey: 'neutral' })),
    ...events.value.filter(event => event.categoryId && targets.has(event.categoryId)).map(event => updateEvent(event.id, { categoryId: null, colorKey: 'neutral' }))
  ]);
};
</script>

<template>
  <section>
    <ClientOnly v-if="useMobileShell">
      <MobileStoryView
        :phases="storyCanvasPhases"
        :events="storyCanvasEvents"
        :categories="storyCategories"
        :birth-date="storyBirthDate"
        :lifespan-years="storyLifeExpectancyYears"
        :week-starts-on="weekStartsOn"
        :loading="prefsLoading || storyLoading || storyWaitingForData"
        :error="storyLoadError"
        :example="!!storyExample"
        :initial-kind="mobileInitialKind"
        :initial-id="mobileInitialId"
        :initial-compose="mobileInitialCompose"
        :compose-draft="memoryDetailsDraft"
        :save-item="saveMobileStoryItem"
        :delete-item="deleteMobileStoryItem"
        :save-birth-date="saveMobileBirthDate"
        :retry="() => loadStory({ force: true })"
        :clear-category-references="clearMobileStoryCategoryReferences"
        @dismiss-example="dismissExample('story')"
        @clear-entry="clearMobileStoryQuery"
      />
      <template #fallback>
        <div class="mobile-page space-y-3 py-4">
          <USkeleton v-for="index in 4" :key="index" class="app-skeleton h-20 rounded-md" />
        </div>
      </template>
    </ClientOnly>

    <ClientOnly v-else>
      <template #fallback>
        <div class="px-4 sm:px-6 lg:px-8 py-8">
          <div class="space-y-4">
            <div class="flex items-center gap-3">
              <USkeleton class="app-skeleton h-6 w-36" />
              <USkeleton class="app-skeleton h-6 w-20" />
            </div>
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-xl" />
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-xl" />
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-2/3 rounded-xl" />
          </div>
        </div>
      </template>

      <div>
        <div v-if="prefsLoading && !birthDateReady" class="px-4 sm:px-6 lg:px-8 py-8">
          <div class="space-y-4">
            <USkeleton class="app-skeleton h-6 w-44" />
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-xl" />
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-xl" />
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-2/3 rounded-xl" />
          </div>
        </div>

        <div
          v-else-if="!birthDateReady"
          class="flex items-center justify-center"
          style="min-height: calc(100dvh - var(--app-header-h, 56px) - 1.5rem);"
        >
          <UCard
            class="w-full max-w-xl text-center"
            :ui="{
              root: 'home-dashboard-card overflow-hidden rounded-md border border-transparent ring-0 shadow-none',
              header: 'px-6 pt-6 pb-3 sm:px-7 sm:pt-7',
              body: 'px-6 py-4 sm:px-7',
              footer: 'px-6 py-4 sm:px-7 sm:py-5'
            }"
          >
            <template #header>
              <div class="space-y-2">
                <h1 class="font-display text-2xl font-semibold tracking-tight text-highlighted">Set up My Story</h1>
                <p class="mx-auto max-w-md text-sm text-muted leading-relaxed">
                  Add your birth date to anchor your timeline.
                </p>
              </div>
            </template>

            <div class="space-y-4">
              <div class="flex justify-center">
                <div class="flex flex-col items-center space-y-2">
                  <div class="text-sm font-medium text-default">Date of Birth</div>
                  <DatePopoverPicker
                    v-model="formBirthDate"
                    :week-starts-on="weekStartsOn"
                    size="md"
                    trigger-class="!w-36"
                    overlay-gap-class="gap-1.5 -translate-x-1"
                    :min="minBirthDateIso"
                    :max="maxBirthDateIso"
                    :invalid="birthDateInvalid"
                    aria-label="Select date of birth"
                  />
                </div>
              </div>

              <UAlert v-if="formError" color="error" variant="soft" :title="formError" />
            </div>

            <template #footer>
              <div class="flex min-h-10 items-center justify-center">
                <AppButton class="px-6" @click="handleConfirm">
                  Confirm
                </AppButton>
              </div>
            </template>
          </UCard>
        </div>

        <div
          v-else-if="storyLoading || storyWaitingForData"
          class="px-4 sm:px-6 lg:px-8 py-8"
        >
          <div class="space-y-4">
            <div class="flex items-center gap-3">
              <USkeleton class="app-skeleton h-6 w-36" />
              <USkeleton class="app-skeleton h-6 w-20" />
            </div>
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-xl" />
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-xl" />
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-2/3 rounded-xl" />
          </div>
        </div>

        <div
          v-else-if="storyLoadError"
          class="px-4 sm:px-6 lg:px-8 py-8"
        >
          <UAlert
            color="error"
            variant="soft"
            title="Could not load My Story"
            :description="storyLoadError"
          />
        </div>

        <div
          v-else-if="storyCanvasReady"
          class="relative transition-[margin-right] duration-300 ease"
          :style="{ marginRight: canvasReservedRight }"
        >
          <StoryCanvas
            ref="storyCanvasRef"
            :birth-date="birthDateForCanvas"
            :time-zone="storyTimeZone"
            :phases="storyCanvasPhases"
            :events="storyCanvasEvents"
            :description-display-mode="storyDescriptionDisplayMode"
            :hovered-phase-id="hoveredPhaseId"
            :hovered-month-key="hoveredMonthKey"
            :section-mode="sectionMode"
            :example-mode="!!storyExample"
            class="min-h-[calc(100dvh-var(--app-header-h,56px)-5.5rem)]"
            @hover-phase="hoveredPhaseId = $event"
            @hover-month="hoveredMonthKey = $event"
            @viewport-year-change="storyViewportYear = $event"
            @viewport-date-change="storyViewportDateKey = $event"
            @create-phase="openCreatePhase($event)"
            @create-event="openCreateEvent($event)"
            @hide-example="dismissExample('story')"
            @edit-phase="openEditPhase"
            @edit-event="openEditEvent"
          />
        </div>
      </div>

      <!-- Right-side My Story panel (sidebar-like) -->
      <Transition name="sidebar-slide-right">
        <div v-if="storyCanvasReady" v-show="rightPanelOpen" class="fixed right-0 top-[var(--app-header-h,56px)] bottom-0 z-40">
          <div
            class="h-full border-l border-default shadow-sm backdrop-blur-md overflow-hidden rounded-tl-lg rounded-tr-none rounded-br-none rounded-bl-none"
            :style="{
              width: rightPanelWidthClamped + 'px',
              backgroundColor: 'var(--story-right-panel-bg)'
            }"
          >
            <div class="h-full flex flex-col">
              <div class="flex-1 overflow-y-auto">
                <StoryRightPanel
                  :phases="phases"
                  :events="events"
                  :hovered-phase-id="hoveredPhaseId"
                  :hovered-month-key="hoveredMonthKey"
                  :viewport-year="storyViewportYear"
                  :viewport-date-key="storyViewportDateKey"
                  :section-mode="sectionMode"
                  @hover-phase="hoveredPhaseId = $event"
                  @hover-month="hoveredMonthKey = $event"
                  @update:section-mode="sectionMode = $event"
                  @jump-year="scrollStoryToYear"
                  @jump-section="scrollStoryToSection"
                  @jump-date="scrollStoryToDate"
                  @create-phase="openCreatePhase"
                  @edit-phase="openEditPhase"
                  @create-event="openCreateEvent"
                  @edit-event="openEditEvent"
                />
              </div>
            </div>
          </div>
        </div>
      </Transition>

      <PhaseModal
        v-model:open="phaseModalOpen"
        :mode="phaseModalMode"
        :phase="editingPhase"
        :phases="phases"
        :used-category-ids="usedStoryCategoryIds"
        :default-start-date="phaseModalDefaultStartDate"
        :saving="phaseModalSaving"
        :submit-error="phaseModalSubmitError"
        @save="handleSavePhase"
        @attach-media="handleAttachPhaseMedia"
        @delete="requestDeletePhase"
        @phone-media-attached="replacePhaseMediaInStoryState"
        @category-deleted="handleStoryCategoryDeleted"
      />

      <EventModal
        v-model:open="eventModalOpen"
        :mode="eventModalMode"
        :event="editingEvent"
        :default-date="eventModalDefaultDate"
        :default-draft="eventModalDraft"
        :used-category-ids="usedStoryCategoryIds"
        @save="handleSaveEvent"
        @attach-media="handleAttachEventMedia"
        @delete="requestDeleteEvent"
        @phone-media-attached="replaceEventMediaInStoryState"
        @category-deleted="handleStoryCategoryDeleted"
      />

      <StoryDeleteConfirmModal
        v-if="deleteConfirmOpen || !!pendingDeleteTarget"
        v-model:open="deleteConfirmOpen"
        :target="pendingDeleteTarget"
        :loading="deleteConfirmLoading"
        @confirm="confirmStoryDelete"
      />
    </ClientOnly>
  </section>
</template>

<style scoped>
/* Sidebar-like panel slide (right) */
.sidebar-slide-right-enter-active,
.sidebar-slide-right-leave-active {
  transition: opacity 320ms ease, transform 320ms ease;
}
.sidebar-slide-right-enter-from,
.sidebar-slide-right-leave-to {
  opacity: 0;
  transform: translateX(8px);
}
</style>
