import * as Sentry from '@sentry/nuxt'

export default defineNuxtPlugin(() => {
  const user = useSupabaseUser()
  const { identifyUser, resetAnalyticsUser } = useAnalytics()

  watch(
    user,
    (value) => {
      const userId = typeof value?.id === 'string' ? value.id : null

      if (!userId) {
        resetAnalyticsUser()
        Sentry.setUser(null)
        return
      }

      identifyUser(userId)
      Sentry.setUser({ id: userId })
    },
    { immediate: true }
  )
})
