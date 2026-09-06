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

  const beginRequest = () => {
    requestRevision.value += 1;
    isOpen.value = true;
  };

  const open = () => {
    beginRequest();
  };

  const openCreate = () => {
    // A new-habit flow belongs to the list, not to any detail surface that may
    // still be mounted underneath a manager or another fullscreen surface.
    mobileHabitDetail.close();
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
    isOpen.value = false;
    mode.value = 'create';
    targetHabit.value = null;
    hasEntries.value = false;
  };

  const toggle = () => {
    isOpen.value = !isOpen.value;
  };

  return { isOpen, open, close, toggle, openCreate, openEdit, mode, targetHabit, hasEntries, requestRevision };
}
