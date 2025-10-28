const TAB_KEY = 'view.shell.tab';

type TabKey = 'diary' | 'habits' | 'milestones';

export function useViewTab() {
  const router = import.meta.client ? useRouter() : null;
  const route = import.meta.client ? useRoute() : ({} as any);
  // Source of truth for immediate UI response
  const tab = useState<TabKey>(TAB_KEY, () => 'diary');

  if (import.meta.client) {
    // Keep state in sync with route (when navigation completes)
    watch(
      () => route.path,
      (p: string) => {
        if (!p) return;
        if (p.startsWith('/app/habits')) tab.value = 'habits';
        else if (p.startsWith('/app/milestones')) tab.value = 'milestones';
        else if (p.startsWith('/app')) tab.value = 'diary';
      },
      { immediate: true }
    );
  }

  const setTab = (value: TabKey) => {
    // Optimistically update immediately for snappy UI
    tab.value = value;
    if (!router) return;
    if (value === 'diary') router.push('/app');
    else router.push(`/app/${value}`);
  };

  return { tab, setTab };
}
