import type {
  StoryEvent,
  StoryEventCreateInput,
  StoryEventUpdateInput,
  StoryPlan,
  StoryPlanCreateInput,
  StoryPlanUpdateInput,
  StoryPhase,
  StoryPhaseCreateInput,
  StoryPhaseUpdateInput
} from '~~/lib/domain/story';
import { storyPayloadSchema } from '~~/lib/domain/story';
import { readJsonFromStorage, removeStorageKey, writeJsonToStorage } from '~~/lib/utils/browserStorage';

type LoadOptions = { silent?: boolean; force?: boolean };

type StorySnapshot = {
  payload: {
    phases: StoryPhase[];
    events: StoryEvent[];
    plans: StoryPlan[];
  };
  birthDate: string | null;
  fetchedAt: number;
};

const STORY_CACHE_TTL_MS = 2 * 60 * 1000;
const STORY_STORAGE_KEY_PREFIX = 'tracker.story.session.v1';

export function useStoryData() {
  const nuxtApp = useNuxtApp();
  const user = useSupabaseUser();
  const supabase = useSupabaseClient();
  const { isDemoMode } = useDemoMode();
  const { storyBirthDate } = useUserPreferences();
  const phases = useState<StoryPhase[]>('story.phases', () => []);
  const events = useState<StoryEvent[]>('story.events', () => []);
  const plans = useState<StoryPlan[]>('story.plans', () => []);
  const isLoading = useState<boolean>('story.loading', () => false);
  const isReady = useState<boolean>('story.ready', () => false);
  const error = useState<string | null>('story.error', () => null);
  const lastFetchedAt = useState<number | null>('story.lastFetchedAt', () => null);
  const hydratedForUid = useState<string | null>('story.hydratedForUid', () => null);
  const lastAuthUid = useState<string | null>('story.lastAuthUid', () => null);
  const inflightKey = '__trackerStoryInFlight';
  const authUserId = computed<string | null>(() => {
    const u = user.value as any;
    const id = (u?.sub ?? u?.id ?? null) as string | null;
    return typeof id === 'string' && id.length > 0 ? id : null;
  });
  const storageKey = (uid: string) => `${STORY_STORAGE_KEY_PREFIX}.${uid}`;
  const getInFlight = (): Promise<void> | null =>
    ((nuxtApp as unknown as Record<string, unknown>)[inflightKey] as Promise<void> | null) ?? null;
  const setInFlight = (next: Promise<void> | null) => {
    (nuxtApp as unknown as Record<string, unknown>)[inflightKey] = next;
  };
  const isStale = (now = Date.now()) => {
    const ts = lastFetchedAt.value ?? 0;
    return now - ts > STORY_CACHE_TTL_MS;
  };

  const persist = () => {
    if (!import.meta.client || isDemoMode.value || !isReady.value) return;
    const uid = authUserId.value ?? lastAuthUid.value;
    if (!uid) return;
    writeJsonToStorage('session', storageKey(uid), {
      payload: {
        phases: phases.value,
        events: events.value,
        plans: plans.value
      },
      birthDate: storyBirthDate.value,
      fetchedAt: lastFetchedAt.value ?? Date.now()
    } satisfies StorySnapshot);
  };

  const resetLocal = (uidOverride?: string | null) => {
    phases.value = [];
    events.value = [];
    plans.value = [];
    isLoading.value = false;
    isReady.value = false;
    error.value = null;
    lastFetchedAt.value = null;

    if (!import.meta.client) return;
    const uid = uidOverride ?? authUserId.value ?? lastAuthUid.value;
    if (!uid) return;
    removeStorageKey('session', storageKey(uid));
  };

  const hydrateFromStorage = (uid: string) => {
    if (!import.meta.client || isDemoMode.value) return;
    if (hydratedForUid.value === uid) return;
    hydratedForUid.value = uid;
    const snapshot = readJsonFromStorage<StorySnapshot>('session', storageKey(uid));
    if (!snapshot?.payload || !Number.isFinite(snapshot.fetchedAt)) return;
    if (snapshot.birthDate !== (storyBirthDate.value ?? null)) return;
    if (
      isReady.value
      && lastFetchedAt.value != null
      && lastFetchedAt.value >= snapshot.fetchedAt
    ) {
      return;
    }
    try {
      const parsed = storyPayloadSchema.parse(snapshot.payload);
      phases.value = parsed.phases;
      events.value = parsed.events;
      plans.value = parsed.plans;
      isReady.value = true;
      isLoading.value = false;
      error.value = null;
      lastFetchedAt.value = snapshot.fetchedAt;
    } catch {
      // ignore invalid cached story payloads
    }
  };

  const load = async (options: LoadOptions = {}) => {
    const existing = getInFlight();
    if (existing) return existing;

    const mustFetch = !!options.force || !isReady.value || isStale();
    if (!mustFetch) return;

    const silent = !!options.silent;
    if (!silent) {
      isLoading.value = true;
    }
    error.value = null;

    const request = (async () => {
      try {
        const payload = await $fetch('/api/story');
        const parsed = storyPayloadSchema.parse(payload ?? {});
        phases.value = parsed.phases;
        events.value = parsed.events;
        plans.value = parsed.plans;
        isReady.value = true;
        lastFetchedAt.value = Date.now();
        persist();
      } catch (err: any) {
        error.value = err?.message ? String(err.message) : 'Failed to load My Story';
        throw err;
      } finally {
        isLoading.value = false;
        setInFlight(null);
      }
    })();

    setInFlight(request);
    await request;
  };

  const setPayload = (
    payload: Pick<ReturnType<typeof storyPayloadSchema.parse>, 'phases' | 'events' | 'plans'>,
    options: { markReady?: boolean } = {}
  ) => {
    phases.value = payload.phases;
    events.value = payload.events;
    plans.value = payload.plans;
    error.value = null;
    isLoading.value = false;
    if (options.markReady !== false) {
      isReady.value = true;
    }
    lastFetchedAt.value = Date.now();
    persist();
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
      endDate: payload.endDate ?? null,
      colorKey: payload.colorKey ?? 'violet',
      description: payload.description ?? null,
      sortOrder: payload.sortOrder ?? nextSortOrder,
      createdAt: nowIso,
      updatedAt: nowIso
    };

      phases.value = [...(phases.value || []), optimistic];
      isReady.value = true;
      lastFetchedAt.value = Date.now();
      persist();

      try {
        const created = await $fetch<StoryPhase>('/api/story/phases', { method: 'POST', body: payload });
        phases.value = (phases.value || []).map((p) => (p.id === tempId ? created : p));
        lastFetchedAt.value = Date.now();
        persist();
        return created;
      } catch (err) {
        phases.value = (phases.value || []).filter((p) => p.id !== tempId);
        persist();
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
      description: patch.description === undefined ? existing.description : patch.description,
      updatedAt: new Date().toISOString()
    };
    const next = [...phases.value];
    next.splice(idx, 1, optimistic);
    phases.value = next;
    lastFetchedAt.value = Date.now();
    persist();

    try {
      const updated = await $fetch<StoryPhase>(`/api/story/phases/${id}`, { method: 'PUT', body: patch });
      const idx2 = phases.value.findIndex((p) => p.id === id);
      if (idx2 !== -1) {
        const next2 = [...phases.value];
        next2.splice(idx2, 1, updated);
        phases.value = next2;
      }
      lastFetchedAt.value = Date.now();
      persist();
      return updated;
    } catch (err) {
      phases.value = snapshot;
      persist();
      throw err;
    }
  };

  const deletePhase = async (id: string) => {
    const snapshot = [...(phases.value || [])];
    phases.value = (phases.value || []).filter((p) => p.id !== id);
    lastFetchedAt.value = Date.now();
    persist();

    try {
      await $fetch(`/api/story/phases/${id}`, { method: 'DELETE' });
    } catch (err) {
      phases.value = snapshot;
      persist();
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
      colorKey: payload.colorKey ?? 'violet',
      description: payload.description ?? null,
      phaseId: payload.phaseId ?? null,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    events.value = [...(events.value || []), optimistic];
    isReady.value = true;
    lastFetchedAt.value = Date.now();
    persist();

    try {
      const created = await $fetch<StoryEvent>('/api/story/events', { method: 'POST', body: payload });
      events.value = (events.value || []).map((e) => (e.id === tempId ? created : e));
      lastFetchedAt.value = Date.now();
      persist();
      return created;
    } catch (err) {
      events.value = (events.value || []).filter((e) => e.id !== tempId);
      persist();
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
      phaseId: patch.phaseId === undefined ? existing.phaseId : patch.phaseId,
      colorKey: patch.colorKey === undefined ? existing.colorKey : patch.colorKey,
      description: patch.description === undefined ? existing.description : patch.description,
      updatedAt: new Date().toISOString()
    };
    const next = [...events.value];
    next.splice(idx, 1, optimistic);
    events.value = next;
    lastFetchedAt.value = Date.now();
    persist();

    try {
      const updated = await $fetch<StoryEvent>(`/api/story/events/${id}`, { method: 'PUT', body: patch });
      const idx2 = events.value.findIndex((e) => e.id === id);
      if (idx2 !== -1) {
        const next2 = [...events.value];
        next2.splice(idx2, 1, updated);
        events.value = next2;
      }
      lastFetchedAt.value = Date.now();
      persist();
      return updated;
    } catch (err) {
      events.value = snapshot;
      persist();
      throw err;
    }
  };

  const deleteEvent = async (id: string) => {
    const snapshot = [...(events.value || [])];
    events.value = (events.value || []).filter((e) => e.id !== id);
    lastFetchedAt.value = Date.now();
    persist();

    try {
      await $fetch(`/api/story/events/${id}`, { method: 'DELETE' });
    } catch (err) {
      events.value = snapshot;
      persist();
      throw err;
    }
  };

  const createPlan = async (payload: StoryPlanCreateInput) => {
    const nowIso = new Date().toISOString();
    const tempSuffix = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2);
    const tempId = `temp-${tempSuffix}`;

    const optimistic: StoryPlan = {
      id: tempId,
      title: payload.title,
      targetDate: payload.targetDate ?? null,
      status: payload.status ?? 'planned',
      colorKey: payload.colorKey ?? 'violet',
      description: payload.description ?? null,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    plans.value = [...(plans.value || []), optimistic];
    isReady.value = true;
    lastFetchedAt.value = Date.now();
    persist();

    try {
      const created = await $fetch<StoryPlan>('/api/story/plans', { method: 'POST', body: payload });
      plans.value = (plans.value || []).map((it) => (it.id === tempId ? created : it));
      lastFetchedAt.value = Date.now();
      persist();
      return created;
    } catch (err) {
      plans.value = (plans.value || []).filter((it) => it.id !== tempId);
      persist();
      throw err;
    }
  };

  const updatePlan = async (id: string, patch: StoryPlanUpdateInput) => {
    const snapshot = [...(plans.value || [])];
    const idx = plans.value.findIndex((it) => it.id === id);
    if (idx === -1) return null;

    const existing = plans.value[idx];
    if (!existing) return null;
    const optimistic: StoryPlan = {
      ...existing,
      ...patch,
      targetDate: patch.targetDate === undefined ? existing.targetDate : patch.targetDate,
      description: patch.description === undefined ? existing.description : patch.description,
      status: patch.status === undefined ? existing.status : patch.status,
      colorKey: patch.colorKey === undefined ? existing.colorKey : patch.colorKey,
      updatedAt: new Date().toISOString()
    };
    const next = [...plans.value];
    next.splice(idx, 1, optimistic);
    plans.value = next;
    lastFetchedAt.value = Date.now();
    persist();

    try {
      const updated = await $fetch<StoryPlan>(`/api/story/plans/${id}`, { method: 'PUT', body: patch });
      const idx2 = plans.value.findIndex((it) => it.id === id);
      if (idx2 !== -1) {
        const next2 = [...plans.value];
        next2.splice(idx2, 1, updated);
        plans.value = next2;
      }
      lastFetchedAt.value = Date.now();
      persist();
      return updated;
    } catch (err) {
      plans.value = snapshot;
      persist();
      throw err;
    }
  };

  const deletePlan = async (id: string) => {
    const snapshot = [...(plans.value || [])];
    plans.value = (plans.value || []).filter((it) => it.id !== id);
    lastFetchedAt.value = Date.now();
    persist();

    try {
      await $fetch(`/api/story/plans/${id}`, { method: 'DELETE' });
    } catch (err) {
      plans.value = snapshot;
      persist();
      throw err;
    }
  };

  if (import.meta.client) {
    watch(
      [() => authUserId.value, () => storyBirthDate.value] as const,
      ([uid]) => {
        if (!uid) return;
        lastAuthUid.value = uid;
        hydrateFromStorage(uid);
      },
      { immediate: true }
    );

    const authListenerKey = '__trackerStoryAuthListenerAttached';
    if (!(nuxtApp as any)[authListenerKey]) {
      (nuxtApp as any)[authListenerKey] = true;

      supabase.auth.onAuthStateChange((event, session) => {
        const evt = String(event || '').toUpperCase();
        const uid =
          (session as any)?.user?.id ??
          (session as any)?.user?.sub ??
          (user.value as any)?.id ??
          (user.value as any)?.sub ??
          null;
        const nextUid = typeof uid === 'string' && uid.length > 0 ? uid : null;

        if (evt === 'SIGNED_OUT') {
          const prevUid = lastAuthUid.value ?? authUserId.value;
          lastAuthUid.value = null;
          hydratedForUid.value = null;
          resetLocal(prevUid ?? null);
          return;
        }

        if (evt === 'SIGNED_IN' && nextUid) {
          const prevUid = lastAuthUid.value;
          lastAuthUid.value = nextUid;
          if (prevUid && prevUid !== nextUid) {
            resetLocal(prevUid);
          }
          hydrateFromStorage(nextUid);
        }
      });
    }
  }

  return {
    phases,
    events,
    plans,
    loading: computed(() => isLoading.value),
    dataReady: computed(() => isReady.value),
    error: computed(() => error.value),
    load,
    setPayload,
    createPhase,
    updatePhase,
    deletePhase,
    createEvent,
    updateEvent,
    deleteEvent,
    createPlan,
    updatePlan,
    deletePlan
  };
}
