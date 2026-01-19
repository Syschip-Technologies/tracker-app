// https://nuxt.com/docs/api/configuration/nuxt-config
import commonjs from '@rollup/plugin-commonjs'

export default defineNuxtConfig({
  compatibilityDate: '2025-04-25',
  // Nuxt 4 directory structure and features
  // https://nuxt.com/docs/getting-started/upgrade#testing-nuxt-4
  future: { compatibilityVersion: 4 },
  // Work around sporadic source-map WASM "unreachable" errors in dev error parsing.
  sourcemap: { client: false, server: false },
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
    '@nuxtjs/supabase',
    '@nuxtjs/color-mode'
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
  colorMode: {
    preference: 'system',
    fallback: 'light',
    classSuffix: '',
    storage: 'cookie',
    storageKey: 'nuxt-color-mode'
  },
  app: {
    head: {
      link: [],
      script: []
    }
  },
  fonts: {
    provider: 'google',
    defaults: {
      preload: true,
      weights: [400, 500, 600],
      styles: ['normal'],
      subsets: ['latin']
    },
    families: [
      {
        name: 'IBM Plex Sans',
        fallbacks: ['Segoe UI', 'Helvetica Neue', 'Arial', 'system-ui'],
        preload: true,
        global: true
      },
      {
        name: 'Figtree',
        fallbacks: ['Segoe UI', 'Helvetica Neue', 'Arial', 'system-ui'],
        preload: true,
        global: true
      },
      {
        name: 'Source Sans 3',
        fallbacks: ['Segoe UI', 'Helvetica Neue', 'Arial', 'system-ui'],
        preload: true,
        global: true
      },
      {
        name: 'Outfit',
        fallbacks: ['Segoe UI', 'Helvetica Neue', 'Arial', 'system-ui'],
        preload: true,
        global: true
      },
      {
        name: 'Inter',
        fallbacks: ['Segoe UI', 'Helvetica Neue', 'Arial', 'system-ui'],
        preload: true,
        global: true
      },
      {
        name: 'Geist',
        provider: 'none',
        fallbacks: ['Segoe UI', 'Helvetica Neue', 'Arial', 'system-ui']
      }
    ],
  },
  hub: {
    database: true,
    kv: true,
    blob: true,
    cache: true
  },
  $development: {
    hub: {
      remote: true
    }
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
        // Disable auto refresh on boot to avoid noisy refresh attempts with stale tokens in dev.
        // We re-enable it manually after confirming a valid session in supabase-session.client.ts
        autoRefreshToken: false,
      },
    },
  },
  experimental: {
    buildCache: false,
    payloadExtraction: false,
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
    alias: {
      'node:path': 'pathe',
      path: 'pathe'
    },
    externals: {
      inline: ['picomatch']
    }
  },
  vite: {
    resolve: {
      alias: {
        cookie: 'cookie-es',
      },
    },
    plugins: [
      {
        name: 'fix-cookie-cjs-in-browser',
        enforce: 'pre',
        transform(code, id) {
          const normalizedId = id.replaceAll('\\', '/')
          const baseId = normalizedId.split('?', 1)[0]
          if (!baseId.endsWith('/cookie/dist/index.js')) {
            return
          }
          return [
            "import { parse, serialize } from 'cookie-es'",
            "export { parse, serialize }",
            "export default { parse, serialize }",
            '',
          ].join('\n')
        },
      },
      commonjs({
        include: [/postgrest-js\/dist\/cjs\/index\.js/, /cookie\/dist\/index\.js/],
        defaultIsModuleExports: true,
        requireReturnsDefault: 'auto',
        transformMixedEsModules: true,
      }),
    ],
    optimizeDeps: {
      include: [
        'cookie',
        '@supabase/postgrest-js',
        '@supabase/postgrest-js/dist/esm/wrapper.mjs',
      ],
      needsInterop: ['@supabase/postgrest-js'],
      force: true,
    },
    ssr: {
      noExternal: ['picomatch'],
    },
  },
  // Development
  devtools: false,
})
