const HABITS_MANAGER_OPEN_KEY = 'habits.manager.open';

export function useHabitsManager() {
  const isOpen = useState<boolean>(HABITS_MANAGER_OPEN_KEY, () => false);

  // Ephemeral state for habits while persistence is pending
  const activeHabits = useState<any[]>('habits.manager.active', () => []);
  const archivedHabits = useState<any[]>('habits.manager.archived', () => []);

  const open = () => {
    isOpen.value = true;
  };

  const close = () => {
    isOpen.value = false;
  };

  const toggle = () => {
    isOpen.value = !isOpen.value;
  };

  const addHabit = (habit: any) => {
    activeHabits.value.push(habit);
  };

  const reorderHabits = (fromIndex: number, toIndex: number) => {
    const habits = [...activeHabits.value];
    const [removed] = habits.splice(fromIndex, 1);
    habits.splice(toIndex, 0, removed);
    activeHabits.value = habits;
  };

  return { isOpen, open, close, toggle, activeHabits, archivedHabits, addHabit, reorderHabits };
}
