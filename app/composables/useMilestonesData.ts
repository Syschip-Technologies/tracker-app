import type {
  MilestoneBucketItem,
  MilestoneBucketItemCreateInput,
  MilestoneBucketItemUpdateInput,
  MilestoneEvent,
  MilestoneEventCreateInput,
  MilestoneEventUpdateInput,
  MilestonePhase,
  MilestonePhaseCreateInput,
  MilestonePhaseUpdateInput
} from '~~/lib/domain/milestones';
import { milestonesPayloadSchema } from '~~/lib/domain/milestones';

type LoadOptions = { silent?: boolean };

export function useMilestonesData() {
  const phases = useState<MilestonePhase[]>('milestones.phases', () => []);
  const events = useState<MilestoneEvent[]>('milestones.events', () => []);
  const bucketItems = useState<MilestoneBucketItem[]>('milestones.bucketItems', () => []);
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
      bucketItems.value = parsed.bucketItems;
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

  const createBucketItem = async (payload: MilestoneBucketItemCreateInput) => {
    const nowIso = new Date().toISOString();
    const tempSuffix = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2);
    const tempId = `temp-${tempSuffix}`;

    const optimistic: MilestoneBucketItem = {
      id: tempId,
      title: payload.title,
      targetDate: payload.targetDate ?? null,
      status: payload.status ?? 'planned',
      description: payload.description ?? null,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    bucketItems.value = [...(bucketItems.value || []), optimistic];
    isReady.value = true;

    try {
      const created = await $fetch<MilestoneBucketItem>('/api/milestones/bucket', { method: 'POST', body: payload });
      bucketItems.value = (bucketItems.value || []).map((it) => (it.id === tempId ? created : it));
      return created;
    } catch (err) {
      bucketItems.value = (bucketItems.value || []).filter((it) => it.id !== tempId);
      throw err;
    }
  };

  const updateBucketItem = async (id: string, patch: MilestoneBucketItemUpdateInput) => {
    const snapshot = [...(bucketItems.value || [])];
    const idx = bucketItems.value.findIndex((it) => it.id === id);
    if (idx === -1) return null;

    const existing = bucketItems.value[idx];
    const optimistic: MilestoneBucketItem = {
      ...existing,
      ...patch,
      targetDate: patch.targetDate === undefined ? existing.targetDate : patch.targetDate,
      description: patch.description === undefined ? existing.description : patch.description,
      status: patch.status === undefined ? existing.status : patch.status,
      updatedAt: new Date().toISOString()
    };
    const next = [...bucketItems.value];
    next.splice(idx, 1, optimistic);
    bucketItems.value = next;

    try {
      const updated = await $fetch<MilestoneBucketItem>(`/api/milestones/bucket/${id}`, { method: 'PUT', body: patch });
      const idx2 = bucketItems.value.findIndex((it) => it.id === id);
      if (idx2 !== -1) {
        const next2 = [...bucketItems.value];
        next2.splice(idx2, 1, updated);
        bucketItems.value = next2;
      }
      return updated;
    } catch (err) {
      bucketItems.value = snapshot;
      throw err;
    }
  };

  const deleteBucketItem = async (id: string) => {
    const snapshot = [...(bucketItems.value || [])];
    bucketItems.value = (bucketItems.value || []).filter((it) => it.id !== id);

    try {
      await $fetch(`/api/milestones/bucket/${id}`, { method: 'DELETE' });
    } catch (err) {
      bucketItems.value = snapshot;
      throw err;
    }
  };

  return {
    phases,
    events,
    bucketItems,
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
    createBucketItem,
    updateBucketItem,
    deleteBucketItem
  };
}
