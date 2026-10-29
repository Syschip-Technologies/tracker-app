export default defineNuxtRouteMiddleware((to) => {
  const config = useRuntimeConfig()
  const isCapacitorBuild = config.public.appTarget === 'capacitor'
  // A native live-reload session is served by the ordinary web-target dev
  // server, so the server cannot identify it as Capacitor. Let hydration make
  // the development-only decision using the authoritative native runtime.
  const isDevelopmentMobileRuntime = import.meta.dev && (
    import.meta.server
    || isCapacitorNativeRuntime()
    || isMobileShellPreviewRoute(to.path, to.query.mobileShell)
  )

  if (isCapacitorBuild || isDevelopmentMobileRuntime) return

  return navigateTo('/app', {
    replace: true,
    redirectCode: 302
  })
})
