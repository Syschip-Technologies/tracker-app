import { nextTick, watch } from 'vue';

const ADD_HABIT_OPEN_KEY = 'habits.addHabit.open';
const ADD_HABIT_MODE_KEY = 'habits.addHabit.mode';
const ADD_HABIT_TARGET_KEY = 'habits.addHabit.target';
const ADD_HABIT_HAS_ENTRIES_KEY = 'habits.addHabit.hasEntries';
const ADD_HABIT_REQUEST_REVISION_KEY = 'habits.addHabit.requestRevision';

export function useAddHabit() {
  const isOpen = useState<boolean>(ADD_HABIT_OPEN_KEY, () => false);
  const mode = useState<'create' | 'edit'>(ADD_HABIT_MODE_KEY, () => 'create');
  const targetHabit = useState<any | null>(ADD_HABIT_TARGET_KEY, () => null);
  const hasEntries = useState<boolean>(ADD_HABIT_HAS_ENTRIES_KEY, () => false);
  const requestRevision = useState<number>(ADD_HABIT_REQUEST_REVISION_KEY, () => 0);
  const mobileHabitDetail = useMobileHabitDetailRequest();
  const billingPaywall = useBillingPaywall();
  const manager = useHabitsManager();
  const suspended = useState<boolean>('habits.addHabit.suspended', () => false);
  const resuming = useState<boolean>('habits.addHabit.resuming', () => false);

  const beginRequest = () => {
    requestRevision.value += 1;
    isOpen.value = true;
  };

  const open = () => {
    beginRequest();
  };

  const openCreate = async (options: { admitted?: boolean; preserveMobileDetail?: boolean } = {}) => {
    if (!options.admitted && !await billingPaywall.admit({
      resource: 'active_habits', action: 'create_habit',
      onFree: () => manager.open(),
      onUnlocked: () => openCreate({ admitted: true, preserveMobileDetail: options.preserveMobileDetail })
    })) return;
    // A new-habit flow belongs to the list, not to any detail surface that may
    // still be mounted underneath a manager or another fullscreen surface,
    // except when the detail itself is the explicit launch context.
    if (!options.preserveMobileDetail) mobileHabitDetail.close();
    mode.value = 'create';
    targetHabit.value = null;
    hasEntries.value = false;
    beginRequest();
  };

  const openEdit = (habit: any, options: { hasEntries?: boolean } = {}) => {
    mode.value = 'edit';
    targetHabit.value = habit;
    hasEntries.value = !!options.hasEntries;
    beginRequest();
  };

  const close = () => {
    suspended.value = false;
    resuming.value = false;
    isOpen.value = false;
    mode.value = 'create';
    targetHabit.value = null;
    hasEntries.value = false;
  };

  const suspendForManagement = async () => {
    if (!isOpen.value) return await manager.open();
    suspended.value = true;
    isOpen.value = false;
    try { await manager.open(); }
    catch {
      manager.close();
      resuming.value = true;
      suspended.value = false;
      isOpen.value = true;
      await nextTick();
      resuming.value = false;
    }
  };
  watch(manager.isOpen, (managerOpen) => {
    if (!managerOpen && suspended.value) {
      resuming.value = true;
      suspended.value = false;
      isOpen.value = true;
      void nextTick(() => { resuming.value = false; });
    }
  });

  const toggle = () => {
    isOpen.value = !isOpen.value;
  };

  return { isOpen, open, close, toggle, openCreate, openEdit, mode, targetHabit, hasEntries,
    requestRevision, suspended, resuming, suspendForManagement };
}
