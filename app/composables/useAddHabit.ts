const ADD_HABIT_OPEN_KEY = 'habits.addHabit.open';

export function useAddHabit() {
  const isOpen = useState<boolean>(ADD_HABIT_OPEN_KEY, () => false);

  const open = () => {
    isOpen.value = true;
  };

  const close = () => {
    isOpen.value = false;
  };

  const toggle = () => {
    isOpen.value = !isOpen.value;
  };

  return { isOpen, open, close, toggle };
}
