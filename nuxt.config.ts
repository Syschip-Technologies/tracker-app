// https://nuxt.com/docs/api/configuration/nuxt-config

// Local dev should always use the staging/preview backend unless explicitly overridden.
const DEFAULT_DEV_HUB_PROJECT_URL = 'https://81570b06-tracker-app-preview.rohitsathish.workers.dev'
if (process.env.NODE_ENV !== 'production' && !process.env.NUXT_HUB_PROJECT_URL) {
  process.env.NUXT_HUB_PROJECT_URL = DEFAULT_DEV_HUB_PROJECT_URL
}

const stripTrailingSlash = (value: string) => value.replace(/\/+$/g, '')
const DEV_REMOTE_PROJECT_URL =
  process.env.NODE_ENV === 'development' && process.env.NUXT_HUB_PROJECT_URL
    ? stripTrailingSlash(process.env.NUXT_HUB_PROJECT_URL)
    : null

const SUPABASE_UNUSED_IMPORT_NAMES = new Set([
  'PostgrestError',
  'FunctionRegion',
  'FunctionsError',
  'FunctionsFetchError',
  'FunctionsHttpError',
  'FunctionsRelayError',
])

function shouldIgnoreSupabaseUnusedImportWarning(warning: any) {
  const warningId = typeof warning?.id === 'string' ? warning.id : ''
  const warningMessage = typeof warning?.message === 'string' ? warning.message : ''

  const looksLikeUnusedImportWarning =
    warning?.code === 'UNUSED_EXTERNAL_IMPORT' ||
    (warningMessage.includes('is imported from external module') && warningMessage.includes('but never used in'))

  if (!looksLikeUnusedImportWarning) {
    return false
  }

  const isSupabaseJsBundle =
    warningId.includes('@supabase+supabase-js') ||
    warningId.includes('@supabase/supabase-js') ||
    warningMessage.includes('@supabase+supabase-js') ||
    warningMessage.includes('@supabase/supabase-js')

  if (!isSupabaseJsBundle) {
    return false
  }

  const warningNames = Array.isArray(warning?.names) ? warning.names : []
  if (warningNames.some((name: string) => SUPABASE_UNUSED_IMPORT_NAMES.has(name))) {
    return true
  }

  return Array.from(SUPABASE_UNUSED_IMPORT_NAMES).some((name) => warningMessage.includes(name))
}
export default defineNuxtConfig({
  ...(process.env.NUXT_WORKSPACE_DIR ? { workspaceDir: process.env.NUXT_WORKSPACE_DIR } : {}),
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
    db: 'sqlite',
    kv: true,
    blob: true,
    cache: true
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
    typescriptPlugin: true,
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
    // When running `pnpm dev` (node-server), use the preview Worker as the
    // data backend so existing D1/KV/R2 content shows up (and writes persist).
    // Keep auth routes local.
    routeRules: DEV_REMOTE_PROJECT_URL
      ? {
        '/api/app-data': { proxy: { to: `${DEV_REMOTE_PROJECT_URL}/api/app-data` } },
        '/api/day/**': { proxy: { to: `${DEV_REMOTE_PROJECT_URL}/api/day/**` } },
        '/api/journal/**': { proxy: { to: `${DEV_REMOTE_PROJECT_URL}/api/journal/**` } },
        '/api/search/journal': { proxy: { to: `${DEV_REMOTE_PROJECT_URL}/api/search/journal` } },
        '/api/habits/**': { proxy: { to: `${DEV_REMOTE_PROJECT_URL}/api/habits/**` } },
        '/api/preferences': { proxy: { to: `${DEV_REMOTE_PROJECT_URL}/api/preferences` } },
        '/api/milestones/**': { proxy: { to: `${DEV_REMOTE_PROJECT_URL}/api/milestones/**` } },
        '/api/demo/**': { proxy: { to: `${DEV_REMOTE_PROJECT_URL}/api/demo/**` } },
      }
      : {},
    hooks: {
      'rollup:before': (_nitro, config) => {
        const previousOnWarn = config.onwarn
        config.onwarn = (warning, warn) => {
          if (shouldIgnoreSupabaseUnusedImportWarning(warning)) {
            return
          }

          if (typeof previousOnWarn === 'function') {
            previousOnWarn(warning, warn)
            return
          }

          warn(warning)
        }
      },
    },
    // In local `pnpm dev`, we run on Node (no Cloudflare bindings available).
    // Use `cloudflare-module` only for build/deploy.
    preset: process.env.NODE_ENV === 'development' ? 'node-server' : 'cloudflare-module',
    alias: {
      'node:path': 'pathe',
      path: 'pathe'
    },
    externals: {
      inline: ['picomatch']
    }
  },
  vite: {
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
    ],
    ssr: {
      noExternal: ['picomatch'],
    },
  },
  // Development
  devtools: false,
})
