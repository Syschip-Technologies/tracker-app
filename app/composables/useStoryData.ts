import type {
  StoryEvent,
  StoryEventCreateInput,
  StoryEventMediaItem,
  StoryEventUpdateInput,
  StoryPayload,
  StoryPhase,
  StoryPhaseCreateInput,
  StoryPhaseUpdateInput
} from '~~/lib/domain/story';
import { storyPayloadSchema } from '~~/lib/domain/story';
import type { MediaKind } from '~~/lib/domain/media';

type LoadOptions = { force?: boolean; silent?: boolean; throwOnError?: boolean };

type StoryEventMediaAttachInput = {
  mediaId: string;
  mediaKind: MediaKind;
  originalPathname: string;
  thumbPathname: string;
  originalWidth?: number | null;
  originalHeight?: number | null;
  thumbWidth?: number | null;
  thumbHeight?: number | null;
  durationMs?: number | null;
  posterTimeMs?: number | null;
  originalFilename?: string | null;
  source?: 'desktop' | 'phone';
};

type StoryEventMediaResponse = { items: StoryEventMediaItem[] };
const STORY_CACHE_TTL_MS = 2 * 60 * 1000;

export function useStoryData() {
  const nuxtApp = useNuxtApp();
  const appApi = useAppApi();
  const user = useSupabaseUser();
  const phases = useState<StoryPhase[]>('story.phases', () => []);
  const events = useState<StoryEvent[]>('story.events', () => []);
  const isLoading = useState<boolean>('story.loading', () => false);
  const isReady = useState<boolean>('story.ready', () => false);
  const error = useState<string | null>('story.error', () => null);
  const lastFetchedAt = useState<number | null>('story.lastFetchedAt', () => null);
  const mutationRevision = useState<number>('story.mutationRevision', () => 0);
  const loadedAccountKey = useState<string>('story.accountKey', () => '');
  const accountKey = computed(() => {
    const value = user.value as { id?: string; sub?: string } | null;
    return value?.id ?? value?.sub ?? 'anonymous';
  });
  const inflightKey = '__trackerStoryInFlightByAccount';

  const inFlightByAccount = () => {
    const app = nuxtApp as unknown as Record<string, unknown>;
    if (!(app[inflightKey] instanceof Map)) app[inflightKey] = new Map<string, Promise<StoryPayload | null>>();
    return app[inflightKey] as Map<string, Promise<StoryPayload | null>>;
  };

  const resetForAccount = (nextAccountKey: string) => {
    if (loadedAccountKey.value === nextAccountKey) return;
    phases.value = [];
    events.value = [];
    isLoading.value = false;
    isReady.value = false;
    error.value = null;
    lastFetchedAt.value = null;
    mutationRevision.value += 1;
    loadedAccountKey.value = nextAccountKey;
  };

  resetForAccount(accountKey.value);
  watch(accountKey, resetForAccount);

  const isStale = (now = Date.now()) => {
    const ts = lastFetchedAt.value ?? 0;
    return now - ts > STORY_CACHE_TTL_MS;
  };

  const setPayload = (payload: StoryPayload, options: { fetchedAt?: number; requestRevision?: number } = {}) => {
    if (options.requestRevision != null && options.requestRevision !== mutationRevision.value) return false;
    phases.value = payload.phases;
    events.value = payload.events;
    isReady.value = true;
    isLoading.value = false;
    error.value = null;
    lastFetchedAt.value = options.fetchedAt ?? Date.now();
    return true;
  };

  const replaceEventMedia = (eventId: string, items: StoryEventMediaItem[]) => {
    const idx = events.value.findIndex((e) => e.id === eventId);
    if (idx === -1) return;
    const existing = events.value[idx];
    if (!existing) return;
    const next = [...events.value];
    next.splice(idx, 1, { ...existing, media: items });
    events.value = next;
  };

  const replacePhaseMedia = (phaseId: string, items: StoryEventMediaItem[]) => {
    const idx = phases.value.findIndex((p) => p.id === phaseId);
    if (idx === -1) return;
    const existing = phases.value[idx];
    if (!existing) return;
    const next = [...phases.value];
    next.splice(idx, 1, { ...existing, media: items });
    phases.value = next;
  };

  const load = async (options: LoadOptions = {}) => {
    const requestAccountKey = accountKey.value;
    resetForAccount(requestAccountKey);
    const requests = inFlightByAccount();
    const existing = requests.get(requestAccountKey);
    if (existing) return existing;

    const mustFetch = options.force || !isReady.value || isStale();
    if (!mustFetch) {
      return storyPayloadSchema.parse({ phases: phases.value, events: events.value });
    }

    const silent = !!options.silent || isReady.value;
    if (!silent) {
      isLoading.value = true;
    }
    error.value = null;

    const revisionAtRequest = mutationRevision.value;
    const request = Promise.resolve().then(async (): Promise<StoryPayload | null> => {
      try {
        const payload = await appApi.fetchApi('/api/story');
        const parsed = storyPayloadSchema.parse(payload ?? {});
        if (accountKey.value === requestAccountKey && (!isReady.value || revisionAtRequest === mutationRevision.value)) setPayload(parsed);
        return parsed;
      } catch (err: any) {
        if (accountKey.value === requestAccountKey && !isReady.value) {
          error.value = err?.message ? String(err.message) : 'Failed to load My Story';
        }
        if (options.throwOnError) {
          throw err;
        }
        return null;
      } finally {
        if (!silent && accountKey.value === requestAccountKey) {
          isLoading.value = false;
        }
        if (requests.get(requestAccountKey) === request) requests.delete(requestAccountKey);
      }
    });

    requests.set(requestAccountKey, request);
    return request;
  };

  const createPhase = async (payload: StoryPhaseCreateInput) => {
    const nowIso = new Date().toISOString();
    const tempSuffix = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2);
    const recordId = payload.id ?? globalThis.crypto?.randomUUID?.() ?? `temp-${tempSuffix}`;

    const nextSortOrder = (phases.value || []).reduce((max, p) => Math.max(max, p.sortOrder ?? 0), -1) + 1;
    const optimistic: StoryPhase = {
      id: recordId,
      title: payload.title,
      startDate: payload.startDate,
      startDatePrecision: payload.startDatePrecision ?? 'day',
      startDateApproximate: payload.startDateApproximate ?? false,
      endDate: payload.endDate ?? null,
      endDatePrecision: payload.endDate ? (payload.endDatePrecision ?? 'day') : null,
      endDateApproximate: payload.endDate ? (payload.endDateApproximate ?? false) : false,
      categoryId: payload.categoryId ?? null,
      colorKey: payload.colorKey ?? 'violet',
      description: payload.description ?? null,
      detailPromptDismissed: false,
      media: [],
      sortOrder: payload.sortOrder ?? nextSortOrder,
      revision: 1,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    const existingOptimistic = phases.value.find((phase) => phase.id === recordId) ?? null;
    phases.value = existingOptimistic
      ? phases.value.map(phase => phase.id === recordId ? { ...optimistic, media: phase.media, revision: phase.revision } : phase)
      : [...(phases.value || []), optimistic];
    isReady.value = true;
    mutationRevision.value += 1;

    try {
      const created = await appApi.fetchApi<StoryPhase>('/api/story/phases', { method: 'POST', body: { ...payload, id: recordId } });
      phases.value = (phases.value || []).map((p) => (p.id === recordId ? created : p));
      return created;
    } catch (err) {
      phases.value = existingOptimistic
        ? phases.value.map(phase => phase.id === recordId ? existingOptimistic : phase)
        : (phases.value || []).filter((p) => p.id !== recordId);
      throw err;
    }
  };

  const updatePhase = async (id: string, patch: StoryPhaseUpdateInput) => {
    const idx = phases.value.findIndex((p) => p.id === id);
    if (idx === -1) return null;

    const existing = phases.value[idx];
    if (!existing) return null;
    const optimistic: StoryPhase = {
      ...existing,
      ...patch,
      endDate: patch.endDate === undefined ? existing.endDate : patch.endDate,
      startDatePrecision: patch.startDatePrecision
        ?? (patch.startDate !== undefined && patch.startDate !== existing.startDate ? 'day' : existing.startDatePrecision),
      startDateApproximate: patch.startDateApproximate
        ?? (patch.startDate !== undefined && patch.startDate !== existing.startDate ? false : existing.startDateApproximate),
      endDatePrecision: patch.endDate === null
        ? null
        : patch.endDatePrecision
          ?? (patch.endDate !== undefined && patch.endDate !== existing.endDate ? 'day' : existing.endDatePrecision),
      endDateApproximate: patch.endDate === null
        ? false
        : patch.endDateApproximate
          ?? (patch.endDate !== undefined && patch.endDate !== existing.endDate ? false : existing.endDateApproximate),
      categoryId: patch.categoryId === undefined ? existing.categoryId : patch.categoryId,
      description: patch.description === undefined ? existing.description : patch.description,
      updatedAt: new Date().toISOString()
    };
    const next = [...phases.value];
    next.splice(idx, 1, optimistic);
    phases.value = next;
    mutationRevision.value += 1;

    try {
      const updated = await appApi.fetchApi<StoryPhase>(`/api/story/phases/${id}`, { method: 'PUT', body: { ...patch, expectedRevision: existing.revision } });
      const idx2 = phases.value.findIndex((p) => p.id === id);
      if (idx2 !== -1) {
        const next2 = [...phases.value];
        next2.splice(idx2, 1, updated);
        phases.value = next2;
      }
      return updated;
    } catch (err) {
      const rollbackIndex = phases.value.findIndex((p) => p.id === id);
      if (rollbackIndex !== -1 && phases.value[rollbackIndex]?.updatedAt === optimistic.updatedAt) {
        const rollback = [...phases.value];
        rollback.splice(rollbackIndex, 1, existing);
        phases.value = rollback;
      }
      throw err;
    }
  };

  const deletePhase = async (id: string) => {
    const removed = phases.value.find((p) => p.id === id) ?? null;
    phases.value = (phases.value || []).filter((p) => p.id !== id);
    mutationRevision.value += 1;

    try {
      await appApi.fetchApi(`/api/story/phases/${id}`, { method: 'DELETE' });
    } catch (err) {
      if (removed && !phases.value.some((p) => p.id === id)) phases.value = [...phases.value, removed];
      throw err;
    }
  };

  const createEvent = async (payload: StoryEventCreateInput) => {
    const nowIso = new Date().toISOString();
    const tempSuffix = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2);
    const recordId = payload.id ?? globalThis.crypto?.randomUUID?.() ?? `temp-${tempSuffix}`;

    const optimistic: StoryEvent = {
      id: recordId,
      title: payload.title,
      eventDate: payload.eventDate,
      eventDatePrecision: payload.eventDatePrecision ?? 'day',
      eventDateApproximate: payload.eventDateApproximate ?? false,
      categoryId: payload.categoryId ?? null,
      colorKey: payload.colorKey ?? 'violet',
      description: payload.description ?? null,
      detailPromptDismissed: false,
      media: [],
      revision: 1,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    const existingOptimistic = events.value.find((event) => event.id === recordId) ?? null;
    events.value = existingOptimistic
      ? events.value.map(event => event.id === recordId ? { ...optimistic, media: event.media, revision: event.revision } : event)
      : [...(events.value || []), optimistic];
    isReady.value = true;
    mutationRevision.value += 1;

    try {
      const created = await appApi.fetchApi<StoryEvent>('/api/story/events', { method: 'POST', body: { ...payload, id: recordId } });
      events.value = (events.value || []).map((e) => (e.id === recordId ? created : e));
      return created;
    } catch (err) {
      events.value = existingOptimistic
        ? events.value.map(event => event.id === recordId ? existingOptimistic : event)
        : (events.value || []).filter((e) => e.id !== recordId);
      throw err;
    }
  };

  const updateEvent = async (id: string, patch: StoryEventUpdateInput) => {
    const idx = events.value.findIndex((e) => e.id === id);
    if (idx === -1) return null;

    const existing = events.value[idx];
    if (!existing) return null;
    const optimistic: StoryEvent = {
      ...existing,
      ...patch,
      eventDatePrecision: patch.eventDatePrecision
        ?? (patch.eventDate !== undefined && patch.eventDate !== existing.eventDate ? 'day' : existing.eventDatePrecision),
      eventDateApproximate: patch.eventDateApproximate
        ?? (patch.eventDate !== undefined && patch.eventDate !== existing.eventDate ? false : existing.eventDateApproximate),
      categoryId: patch.categoryId === undefined ? existing.categoryId : patch.categoryId,
      colorKey: patch.colorKey === undefined ? existing.colorKey : patch.colorKey,
      description: patch.description === undefined ? existing.description : patch.description,
      updatedAt: new Date().toISOString()
    };
    const next = [...events.value];
    next.splice(idx, 1, optimistic);
    events.value = next;
    mutationRevision.value += 1;

    try {
      const updated = await appApi.fetchApi<StoryEvent>(`/api/story/events/${id}`, { method: 'PUT', body: { ...patch, expectedRevision: existing.revision } });
      const idx2 = events.value.findIndex((e) => e.id === id);
      if (idx2 !== -1) {
        const next2 = [...events.value];
        next2.splice(idx2, 1, updated);
        events.value = next2;
      }
      return updated;
    } catch (err) {
      const rollbackIndex = events.value.findIndex((e) => e.id === id);
      if (rollbackIndex !== -1 && events.value[rollbackIndex]?.updatedAt === optimistic.updatedAt) {
        const rollback = [...events.value];
        rollback.splice(rollbackIndex, 1, existing);
        events.value = rollback;
      }
      throw err;
    }
  };

  const deleteEvent = async (id: string) => {
    const removed = events.value.find((e) => e.id === id) ?? null;
    events.value = (events.value || []).filter((e) => e.id !== id);
    mutationRevision.value += 1;

    try {
      await appApi.fetchApi(`/api/story/events/${id}`, { method: 'DELETE' });
    } catch (err) {
      if (removed && !events.value.some((e) => e.id === id)) events.value = [...events.value, removed];
      throw err;
    }
  };

  const listEventMedia = async (eventId: string) => {
    const res = await appApi.fetchApi<StoryEventMediaResponse>(`/api/story/events/${eventId}/media`);
    const items = res.items ?? [];
    replaceEventMedia(eventId, items);
    return items;
  };

  const attachEventMedia = async (eventId: string, payload: StoryEventMediaAttachInput) => {
    mutationRevision.value += 1;
    const res = await appApi.fetchApi<StoryEventMediaResponse>(`/api/story/events/${eventId}/media`, {
      method: 'POST',
      body: payload
    });
    const items = res.items ?? [];
    replaceEventMedia(eventId, items);
    return items;
  };

  const detachEventMedia = async (eventId: string, mediaId: string) => {
    mutationRevision.value += 1;
    const res = await appApi.fetchApi<StoryEventMediaResponse>(`/api/story/events/${eventId}/media/${mediaId}`, {
      method: 'DELETE'
    });
    const items = res.items ?? [];
    replaceEventMedia(eventId, items);
    return items;
  };

  const reorderEventMedia = async (eventId: string, mediaIds: string[]) => {
    mutationRevision.value += 1;
    const res = await appApi.fetchApi<StoryEventMediaResponse>(`/api/story/events/${eventId}/media/order`, {
      method: 'PUT',
      body: { mediaIds }
    });
    const items = res.items ?? [];
    replaceEventMedia(eventId, items);
    return items;
  };

  const listPhaseMedia = async (phaseId: string) => {
    const res = await appApi.fetchApi<StoryEventMediaResponse>(`/api/story/phases/${phaseId}/media`);
    const items = res.items ?? [];
    replacePhaseMedia(phaseId, items);
    return items;
  };

  const attachPhaseMedia = async (phaseId: string, payload: StoryEventMediaAttachInput) => {
    mutationRevision.value += 1;
    const res = await appApi.fetchApi<StoryEventMediaResponse>(`/api/story/phases/${phaseId}/media`, {
      method: 'POST',
      body: payload
    });
    const items = res.items ?? [];
    replacePhaseMedia(phaseId, items);
    return items;
  };

  const detachPhaseMedia = async (phaseId: string, mediaId: string) => {
    mutationRevision.value += 1;
    const res = await appApi.fetchApi<StoryEventMediaResponse>(`/api/story/phases/${phaseId}/media/${mediaId}`, {
      method: 'DELETE'
    });
    const items = res.items ?? [];
    replacePhaseMedia(phaseId, items);
    return items;
  };

  const reorderPhaseMedia = async (phaseId: string, mediaIds: string[]) => {
    mutationRevision.value += 1;
    const res = await appApi.fetchApi<StoryEventMediaResponse>(`/api/story/phases/${phaseId}/media/order`, {
      method: 'PUT',
      body: { mediaIds }
    });
    const items = res.items ?? [];
    replacePhaseMedia(phaseId, items);
    return items;
  };

  const clearCategoryReferences = async (categoryIds: string[]) => {
    const ids = new Set(categoryIds);
    if (!ids.size) return;
    await appApi.fetchApi('/api/story/categories/references', { method: 'DELETE', body: { categoryIds: [...ids] } });
    phases.value = phases.value.map(phase => phase.categoryId && ids.has(phase.categoryId)
      ? { ...phase, categoryId: null, colorKey: 'neutral', revision: phase.revision + 1 }
      : phase);
    events.value = events.value.map(event => event.categoryId && ids.has(event.categoryId)
      ? { ...event, categoryId: null, colorKey: 'neutral', revision: event.revision + 1 }
      : event);
    mutationRevision.value += 1;
  };

  return {
    phases,
    events,
    loading: isLoading,
    dataReady: isReady,
    error,
    mutationRevision: readonly(mutationRevision),
    load,
    setPayload,
    createPhase,
    updatePhase,
    deletePhase,
    createEvent,
    updateEvent,
    deleteEvent,
    listEventMedia,
    attachEventMedia,
    detachEventMedia,
    reorderEventMedia,
    listPhaseMedia,
    attachPhaseMedia,
    detachPhaseMedia,
    reorderPhaseMedia,
    clearCategoryReferences
  };
}
