export default defineNuxtPlugin(nuxtApp => {
  const router = useRouter()
  let revision = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let warmup: ReturnType<typeof import('~/composables/useAppRouteWarmup')['useAppRouteWarmup']> | undefined
  const cancel = () => {
    revision += 1
    if (timer !== undefined) clearTimeout(timer)
    warmup?.cancel()
  }
  const schedule = () => {
    cancel()
    if (nuxtApp.isHydrating || !router.currentRoute.value.path.startsWith('/app')) return
    const current = revision
    timer = setTimeout(async () => {
      try {
        const { useAppRouteWarmup } = await import('~/composables/useAppRouteWarmup')
        if (current !== revision) return
        const created = await nuxtApp.runWithContext(() => useAppRouteWarmup())
        warmup ??= created
        nuxtApp.runWithContext(() => warmup!.schedule())
      } catch {
        // Optional prefetch must never interrupt the foreground route.
      }
    }, 500)
  }
  nuxtApp.hook('app:mounted', schedule)
  nuxtApp.hook('page:finish', schedule)
  nuxtApp.hook('page:start', cancel)
  if (import.meta.hot) import.meta.hot.dispose(cancel)
})
