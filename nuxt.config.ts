// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-04-25',
  // Nuxt 4 directory structure and features
  // https://nuxt.com/docs/getting-started/upgrade#testing-nuxt-4
  future: { compatibilityVersion: 4 },
  // Nuxt Modules
  // https://nuxt.com/modules
  modules: [
    '@nuxthub/core',
    '@nuxt/fonts',
    '@nuxt/ui',
    '@nuxt/eslint'
  ],
  css: ['~/assets/css/main.css'],
  ui: {
    fonts: false,
  },
  fonts: {
    provider: 'google',
    defaults: {
      weights: [400, 600],
      styles: ['normal'],
      subsets: ['latin'],
    },
    families: [
      { name: 'Outfit' },
      { name: 'IBM Plex Sans' },
    ],
  },
  hub: {
    database: true,
    kv: true,
    blob: true,
    cache: true,
  },
  experimental: {
    buildCache: false,
    payloadExtraction: true,
    defaults: {
      nuxtLink: {
        prefetchOn: 'interaction',
      },
    },
  },
  nitro: {
    compressPublicAssets: true,
    experimental: {
      openAPI: false,
    },
  },
  // Route-level caching: handled per-handler in code (avoid wrapping PUT)
  routeRules: {},
  $development: {
    hub: {
      remote: 'preview',
    },
  },
  // Development
  devtools: false,
})
