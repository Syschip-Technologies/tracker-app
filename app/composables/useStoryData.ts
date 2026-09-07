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

export function useStoryData() {
  const nuxtApp = useNuxtApp();
  const appApi = useAppApi();
  const phases = useState<StoryPhase[]>('story.phases', () => []);
  const events = useState<StoryEvent[]>('story.events', () => []);
  const isLoading = useState<boolean>('story.loading', () => false);
  const isReady = useState<boolean>('story.ready', () => false);
  const error = useState<string | null>('story.error', () => null);
  const lastFetchedAt = useState<number | null>('story.lastFetchedAt', () => null);
  const inflightKey = '__trackerStoryInFlight';

  const getInFlight = (): Promise<StoryPayload | null> | null =>
    ((nuxtApp as unknown as Record<string, unknown>)[inflightKey] as Promise<StoryPayload | null> | null) ?? null;
  const setInFlight = (next: Promise<StoryPayload | null> | null) => {
    (nuxtApp as unknown as Record<string, unknown>)[inflightKey] = next;
  };

  const isStale = (now = Date.now()) => {
    const ts = lastFetchedAt.value ?? 0;
    return now - ts > 30_000;
  };

  const setPayload = (payload: StoryPayload, options: { fetchedAt?: number } = {}) => {
    phases.value = payload.phases;
    events.value = payload.events;
    isReady.value = true;
    isLoading.value = false;
    error.value = null;
    lastFetchedAt.value = options.fetchedAt ?? Date.now();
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
    const existing = getInFlight();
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

    const request = (async () => {
      try {
        const payload = await appApi.fetchApi('/api/story');
        const parsed = storyPayloadSchema.parse(payload ?? {});
        setPayload(parsed);
        return parsed;
      } catch (err: any) {
        error.value = err?.message ? String(err.message) : 'Failed to load My Story';
        if (options.throwOnError) {
          throw err;
        }
        return null;
      } finally {
        if (!silent) {
          isLoading.value = false;
        }
        setInFlight(null);
      }
    })();

    setInFlight(request);
    return request;
  };

  const createPhase = async (payload: StoryPhaseCreateInput) => {
    const nowIso = new Date().toISOString();
    const tempSuffix = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2);
    const tempId = `temp-${tempSuffix}`;

    const nextSortOrder = (phases.value || []).reduce((max, p) => Math.max(max, p.sortOrder ?? 0), -1) + 1;
    const optimistic: StoryPhase = {
      id: tempId,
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
      media: [],
      sortOrder: payload.sortOrder ?? nextSortOrder,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    phases.value = [...(phases.value || []), optimistic];
    isReady.value = true;

    try {
      const created = await appApi.fetchApi<StoryPhase>('/api/story/phases', { method: 'POST', body: payload });
      phases.value = (phases.value || []).map((p) => (p.id === tempId ? created : p));
      return created;
    } catch (err) {
      phases.value = (phases.value || []).filter((p) => p.id !== tempId);
      throw err;
    }
  };

  const updatePhase = async (id: string, patch: StoryPhaseUpdateInput) => {
    const snapshot = [...(phases.value || [])];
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

    try {
      const updated = await appApi.fetchApi<StoryPhase>(`/api/story/phases/${id}`, { method: 'PUT', body: patch });
      const idx2 = phases.value.findIndex((p) => p.id === id);
      if (idx2 !== -1) {
        const next2 = [...phases.value];
        next2.splice(idx2, 1, updated);
        phases.value = next2;
      }
      return updated;
    } catch (err) {
      phases.value = snapshot;
      throw err;
    }
  };

  const deletePhase = async (id: string) => {
    const snapshot = [...(phases.value || [])];
    phases.value = (phases.value || []).filter((p) => p.id !== id);

    try {
      await appApi.fetchApi(`/api/story/phases/${id}`, { method: 'DELETE' });
    } catch (err) {
      phases.value = snapshot;
      throw err;
    }
  };

  const createEvent = async (payload: StoryEventCreateInput) => {
    const nowIso = new Date().toISOString();
    const tempSuffix = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2);
    const tempId = `temp-${tempSuffix}`;

    const optimistic: StoryEvent = {
      id: tempId,
      title: payload.title,
      eventDate: payload.eventDate,
      eventDatePrecision: payload.eventDatePrecision ?? 'day',
      eventDateApproximate: payload.eventDateApproximate ?? false,
      categoryId: payload.categoryId ?? null,
      colorKey: payload.colorKey ?? 'violet',
      description: payload.description ?? null,
      media: [],
      createdAt: nowIso,
      updatedAt: nowIso
    };

    events.value = [...(events.value || []), optimistic];
    isReady.value = true;

    try {
      const created = await appApi.fetchApi<StoryEvent>('/api/story/events', { method: 'POST', body: payload });
      events.value = (events.value || []).map((e) => (e.id === tempId ? created : e));
      return created;
    } catch (err) {
      events.value = (events.value || []).filter((e) => e.id !== tempId);
      throw err;
    }
  };

  const updateEvent = async (id: string, patch: StoryEventUpdateInput) => {
    const snapshot = [...(events.value || [])];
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

    try {
      const updated = await appApi.fetchApi<StoryEvent>(`/api/story/events/${id}`, { method: 'PUT', body: patch });
      const idx2 = events.value.findIndex((e) => e.id === id);
      if (idx2 !== -1) {
        const next2 = [...events.value];
        next2.splice(idx2, 1, updated);
        events.value = next2;
      }
      return updated;
    } catch (err) {
      events.value = snapshot;
      throw err;
    }
  };

  const deleteEvent = async (id: string) => {
    const snapshot = [...(events.value || [])];
    events.value = (events.value || []).filter((e) => e.id !== id);

    try {
      await appApi.fetchApi(`/api/story/events/${id}`, { method: 'DELETE' });
    } catch (err) {
      events.value = snapshot;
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
    const res = await appApi.fetchApi<StoryEventMediaResponse>(`/api/story/events/${eventId}/media`, {
      method: 'POST',
      body: payload
    });
    const items = res.items ?? [];
    replaceEventMedia(eventId, items);
    return items;
  };

  const detachEventMedia = async (eventId: string, mediaId: string) => {
    const res = await appApi.fetchApi<StoryEventMediaResponse>(`/api/story/events/${eventId}/media/${mediaId}`, {
      method: 'DELETE'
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
    const res = await appApi.fetchApi<StoryEventMediaResponse>(`/api/story/phases/${phaseId}/media`, {
      method: 'POST',
      body: payload
    });
    const items = res.items ?? [];
    replacePhaseMedia(phaseId, items);
    return items;
  };

  const detachPhaseMedia = async (phaseId: string, mediaId: string) => {
    const res = await appApi.fetchApi<StoryEventMediaResponse>(`/api/story/phases/${phaseId}/media/${mediaId}`, {
      method: 'DELETE'
    });
    const items = res.items ?? [];
    replacePhaseMedia(phaseId, items);
    return items;
  };

  return {
    phases,
    events,
    loading: isLoading,
    dataReady: isReady,
    error,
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
    listPhaseMedia,
    attachPhaseMedia,
    detachPhaseMedia
  };
}
