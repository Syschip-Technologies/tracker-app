// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-04-25',
  // Nuxt 4 directory structure and features
  // https://nuxt.com/docs/getting-started/upgrade#testing-nuxt-4
  future: { compatibilityVersion: 4 },
  // Nuxt Modules
  // https://nuxt.com/modules
  alias: {
    'node:path': 'pathe',
    path: 'pathe',
  },
  modules: [
    '@nuxthub/core',
    '@nuxt/fonts',
    '@nuxt/ui',
    '@nuxt/eslint',
    '@nuxtjs/supabase'
  ],
  // Ensure auto-import works with Nuxt 4 app/ directory layout
  components: [
    {
      path: '~/components',
      pathPrefix: false
    }
  ],
  imports: {
    dirs: ['app/composables', 'app/utils']
  },
  css: ['~/assets/css/main.css'],
  ui: {
    fonts: false
  },
  fonts: {
    provider: 'google',
    defaults: {
      weights: [400, 500, 600],
      styles: ['normal'],
      subsets: ['latin'],
    },
    families: [
      { name: 'IBM Plex Sans' },
      { name: 'Figtree' },
      { name: 'Source Sans Pro' },
      { name: 'Outfit' },
    ],
  },
  hub: {
    database: true,
    kv: true,
    blob: true,
    cache: true,
  },
  supabase: {
    redirect: false,
    redirectOptions: {
      login: '/login',
      callback: '/confirm',
      exclude: [],
    },
    useSsrCookies: true,
    cookieOptions: {
      maxAge: 60 * 60 * 24 * 7, // 1 week
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    },
    clientOptions: {
      auth: {
        flowType: 'pkce',
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true,
      },
    },
  },
  experimental: {
    buildCache: false,
    payloadExtraction: true,
    defaults: {
      nuxtLink: {
        prefetchOn: { interaction: true },
      },
    },
  },
  nitro: {
    compressPublicAssets: true,
    experimental: {
      openAPI: false,
    },
    preset: 'cloudflare-module',
    externals: {
      // Don’t inline these into the Worker bundle
      external: [
        'picomatch',
        'micromatch',
        'anymatch',
        'globby',
        'fast-glob',
        '@parcel/watcher',
        '@parcel/watcher-wasm',
        'chokidar',
        'mime'
      ]
    },
    rollupConfig: {
      // Belt and suspenders — keep them external at Rollup level too
      external: [
        'picomatch',
        'micromatch',
        'anymatch',
        'globby',
        'fast-glob',
        '@parcel/watcher',
        '@parcel/watcher-wasm',
        'chokidar',
        'mime'
      ]
    }
  },
  vite: {
    ssr: {
      noExternal: ['picomatch', 'mime'],
    },
  },
  $development: {
    hub: {
      remote: 'preview',
    },
  },
  // Development
  devtools: false,
})
