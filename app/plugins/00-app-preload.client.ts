export default defineNuxtPlugin(() => {
  let currentPath = '/';

  if (import.meta.client) {
    // Public phone-upload page should stay minimal and must not trigger app-shell preloads.
    // It intentionally runs without auth and will otherwise spam 401s (and slow down the page).
    try {
      currentPath = window.location.pathname || '/';
      if (currentPath.startsWith('/u/')) return;
      if (['/login', '/confirm', '/update-password'].includes(currentPath)) return;
    } catch {
      // ignore
    }

    // In dev, the client runtime (HMR/reconnect) can sometimes re-evaluate plugins.
    // Ensure preloading is strictly once per page lifetime to avoid refetch bursts.
    if ((window as any).__trackerAppPreloadOnce) return;
    (window as any).__trackerAppPreloadOnce = true;
  }

  const isHomeRoute = currentPath === '/app' || currentPath === '/app/';
  const isHabitsRoute = currentPath.startsWith('/app/habits');

  // Preload journal data only from home and only during idle time.
  // Avoid kicking this on non-home routes where it competes with navigation.
  const { loadData } = useJournalData();
  const scheduleJournalPreload = () => {
    if (!isHomeRoute) return;
    const run = () => {
      void loadData({ silent: true }).catch(() => {});
    };

    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      (window as Window & {
        requestIdleCallback: (callback: () => void, options?: { timeout?: number }) => number;
      }).requestIdleCallback(run, { timeout: 1200 });
      return;
    }

    globalThis.setTimeout(run, 350);
  };

  // Preload only the habits list during idle time and never on the habits route itself.
  const habitsApi = useHabitsApi();
  const { refresh, items } = habitsApi;
  const { isDemoMode } = useDemoMode();
  const user = useSupabaseUser();

  const canPreloadHabits = computed(() => {
    const uid = (user.value as any)?.id ?? (user.value as any)?.sub ?? null;
    return !isDemoMode.value && typeof uid === 'string' && uid.length > 0;
  });

  const scheduleHabitListPreload = () => {
    if (isHabitsRoute) return;
    const run = () => {
      if (!canPreloadHabits.value) return;
      if ((items.value || []).length > 0) return;
      void refresh({ silent: true });
    };

    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      (window as Window & {
        requestIdleCallback: (callback: () => void, options?: { timeout?: number }) => number;
      }).requestIdleCallback(run, { timeout: 1200 });
      return;
    }

    globalThis.setTimeout(run, 350);
  };

  try {
    scheduleJournalPreload();
  } catch {
    // ignore
  }

  try {
    scheduleHabitListPreload();
  } catch {
    // ignore
  }
});
