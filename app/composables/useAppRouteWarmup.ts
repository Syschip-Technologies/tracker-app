import { computed, toValue, type MaybeRefOrGetter } from 'vue';
import { useTodayKeyState } from '~/composables/useTodayState';
import { buildHabitEntryPreloadRequests } from '~/utils/habitEntryPreload';

type AppView = 'home' | 'journal' | 'habits' | 'story';

type IdleWindow = Window & {
  requestIdleCallback?: (callback: (deadline: IdleDeadline) => void, options?: { timeout?: number }) => number;
};

const WARMUP_ORDER: Record<AppView, AppView[]> = {
  home: ['journal', 'habits', 'story'],
  journal: ['home', 'habits', 'story'],
  habits: ['home', 'journal', 'story'],
  story: ['home', 'journal', 'habits']
};

const parseTodayParts = (dateKey: string) => {
  const [yearRaw = '0', monthRaw = '0'] = dateKey.split('-');
  const year = Number.parseInt(yearRaw, 10);
  const month = Number.parseInt(monthRaw, 10);
  return {
    year: Number.isFinite(year) ? year : 1970,
    month: Number.isFinite(month) ? month : 1
  };
};

const toMonthStart = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}-01`;

const toMonthEnd = (year: number, month: number) => {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
};

const resolveAppView = (path: string): AppView | null => {
  if (path === '/app' || path === '/app/') return 'home';
  if (path.startsWith('/app/journal')) return 'journal';
  if (path.startsWith('/app/habits')) return 'habits';
  if (path.startsWith('/app/story')) return 'story';
  return null;
};

export function useAppRouteWarmup(targetPath?: MaybeRefOrGetter<string | null | undefined>) {
  const route = targetPath === undefined ? useRoute() : null;
  const { isDemoMode } = useDemoMode();
  const todayKey = useTodayKeyState();
  const {
    journalYear,
    journalMonth,
    journalMobileView,
    journalShowMonths,
    storyBirthDate,
    weekStartsOn
  } = useUserPreferences();
  const { useMobileShell } = useMobileShellRuntime();
  const {
    listYear: mobileListYear,
    listMonth: mobileListMonth,
    calendarYear: mobileCalendarYear
  } = useMobileJournalBrowseScope();

  const homeData = useHomeData();
  const journalData = useJournalData();
  const habitsApi = useHabitsApi();
  const habitEntries = useHabitEntries();
  const storyData = useStoryData();

  const currentPath = computed(() => {
    const explicit = targetPath === undefined ? null : toValue(targetPath);
    return explicit || route?.path || '/';
  });
  const currentView = computed<AppView | null>(() => resolveAppView(currentPath.value));
  const journalRange = computed(() => {
    const { year: todayYear, month: todayMonth } = parseTodayParts(todayKey.value);
    const selectedYear = useMobileShell.value
      ? (journalMobileView.value === 'list' ? mobileListYear.value : mobileCalendarYear.value)
      : (journalYear.value ?? todayYear);
    const selectedMonth = useMobileShell.value ? mobileListMonth.value : (journalMonth.value ?? todayMonth);
    if (useMobileShell.value) {
      if (journalMobileView.value === 'calendar') {
        const yearEnd = `${selectedYear}-12-31`;
        return {
          from: `${selectedYear}-01-01`,
          to: yearEnd <= todayKey.value ? yearEnd : todayKey.value
        };
      }
      return {
        from: toMonthStart(selectedYear, selectedMonth),
        to: toMonthEnd(selectedYear, selectedMonth) <= todayKey.value
          ? toMonthEnd(selectedYear, selectedMonth)
          : todayKey.value
      };
    }
    const showMonths = journalShowMonths.value ?? true;

    if (showMonths) {
      return {
        from: toMonthStart(selectedYear, selectedMonth),
        to: `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(new Date(Date.UTC(selectedYear, selectedMonth, 0)).getUTCDate()).padStart(2, '0')}` <= todayKey.value
          ? toMonthEnd(selectedYear, selectedMonth)
          : todayKey.value
      };
    }

    const yearEnd = `${selectedYear}-12-31`;
    return {
      from: `${selectedYear}-01-01`,
      to: yearEnd <= todayKey.value ? yearEnd : todayKey.value
    };
  });
  const activeHabits = computed(() => (habitsApi.items.value || []).filter((habit) => !habit.archivedAt));

  const shouldSkipWarmup = () => {
    if (!import.meta.client) return true;
    if (isDemoMode.value) return true;
    const path = currentPath.value || '/';
    if (!path.startsWith('/app')) return true;
    const connection = (navigator as any)?.connection;
    if (connection?.saveData) return true;
    const effectiveType = String(connection?.effectiveType || '');
    if (effectiveType === 'slow-2g' || effectiveType === '2g') return true;
    return currentView.value == null;
  };

  const warmHome = () => homeData.refresh({ silent: true, forDate: todayKey.value });

  const warmJournal = () => journalData.loadData({ silent: true, range: journalRange.value });

  const warmHabits = async () => {
    await habitsApi.refresh({ silent: true });
    const requests = buildHabitEntryPreloadRequests(activeHabits.value, todayKey.value, weekStartsOn.value);
    if (!requests.length) return;
    await Promise.allSettled(
      requests.map((request) => habitEntries.fetchEntries(request.ids, {
        from: request.from,
        to: request.to
      }))
    );
  };

  const warmStory = () => {
    if (!storyBirthDate.value) return Promise.resolve();
    return storyData.load({ silent: true });
  };

  const createTasks = (): Array<() => Promise<void>> => {
    const view = currentView.value;
    if (!view) return [];

    const taskMap: Record<AppView, () => Promise<void>> = {
      home: async () => { await warmHome(); },
      journal: async () => { await warmJournal(); },
      habits: async () => { await warmHabits(); },
      story: async () => { await warmStory(); }
    };

    return WARMUP_ORDER[view].map((target) => taskMap[target]);
  };

  const schedule = () => {
    const nuxtApp = useNuxtApp();
    const app = nuxtApp as unknown as { __cancelRouteWarmup?: () => void };
    app.__cancelRouteWarmup?.();
    if (shouldSkipWarmup()) return;

    const win = window as IdleWindow;
    const tasks = createTasks();
    if (!tasks.length) return;

    let index = 0;
    let cancelled = false;
    let idleId: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => {
      cancelled = true;
      if (idleId !== undefined) window.cancelIdleCallback?.(idleId);
      if (timer !== undefined) clearTimeout(timer);
    };
    app.__cancelRouteWarmup = cancel;

    const enqueue = () => {
      if (cancelled) return;
      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(() => runNext());
      } else {
        timer = setTimeout(runNext, 500);
      }
    };

    const runNext = () => {
      if (cancelled || index >= tasks.length || shouldSkipWarmup() || document.hidden) return;
      const task = tasks[index++];
      Promise.resolve(task())
        .catch(() => {})
        .finally(() => {
          if (index < tasks.length) enqueue();
        });
    };

    enqueue();
  };

  const nuxtApp = useNuxtApp();
  const cancel = () => (nuxtApp as unknown as { __cancelRouteWarmup?: () => void }).__cancelRouteWarmup?.();
  return { schedule, cancel };
}
