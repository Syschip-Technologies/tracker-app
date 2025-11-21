export default defineNuxtPlugin(() => {
  const { items, refresh } = useHabitsApi();

  // If habits are already in memory (e.g. loaded from Habits view), skip.
  if (items.value.length > 0) return;

  try {
    // Fire-and-forget preload; Habits Manager and Habits view
    // will reuse this shared state and avoid a cold fetch on first open.
    refresh();
  } catch {
    // Non-critical; ignore preload failures. UI will fallback to on-demand fetch.
  }
});

