import { useAppApi } from './useAppApi';
import type { ReminderSchedule, ReminderKind } from '~~/lib/domain/reminders';

export function useReminders() {
  const api = useAppApi();
  const schedules = useState<ReminderSchedule[]>('reminder_schedules', () => []);
  const isLoading = useState<boolean>('reminders_loading', () => false);
  const error = useState<string | null>('reminders_error', () => null);

  async function fetchSchedules() {
    isLoading.value = true;
    error.value = null;
    try {
      const res = await api.fetchApi<{ schedules: ReminderSchedule[] }>('/api/reminders/schedules');
      schedules.value = res.schedules;
      return res.schedules;
    } catch (err: any) {
      error.value = err?.data?.message || err?.message || 'Failed to fetch schedules';
      throw err;
    } finally {
      isLoading.value = false;
    }
  }

  async function createSchedule(input: {
    kind: ReminderKind;
    habitId?: string | null;
    title?: string | null;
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
    time?: string;
    daysOfWeek?: number[];
    timezone?: string;
    enabled?: boolean;
  }) {
    isLoading.value = true;
    error.value = null;
    try {
      const res = await api.fetchApi<{ schedule: ReminderSchedule }>(`/api/reminders/schedules/${id}`, {
        method: 'PUT',
        body: patch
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

  return {
    schedules,
    isLoading,
    error,
    fetchSchedules,
    createSchedule,
    updateSchedule,
    deleteSchedule
  };
}
