// https://nuxt.com/docs/api/configuration/nuxt-config

import { readFileSync } from 'node:fs'
import { resolve } from 'pathe'

const isDev = process.env.NODE_ENV === 'development'

const readDatabaseIdFromWrangler = (path: string) => {
  try {
    // JSONC-safe: parse via regex instead of JSON.parse.
    const raw = readFileSync(path, 'utf8')
    const m = raw.match(/"database_id"\s*:\s*"([^"]+)"/)
    return m?.[1] ?? null
  } catch {
    return null
  }
}

const CF_ACCOUNT_ID =
  process.env.NUXT_HUB_CLOUDFLARE_ACCOUNT_ID ||
  process.env.CLOUDFLARE_ACCOUNT_ID ||
  null

const CF_API_TOKEN =
  process.env.NUXT_HUB_CLOUDFLARE_API_TOKEN ||
  process.env.CLOUDFLARE_API_TOKEN ||
  null

const CF_DATABASE_ID =
  process.env.NUXT_HUB_CLOUDFLARE_DATABASE_ID ||
  process.env.CLOUDFLARE_DATABASE_ID ||
  (isDev ? readDatabaseIdFromWrangler('wrangler.staging.jsonc') : null)

const DEV_D1_HTTP_ENABLED = isDev && Boolean(CF_ACCOUNT_ID && CF_API_TOKEN && CF_DATABASE_ID)
const DEV_HUB_DB_ALIAS = isDev ? resolve(process.cwd(), 'server/db/d1-http') : null

if (isDev && !DEV_D1_HTTP_ENABLED) {
  throw new Error(
    'Missing Cloudflare D1 HTTP env vars for local dev. Set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, and CLOUDFLARE_DATABASE_ID (or NUXT_HUB_CLOUDFLARE_* equivalents).'
  )
}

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
    // In dev (node-server) we can connect to the preview D1 over HTTP.
    // In prod builds (cloudflare-module) NuxtHub uses the `DB` binding automatically.
    db: isDev
      ? {
        dialect: 'sqlite',
        driver: 'd1-http',
        connection: {
          accountId: CF_ACCOUNT_ID!,
          apiToken: CF_API_TOKEN!,
          databaseId: CF_DATABASE_ID!,
        },
      }
      : 'sqlite',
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
      path: 'pathe',
      ...(DEV_HUB_DB_ALIAS ? { 'hub:db': DEV_HUB_DB_ALIAS } : {})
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
