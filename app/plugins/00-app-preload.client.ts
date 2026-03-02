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
  const preloadHabitEntries = async () => {
    const today = todayKey();
    const activeHabits = (items.value || []).filter((habit) => !habit.archivedAt);
    const requests = buildHabitEntryPreloadRequests(activeHabits, today);
    if (!requests.length) return;
    await Promise.all(requests.map((request) => fetchEntries(request.ids, { from: request.from, to: request.to })));
  };
  try {
    // Fire-and-forget; refresh will skip network if data is fresh or already loading
    if ((items.value || []).length) {
      void preloadHabitEntries();
    }
    void refresh({ silent: true }).then(() => preloadHabitEntries());
  } catch {
    // ignore
  }
}
)
