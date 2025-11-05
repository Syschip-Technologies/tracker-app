import { computed, watch } from 'vue';
import { useUserPreferences } from './useUserPreferences';

export function useSidebarState() {
  const { sidebarPinned, setSidebarPinned } = useUserPreferences();

  const pinned = useState<boolean>('sidebar.pinned', () => sidebarPinned.value);
  const width = useState<number>('sidebar.width', () => 208);

  watch(sidebarPinned, (value) => {
    if (pinned.value !== value) {
      pinned.value = value;
    }
  });

  const setPinned = (value: boolean) => {
    if (pinned.value === value) return;
    pinned.value = value;
    setSidebarPinned(value);
  };
  const setWidth = (value: number) => { width.value = Math.max(80, Math.round(value)) };

  return {
    pinned: computed(() => pinned.value),
    width: computed(() => width.value),
    setPinned,
    setWidth
  }
}
