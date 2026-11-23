import type { Habit } from '~~/lib/domain/habits';

export function useHabitArchiving() {
  const api = useHabitsApi();
  const manager = useHabitsManager();
  const billing = useBilling();
  const toast = useToast();
  const confirmToast = useConfirmationToast();
  const candidate = ref<Habit | null>(null);
  const open = ref(false);
  const pending = ref(false);
  const error = ref<string | null>(null);

  function request(habit: Habit) {
    if (pending.value || habit.archivedAt) return;
    candidate.value = habit;
    error.value = null;
    open.value = true;
  }

  function dismiss() {
    if (pending.value) return;
    open.value = false;
    candidate.value = null;
    error.value = null;
  }

  async function confirm(): Promise<string | null> {
    const habit = candidate.value;
    if (!habit || pending.value) return null;
    const current = api.items.value.find(item => item.id === habit.id);
    if (!current || current.archivedAt) {
      dismiss();
      toast.add({ title: 'Habit already changed', description: 'Refresh your habits and try again.', color: 'warning' });
      return null;
    }
    pending.value = true;
    error.value = null;
    try {
      await manager.archiveHabit(habit.id);
      open.value = false;
      candidate.value = null;
      confirmToast({ title: 'Habit archived', description: 'History kept. Restore it from Manage habits.' });
      void billing.fetchStatus(true).catch(() => undefined);
      return habit.id;
    } catch {
      error.value = 'Could not archive this habit. Check your connection and try again.';
      toast.add({ title: 'Habit not archived', description: error.value, color: 'error' });
      return null;
    } finally {
      pending.value = false;
    }
  }

  return { candidate, open, pending, error, request, dismiss, confirm };
}
