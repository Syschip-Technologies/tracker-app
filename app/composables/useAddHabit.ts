const ADD_HABIT_OPEN_KEY = 'habits.addHabit.open';
const ADD_HABIT_MODE_KEY = 'habits.addHabit.mode';
const ADD_HABIT_TARGET_KEY = 'habits.addHabit.target';
const ADD_HABIT_HAS_ENTRIES_KEY = 'habits.addHabit.hasEntries';

export function useAddHabit() {
  const isOpen = useState<boolean>(ADD_HABIT_OPEN_KEY, () => false);
  const mode = useState<'create' | 'edit'>(ADD_HABIT_MODE_KEY, () => 'create');
  const targetHabit = useState<any | null>(ADD_HABIT_TARGET_KEY, () => null);
  const hasEntries = useState<boolean>(ADD_HABIT_HAS_ENTRIES_KEY, () => false);

  const open = () => {
    isOpen.value = true;
  };

  const openCreate = () => {
    mode.value = 'create';
    targetHabit.value = null;
    hasEntries.value = false;
    isOpen.value = true;
  };

  const openEdit = (habit: any, options: { hasEntries?: boolean } = {}) => {
    mode.value = 'edit';
    targetHabit.value = habit;
    hasEntries.value = !!options.hasEntries;
    isOpen.value = true;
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

  return { isOpen, open, close, toggle, openCreate, openEdit, mode, targetHabit, hasEntries };
}
