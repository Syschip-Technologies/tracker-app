export default defineNuxtPlugin(() => {
  if (import.meta.client) {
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
  const { refresh } = useHabitsApi();
  try {
    // Fire-and-forget; refresh will skip network if data is fresh or already loading
    refresh({ silent: true });
  } catch {
    // ignore
  }
}
)
