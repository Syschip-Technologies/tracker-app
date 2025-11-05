export default defineNuxtPlugin(() => {
  // Hydrate cache from localStorage immediately and start a background refresh.
  const { loadData } = useDiaryData()
  try {
    // Non-blocking; loadData internally no-ops if fresh (TTL)
    loadData({ silent: true })
  } catch {
    // ignore
  }
})

