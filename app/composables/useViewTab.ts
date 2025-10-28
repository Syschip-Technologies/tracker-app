const TAB_KEY = 'view.shell.tab';

type TabKey = 'diary' | 'habits' | 'milestones';

export function useViewTab() {
  const tab = useState<TabKey>(TAB_KEY, () => 'diary');
  const setTab = (value: TabKey) => {
    tab.value = value;
  };
  return { tab, setTab };
}
