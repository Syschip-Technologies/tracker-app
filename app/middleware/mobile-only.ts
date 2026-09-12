export default defineNuxtRouteMiddleware((to) => {
  const config = useRuntimeConfig()
  const isCapacitorBuild = config.public.appTarget === 'capacitor'
  const isDevelopmentPreview = import.meta.dev
    && isMobileShellPreviewRoute(to.path, to.query.mobileShell)

  if (isCapacitorBuild || isDevelopmentPreview) return

  return navigateTo('/app', {
    replace: true,
    redirectCode: 302
  })
})
