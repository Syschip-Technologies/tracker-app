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

type LoadOptions = { silent?: boolean };

export function useMilestonesData() {
  const phases = useState<MilestonePhase[]>('milestones.phases', () => []);
  const events = useState<MilestoneEvent[]>('milestones.events', () => []);
  const plans = useState<MilestonePlan[]>('milestones.plans', () => []);
  const isLoading = useState<boolean>('milestones.loading', () => false);
  const isReady = useState<boolean>('milestones.ready', () => false);
  const error = useState<string | null>('milestones.error', () => null);

  const load = async (options: LoadOptions = {}) => {
    const silent = !!options.silent;
    if (!silent) {
      isLoading.value = true;
    }
    error.value = null;

    try {
      const payload = await $fetch('/api/milestones');
      const parsed = milestonesPayloadSchema.parse(payload ?? {});
      phases.value = parsed.phases;
      events.value = parsed.events;
      plans.value = parsed.plans;
      isReady.value = true;
    } catch (err: any) {
      error.value = err?.message ? String(err.message) : 'Failed to load milestones';
      throw err;
    } finally {
      isLoading.value = false;
    }
  };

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
    if (!existing) return null;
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
      category: payload.category ?? 'none',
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
    if (!existing) return null;
    const optimistic: MilestoneEvent = {
      ...existing,
      ...patch,
      category: patch.category === undefined ? existing.category : patch.category,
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
    if (!existing) return null;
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
