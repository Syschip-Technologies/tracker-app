import type { RouterConfig } from '@nuxt/schema'

export default <RouterConfig>{
  routes: (routes) => {
    if (routes.some(route => route.path === '/sentry-example-page')) {
      return routes
    }

    return [
      ...routes,
      {
        name: 'sentry-example-page',
        path: '/sentry-example-page',
        component: () => import('./pages/sentry-example-page.vue'),
      },
    ]
  },
}
