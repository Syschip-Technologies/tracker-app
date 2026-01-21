import type {
  MilestoneEvent,
  MilestoneEventCreateInput,
  MilestoneEventUpdateInput,
  MilestonePlan,
  MilestonePlanCreateInput,
  MilestonePlanUpdateInput,
  MilestonePhase,
  MilestonePhaseCreateInput,
  MilestonePhaseUpdateInput
} from '~~/lib/domain/milestones';
import { milestonesPayloadSchema } from '~~/lib/domain/milestones';

const STORAGE_KEY = 'tracker.milestones.v1';
const STORAGE_LAST_KEY = 'tracker.milestones.last.v1';
const CACHE_TTL_MS = 2 * 60 * 1000;

type CachedPayload = {
  phases: MilestonePhase[];
  events: MilestoneEvent[];
  plans: MilestonePlan[];
};

type LoadOptions = { silent?: boolean; force?: boolean };

export function useMilestonesData() {
  const { isDemoMode } = useDemoMode();
  const isClient = import.meta.client;

  const phases = useState<MilestonePhase[]>('milestones.phases', () => []);
  const events = useState<MilestoneEvent[]>('milestones.events', () => []);
  const plans = useState<MilestonePlan[]>('milestones.plans', () => []);
  const isLoading = useState<boolean>('milestones.loading', () => false);
  const isReady = useState<boolean>('milestones.ready', () => false);
  const error = useState<string | null>('milestones.error', () => null);
  const lastFetchedAt = useState<number | null>('milestones.lastFetched', () => null);
  const hydrated = useState<boolean>('milestones.hydrated', () => false);
  const inFlightState = useState<Promise<void> | null>('milestones.inflight', () => null);

  const readPersisted = (): CachedPayload | null => {
    if (!isClient || isDemoMode.value) return null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as CachedPayload;
      if (parsed && Array.isArray(parsed.phases) && Array.isArray(parsed.events) && Array.isArray(parsed.plans)) {
        return parsed;
      }
    } catch (err) {
      console.warn('[useMilestonesData] Failed to read cached milestones data', err);
    }
    return null;
  };

  const readLastFetched = () => {
    if (!isClient || isDemoMode.value) return null;
    try {
      const raw = localStorage.getItem(STORAGE_LAST_KEY);
      if (!raw) return null;
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    } catch (err) {
      console.warn('[useMilestonesData] Failed to read milestones cache timestamp', err);
    }
    return null;
  };

  const persist = () => {
    if (!isClient || isDemoMode.value) return;
    try {
      const payload: CachedPayload = { phases: phases.value, events: events.value, plans: plans.value };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      if (lastFetchedAt.value != null) {
        localStorage.setItem(STORAGE_LAST_KEY, String(lastFetchedAt.value));
      }
    } catch (err) {
      console.warn('[useMilestonesData] Failed to persist milestones cache', err);
    }
  };

  const resetLocal = () => {
    phases.value = [];
    events.value = [];
    plans.value = [];
    isReady.value = false;
    lastFetchedAt.value = null;
    if (isClient && !isDemoMode.value) {
      try {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(STORAGE_LAST_KEY);
      } catch (err) {
        console.warn('[useMilestonesData] Failed to clear milestones cache', err);
      }
    }
  };

  const isStale = (now = Date.now()) => {
    const ts = lastFetchedAt.value ?? 0;
    return now - ts > CACHE_TTL_MS;
  };

  if (isClient && !hydrated.value && !isDemoMode.value) {
    const cached = readPersisted();
    if (cached) {
      phases.value = cached.phases;
      events.value = cached.events;
      plans.value = cached.plans;
      isReady.value = true;
    }
    const ts = readLastFetched();
    if (ts) {
      lastFetchedAt.value = ts;
    }
    hydrated.value = true;
  } else if (!hydrated.value) {
    hydrated.value = true;
  }

  const load = async (options: LoadOptions = {}) => {
    if (inFlightState.value) return inFlightState.value;

    const mustFetch = !!options.force || !isReady.value || isStale();
    if (!mustFetch) {
      return Promise.resolve();
    }

    const silent = !!options.silent;
    if (!silent) {
      isLoading.value = true;
    }
    error.value = null;

    const p = (async () => {
      try {
        const payload = await $fetch('/api/milestones');
        const parsed = milestonesPayloadSchema.parse(payload ?? {});
        phases.value = parsed.phases;
        events.value = parsed.events;
        plans.value = parsed.plans;
        isReady.value = true;
        lastFetchedAt.value = Date.now();
        persist();
      } catch (err: any) {
        error.value = err?.message ? String(err.message) : 'Failed to load milestones';
        throw err;
      } finally {
        isLoading.value = false;
        inFlightState.value = null;
      }
    })();

    inFlightState.value = p;
    return p;
  };

  if (isClient) {
    const supabase = useSupabaseClient();
    supabase.auth.onAuthStateChange(async (event) => {
      if (event === 'SIGNED_OUT') {
        resetLocal();
        return;
      }

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        resetLocal();
        try {
          await load({ silent: true, force: true });
        } catch (err) {
          console.warn('[useMilestonesData] Auth-triggered refresh failed', err);
        }
      }
    });
  }

  const createPhase = async (payload: MilestonePhaseCreateInput) => {
    const nowIso = new Date().toISOString();
    const tempSuffix = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2);
    const tempId = `temp-${tempSuffix}`;

    const nextSortOrder = (phases.value || []).reduce((max, p) => Math.max(max, p.sortOrder ?? 0), -1) + 1;
    const optimistic: MilestonePhase = {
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

    try {
      const created = await $fetch<MilestonePhase>('/api/milestones/phases', { method: 'POST', body: payload });
      phases.value = (phases.value || []).map((p) => (p.id === tempId ? created : p));
      return created;
    } catch (err) {
      phases.value = (phases.value || []).filter((p) => p.id !== tempId);
      throw err;
    }
  };

  const updatePhase = async (id: string, patch: MilestonePhaseUpdateInput) => {
    const snapshot = [...(phases.value || [])];
    const idx = phases.value.findIndex((p) => p.id === id);
    if (idx === -1) return null;

    const existing = phases.value[idx];
    const optimistic: MilestonePhase = {
      ...existing,
      ...patch,
      endDate: patch.endDate === undefined ? existing.endDate : patch.endDate,
      description: patch.description === undefined ? existing.description : patch.description,
      updatedAt: new Date().toISOString()
    };
    const next = [...phases.value];
    next.splice(idx, 1, optimistic);
    phases.value = next;

    try {
      const updated = await $fetch<MilestonePhase>(`/api/milestones/phases/${id}`, { method: 'PUT', body: patch });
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
      await $fetch(`/api/milestones/phases/${id}`, { method: 'DELETE' });
    } catch (err) {
      phases.value = snapshot;
      throw err;
    }
  };

  const createEvent = async (payload: MilestoneEventCreateInput) => {
    const nowIso = new Date().toISOString();
    const tempSuffix = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2);
    const tempId = `temp-${tempSuffix}`;

    const optimistic: MilestoneEvent = {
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

    try {
      const created = await $fetch<MilestoneEvent>('/api/milestones/events', { method: 'POST', body: payload });
      events.value = (events.value || []).map((e) => (e.id === tempId ? created : e));
      return created;
    } catch (err) {
      events.value = (events.value || []).filter((e) => e.id !== tempId);
      throw err;
    }
  };

  const updateEvent = async (id: string, patch: MilestoneEventUpdateInput) => {
    const snapshot = [...(events.value || [])];
    const idx = events.value.findIndex((e) => e.id === id);
    if (idx === -1) return null;

    const existing = events.value[idx];
    const optimistic: MilestoneEvent = {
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

    try {
      const updated = await $fetch<MilestoneEvent>(`/api/milestones/events/${id}`, { method: 'PUT', body: patch });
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
      await $fetch(`/api/milestones/events/${id}`, { method: 'DELETE' });
    } catch (err) {
      events.value = snapshot;
      throw err;
    }
  };

  const createPlan = async (payload: MilestonePlanCreateInput) => {
    const nowIso = new Date().toISOString();
    const tempSuffix = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2);
    const tempId = `temp-${tempSuffix}`;

    const optimistic: MilestonePlan = {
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

    try {
      const created = await $fetch<MilestonePlan>('/api/milestones/plans', { method: 'POST', body: payload });
      plans.value = (plans.value || []).map((it) => (it.id === tempId ? created : it));
      return created;
    } catch (err) {
      plans.value = (plans.value || []).filter((it) => it.id !== tempId);
      throw err;
    }
  };

  const updatePlan = async (id: string, patch: MilestonePlanUpdateInput) => {
    const snapshot = [...(plans.value || [])];
    const idx = plans.value.findIndex((it) => it.id === id);
    if (idx === -1) return null;

    const existing = plans.value[idx];
    const optimistic: MilestonePlan = {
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

    try {
      const updated = await $fetch<MilestonePlan>(`/api/milestones/plans/${id}`, { method: 'PUT', body: patch });
      const idx2 = plans.value.findIndex((it) => it.id === id);
      if (idx2 !== -1) {
        const next2 = [...plans.value];
        next2.splice(idx2, 1, updated);
        plans.value = next2;
      }
      return updated;
    } catch (err) {
      plans.value = snapshot;
      throw err;
    }
  };

  const deletePlan = async (id: string) => {
    const snapshot = [...(plans.value || [])];
    plans.value = (plans.value || []).filter((it) => it.id !== id);

    try {
      await $fetch(`/api/milestones/plans/${id}`, { method: 'DELETE' });
    } catch (err) {
      plans.value = snapshot;
      throw err;
    }
  };

  return {
    phases,
    events,
    plans,
    loading: computed(() => isLoading.value),
    dataReady: computed(() => isReady.value),
    error: computed(() => error.value),
    load,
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
