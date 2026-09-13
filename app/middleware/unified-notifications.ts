export default defineNuxtRouteMiddleware((to) => {
  if (to.path !== '/app/settings/reminders') return
  return navigateTo({ path: '/app/settings/notifications', query: to.query }, { redirectCode: 302 })
})
