export default defineNuxtRouteMiddleware(() => {
  const config = useRuntimeConfig()
  if (!import.meta.dev || config.public.appEnv !== 'development') {
    return abortNavigation(createError({ statusCode: 404, statusMessage: 'Page not found' }))
  }
})
