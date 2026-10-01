import { useAppApi } from './useAppApi';
import type {
  ReminderAccountSettings,
  ReminderDestination,
  ReminderKind,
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

  const currentUserId = () => {
    const current = user.value as { id?: string; sub?: string } | null;
    return current?.id || current?.sub || null;
  };

  function resetReminderState() {
    schedules.value = [];
    settings.value = null;
    isLoading.value = false;
    error.value = null;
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
    });
  }

  async function fetchSchedules() {
    isLoading.value = true;
    error.value = null;
    try {
      const res = await api.fetchApi<{
        settings: ReminderAccountSettings;
        schedules: ReminderSchedule[];
      }>('/api/reminders/schedules', {
        query: { timezone: detectBrowserTimeZone() ?? undefined }
      });
      settings.value = res.settings;
      schedules.value = res.schedules;
      return res.schedules;
    } catch (err: any) {
      error.value = err?.data?.message || err?.message || 'Failed to fetch schedules';
      throw err;
    } finally {
      isLoading.value = false;
    }
  }

  async function fetchSettings() {
    isLoading.value = true;
    error.value = null;
    try {
      const res = await api.fetchApi<{ settings: ReminderAccountSettings }>('/api/reminders/settings', {
        query: { timezone: detectBrowserTimeZone() ?? undefined }
      });
      settings.value = res.settings;
      return res.settings;
    } catch (err: any) {
      error.value = err?.data?.message || err?.message || 'Failed to fetch reminder settings';
      throw err;
    } finally {
      isLoading.value = false;
    }
  }

  async function createSchedule(input: {
    kind: ReminderKind;
    habitId?: string | null;
    title?: string | null;
    destination?: ReminderDestination;
    time: string;
    daysOfWeek: number[];
    timezone: string;
    enabled?: boolean;
  }) {
    isLoading.value = true;
    error.value = null;
    try {
      const res = await api.fetchApi<{ schedule: ReminderSchedule }>('/api/reminders/schedules', {
        method: 'POST',
        body: input
      });
      schedules.value.push(res.schedule);
      return res.schedule;
    } catch (err: any) {
      error.value = err?.data?.message || err?.message || 'Failed to create schedule';
      throw err;
    } finally {
      isLoading.value = false;
    }
  }

  async function updateSchedule(id: string, patch: {
    habitId?: string | null;
    title?: string | null;
    destination?: ReminderDestination;
    time?: string;
    daysOfWeek?: number[];
    timezone?: string;
    enabled?: boolean;
  }) {
    isLoading.value = true;
    error.value = null;
    try {
      const current = schedules.value.find((schedule) => schedule.id === id);
      if (!current) throw new Error('Reload reminders before editing this schedule');
      const res = await api.fetchApi<{ schedule: ReminderSchedule }>(`/api/reminders/schedules/${id}`, {
        method: 'PUT',
        body: { ...patch, expectedRevision: current.revision }
      });
      const idx = schedules.value.findIndex((s) => s.id === id);
      if (idx !== -1) {
        schedules.value[idx] = res.schedule;
      }
      return res.schedule;
    } catch (err: any) {
      error.value = err?.data?.message || err?.message || 'Failed to update schedule';
      throw err;
    } finally {
      isLoading.value = false;
    }
  }

  async function deleteSchedule(id: string) {
    isLoading.value = true;
    error.value = null;
    try {
      await api.fetchApi(`/api/reminders/schedules/${id}`, {
        method: 'DELETE'
      });
      schedules.value = schedules.value.filter((s) => s.id !== id);
    } catch (err: any) {
      error.value = err?.data?.message || err?.message || 'Failed to delete schedule';
      throw err;
    } finally {
      isLoading.value = false;
    }
  }

  async function updateSettings(patch: Partial<Pick<ReminderAccountSettings, 'deliveryOptIn' | 'timezone' | 'reactivationEnabled' | 'contextualOfferState'>>) {
    isLoading.value = true;
    error.value = null;
    try {
      const res = await api.fetchApi<{ settings: ReminderAccountSettings }>('/api/reminders/settings', {
        method: 'PUT',
        body: patch
      });
      settings.value = res.settings;
      return res.settings;
    } catch (err: any) {
      error.value = err?.data?.message || err?.message || 'Failed to update reminder settings';
      throw err;
    } finally {
      isLoading.value = false;
    }
  }

  return {
    schedules,
    settings,
    isLoading,
    error,
    fetchSettings,
    fetchSchedules,
    createSchedule,
    updateSchedule,
    deleteSchedule,
    updateSettings,
    resetReminderState
  };
}
