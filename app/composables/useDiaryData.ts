import { ref, computed } from 'vue';
import type { AppData, DayEntry } from '../../lib/domain/appData';

export function useDiaryData() {
  const emptyState: AppData = {
    version: 1,
    days: [],
    habits: []
  };

  const data = ref<AppData>({
    version: 1,
    days: [],
    habits: []
  });

  const loading = ref(false);
  const error = ref<string | null>(null);

  // Load data from API
  const loadData = async () => {
    loading.value = true;
    error.value = null;
    try {
      const response = await $fetch('/api/app-data');
      data.value = response as AppData;
    } catch (e) {
      error.value = 'Failed to load data';
      console.error(e);
    } finally {
      loading.value = false;
    }
  };

  // Save all data (batch) — reserved for dev tools
  const saveData = async (updatedData: AppData) => {
    try {
      const payload = JSON.parse(JSON.stringify(updatedData)) as AppData;
      await $fetch('/api/app-data', { method: 'PUT', body: payload });
      data.value = payload;
    } catch (e) {
      error.value = 'Failed to save data';
      console.error(e);
    }
  };

  // Get day entry
  const getDay = (dateKey: string): DayEntry | undefined => {
    return data.value.days.find(d => d.date === dateKey);
  };

  // Upsert day entry
  const upsertDay = async (dateKey: string, patch: Partial<DayEntry>) => {
    // Use raw to inspect status for 204 responses
    const res = await $fetch.raw(`/api/day/${dateKey}`, {
      method: 'PUT',
      body: patch
    });

    // Treat 204 as deletion
    if (res.status === 204) {
      const current = data.value.days;
      const next = current.filter(d => d.date !== dateKey);
      data.value = next.length === 0 && data.value.habits.length === 0
        ? emptyState
        : { ...data.value, days: next };
      return;
    }

    // ofetch.raw puts parsed JSON on _data
    const saved = (res as any)._data as DayEntry | null | undefined;
    if (!saved) {
      // No usable data; avoid corrupting local state
      return;
    }

    // Update local cache synchronously based on server response
    const current = data.value.days;
    const existingIndex = current.findIndex(d => d.date === dateKey);
    if (existingIndex === -1) {
      data.value = { ...data.value, days: [...current, saved] };
    } else {
      // Replace with a new array instance to trigger reactivity
      const next = current.slice();
      next.splice(existingIndex, 1, saved);
      data.value = { ...data.value, days: next };
    }
  };

  return {
    data: computed(() => data.value),
    loading: computed(() => loading.value),
    error: computed(() => error.value),
    loadData,
    getDay,
    upsertDay
  };
}
