import { useAppApi } from './useAppApi';
import type {
  ReminderAccountSettings,
  ReminderDestination,
  ReminderKind,
  HabitReminderMode,
  ReminderSchedule
} from '~~/lib/domain/reminders';
import { detectBrowserTimeZone } from '~/utils/timeZone';

export function useReminders() {
  const api = useAppApi();
  const user = useSupabaseUser();
  const schedules = useState<ReminderSchedule[]>('reminder_schedules', () => []);
  const settings = useState<ReminderAccountSettings | null>('reminder_settings', () => null);
  const isLoading = useState<boolean>('reminders_loading', () => false);
  const error = useState<string | null>('reminders_error', () => null);
  const ownerUserId = useState<string | null>('reminders_owner_user_id', () => null);
  const ownerGeneration = useState<number>('reminders_owner_generation', () => 0);
  const schedulesLoaded = useState<boolean>('reminders_schedules_loaded', () => false);
  const mutationGeneration = useState<number>('reminders_mutation_generation', () => 0);

  const currentUserId = () => {
    const current = user.value as { id?: string; sub?: string } | null;
    return current?.id || current?.sub || null;
  };

  function resetReminderState() {
    ownerGeneration.value += 1;
    schedules.value = [];
    settings.value = null;
    schedulesLoaded.value = false;
    mutationGeneration.value += 1;
    isLoading.value = false;
    error.value = null;
  }

  // A response from a previous login must never populate the next account's cache.
  function responseGuard() {
    const owner = currentUserId();
    const generation = ownerGeneration.value;
    return () => owner === currentUserId() && generation === ownerGeneration.value;
  }

  function assertCurrent(isCurrent: () => boolean) {
    if (!isCurrent()) throw new Error('Reminder account changed. Reopen this editor.');
  }

  const initialUserId = currentUserId();
  if (ownerUserId.value !== initialUserId) {
    resetReminderState();
    ownerUserId.value = initialUserId;
  }

  if (import.meta.client) {
    watch(() => currentUserId(), (userId) => {
      if (ownerUserId.value === userId) return;
      resetReminderState();
      ownerUserId.value = userId;
    }, { flush: 'sync' });
  }

  async function fetchSchedules() {
    const isCurrent = responseGuard();
    const mutation = mutationGeneration.value;
    isLoading.value = true;
    error.value = null;
    try {
      const res = await api.fetchApi<{
        settings: ReminderAccountSettings;
        schedules: ReminderSchedule[];
      }>('/api/reminders/schedules', {
        query: { timezone: detectBrowserTimeZone() ?? undefined }
      });
      assertCurrent(isCurrent);
      // An older read cannot undo a successful edit/delete/consent change.
      if (mutation !== mutationGeneration.value) {
        const cached = getCachedSchedules();
        if (cached) return cached;
        throw new Error('Reminder settings changed while loading. Reload reminders.');
      }
      settings.value = res.settings;
      schedules.value = res.schedules;
      schedulesLoaded.value = true;
      return res.schedules;
    } catch (err: any) {
      if (isCurrent()) error.value = err?.data?.message || err?.message || 'Failed to fetch schedules';
      throw err;
    } finally {
      if (isCurrent()) isLoading.value = false;
    }
  }

  function getCachedSchedules(): ReminderSchedule[] | null {
    return currentUserId() && ownerUserId.value === currentUserId()
      && schedulesLoaded.value && settings.value ? schedules.value : null;
  }

  async function fetchSettings() {
    const isCurrent = responseGuard();
    const mutation = mutationGeneration.value;
    isLoading.value = true;
    error.value = null;
    try {
      const res = await api.fetchApi<{ settings: ReminderAccountSettings }>('/api/reminders/settings', {
        query: { timezone: detectBrowserTimeZone() ?? undefined }
      });
      assertCurrent(isCurrent);
      if (mutation !== mutationGeneration.value && settings.value) return settings.value;
      settings.value = res.settings;
      return res.settings;
    } catch (err: any) {
      if (isCurrent()) error.value = err?.data?.message || err?.message || 'Failed to fetch reminder settings';
      throw err;
    } finally {
      if (isCurrent()) isLoading.value = false;
    }
  }

  async function createSchedule(input: {
    kind: ReminderKind;
    habitId?: string | null;
    title?: string | null;
    destination?: ReminderDestination;
    time: string;
    daysOfWeek: number[];
    habitReminderMode?: HabitReminderMode;
    timezone: string;
    enabled?: boolean;
  }) {
    const isCurrent = responseGuard();
    isLoading.value = true;
    error.value = null;
    try {
      const res = await api.fetchApi<{ schedule: ReminderSchedule }>('/api/reminders/schedules', {
        method: 'POST',
        body: input
      });
      assertCurrent(isCurrent);
      mutationGeneration.value += 1;
      schedules.value = [...schedules.value.filter(s => s.id !== res.schedule.id), res.schedule];
      return res.schedule;
    } catch (err: any) {
      if (isCurrent()) error.value = err?.data?.message || err?.message || 'Failed to create schedule';
      throw err;
    } finally {
      if (isCurrent()) isLoading.value = false;
    }
  }

  async function updateSchedule(id: string, patch: {
    habitId?: string | null;
    title?: string | null;
    destination?: ReminderDestination;
    time?: string;
    daysOfWeek?: number[];
    habitReminderMode?: HabitReminderMode;
    timezone?: string;
    enabled?: boolean;
  }, expectedRevision?: number) {
    const isCurrent = responseGuard();
    isLoading.value = true;
    error.value = null;
    try {
      const current = schedules.value.find((schedule) => schedule.id === id);
      if (!current) throw new Error('Reload reminders before editing this schedule');
      const res = await api.fetchApi<{ schedule: ReminderSchedule }>(`/api/reminders/schedules/${id}`, {
        method: 'PUT',
        body: { ...patch, expectedRevision: expectedRevision ?? current.revision }
      });
      assertCurrent(isCurrent);
      mutationGeneration.value += 1;
      const idx = schedules.value.findIndex((s) => s.id === id);
      if (idx !== -1) {
        schedules.value[idx] = res.schedule;
      }
      return res.schedule;
    } catch (err: any) {
      if (isCurrent()) error.value = err?.data?.message || err?.message || 'Failed to update schedule';
      throw err;
    } finally {
      if (isCurrent()) isLoading.value = false;
    }
  }

  async function deleteSchedule(id: string) {
    const isCurrent = responseGuard();
    isLoading.value = true;
    error.value = null;
    try {
      await api.fetchApi(`/api/reminders/schedules/${id}`, {
        method: 'DELETE'
      });
      assertCurrent(isCurrent);
      mutationGeneration.value += 1;
      schedules.value = schedules.value.filter((s) => s.id !== id);
    } catch (err: any) {
      if (isCurrent()) error.value = err?.data?.message || err?.message || 'Failed to delete schedule';
      throw err;
    } finally {
      if (isCurrent()) isLoading.value = false;
    }
  }

  async function updateSettings(patch: Partial<Pick<ReminderAccountSettings, 'deliveryOptIn' | 'timezone' | 'reactivationEnabled' | 'photoPreviewsEnabled' | 'contextualOfferState'>> & { followDevice?: boolean }) {
    const isCurrent = responseGuard();
    isLoading.value = true;
    error.value = null;
    try {
      const res = await api.fetchApi<{ settings: ReminderAccountSettings }>('/api/reminders/settings', {
        method: 'PUT',
        body: patch
      });
      assertCurrent(isCurrent);
      mutationGeneration.value += 1;
      settings.value = res.settings;
      return res.settings;
    } catch (err: any) {
      if (isCurrent()) error.value = err?.data?.message || err?.message || 'Failed to update reminder settings';
      throw err;
    } finally {
      if (isCurrent()) isLoading.value = false;
    }
  }

  return {
    schedules,
    settings,
    isLoading,
    error,
    fetchSettings,
    fetchSchedules,
    getCachedSchedules,
    createSchedule,
    updateSchedule,
    deleteSchedule,
    updateSettings,
    resetReminderState
  };
}
