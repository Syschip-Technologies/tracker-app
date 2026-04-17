import { todayKey } from '~/utils/dates';
import { buildHabitEntryPreloadRequests } from '~/utils/habitEntryPreload';

export default defineNuxtPlugin(() => {
  if (import.meta.client) {
    // Public phone-upload page should stay minimal and must not trigger app-shell preloads.
    // It intentionally runs without auth and will otherwise spam 401s (and slow down the page).
    try {
      if (window.location.pathname.startsWith('/u/')) return
      if (['/login', '/confirm', '/update-password'].includes(window.location.pathname)) return
    } catch {
      // ignore
    }

    // In dev, the client runtime (HMR/reconnect) can sometimes re-evaluate plugins.
    // Ensure preloading is strictly once per page lifetime to avoid refetch bursts.
    if ((window as any).__trackerAppPreloadOnce) return
    ;(window as any).__trackerAppPreloadOnce = true
  }
  // Preload journal data from aggregated app-data endpoint
  const { loadData } = useJournalData();
  try {
    // Non-blocking; loadData internally no-ops if fresh (TTL and in-flight guard)
    loadData({ silent: true });
  } catch {
    // ignore
  }

  // Preload habits list so Habits view and manager open warm
  const habitsApi = useHabitsApi();
  const { refresh, items } = habitsApi;
  const { fetchEntries } = useHabitEntries();
  const { ensureLoaded: ensureChartCacheLoaded } = useHabitChartCache();
  const { weekStartsOn } = useUserPreferences();
  const { isDemoMode } = useDemoMode();
  const user = useSupabaseUser();
  const canPreloadHabits = computed(() => {
    const uid = (user.value as any)?.id ?? (user.value as any)?.sub ?? null;
    return !isDemoMode.value && typeof uid === 'string' && uid.length > 0;
  });
  const preloadHabitEntries = async () => {
    if (!canPreloadHabits.value) return;
    const today = todayKey();
    const activeHabits = (items.value || []).filter((habit) => !habit.archivedAt);
    const requests = buildHabitEntryPreloadRequests(activeHabits, today, weekStartsOn.value);
    if (!requests.length) return;
    await Promise.all(requests.map((request) => fetchEntries(request.ids, { from: request.from, to: request.to })));
  };
  const preloadHabitChartMeta = async () => {
    if (!canPreloadHabits.value) return;
    const activeHabits = (items.value || []).filter((habit) => !habit.archivedAt);
    for (const habit of activeHabits) {
      try {
        await ensureChartCacheLoaded(habit.id);
      } catch {
        // ignore individual preload failures; modal will surface them if needed
      }
    }
  };
  const scheduleHabitChartMetaPreload = () => {
    const run = () => { void preloadHabitChartMeta(); };
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      (window as Window & { requestIdleCallback: (callback: () => void) => number }).requestIdleCallback(run);
      return;
    }
    globalThis.setTimeout(run, 250);
  };
  try {
    // Fire-and-forget; refresh will skip network if data is fresh or already loading
    if (canPreloadHabits.value && (items.value || []).length) {
      void preloadHabitEntries();
      scheduleHabitChartMetaPreload();
    }
    if (canPreloadHabits.value) {
      void refresh({ silent: true }).then(() => {
        void preloadHabitEntries();
        scheduleHabitChartMetaPreload();
      });
    }
  } catch {
    // ignore
  }
}
)
