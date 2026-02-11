// https://nuxt.com/docs/api/configuration/nuxt-config

import { readFileSync } from 'node:fs'

const isLocalDev =
  process.env.npm_lifecycle_event === 'dev' ||
  process.env.NUXT_COMMAND === 'dev' ||
  process.argv.includes('dev')

const CLOUDFLARE_ACCOUNT_ID = process.env.NUXT_HUB_CLOUDFLARE_ACCOUNT_ID || null
const CLOUDFLARE_API_TOKEN = process.env.NUXT_HUB_CLOUDFLARE_API_TOKEN || null

const readWranglerJsonc = (url: URL) => readFileSync(url, 'utf-8')
const stripJsonc = (value: string) =>
  value
    .replaceAll(/\/\*[\s\S]*?\*\//g, '')
    .replaceAll(/(^|\s)\/\/.*$/gm, '')

const extractWranglerBindingValue = (
  jsonc: string,
  binding: string,
  key: 'database_id' | 'id' | 'bucket_name'
) => {
  const cleaned = stripJsonc(jsonc)
  const re = new RegExp(
    `"binding"\\s*:\\s*"${binding}"[\\s\\S]*?"${key}"\\s*:\\s*"([^"]+)"`,
    'm'
  )
  return re.exec(cleaned)?.[1] ?? null
}

const previewWranglerJsonc = readWranglerJsonc(new URL('./wrangler.staging.jsonc', import.meta.url))
const previewD1DatabaseId = extractWranglerBindingValue(previewWranglerJsonc, 'DB', 'database_id')
const previewKvNamespaceId = extractWranglerBindingValue(previewWranglerJsonc, 'KV', 'id')
const previewCacheNamespaceId = extractWranglerBindingValue(previewWranglerJsonc, 'CACHE', 'id')
const previewR2BucketName = extractWranglerBindingValue(previewWranglerJsonc, 'BLOB', 'bucket_name')

if (isLocalDev && (!CLOUDFLARE_ACCOUNT_ID || !CLOUDFLARE_API_TOKEN)) {
  throw new Error(
    'Missing Cloudflare credentials for local remote dev. Set NUXT_HUB_CLOUDFLARE_ACCOUNT_ID and NUXT_HUB_CLOUDFLARE_API_TOKEN.'
  )
}

const R2_ACCESS_KEY_ID = process.env.NUXT_HUB_R2_ACCESS_KEY_ID || null
const R2_SECRET_ACCESS_KEY = process.env.NUXT_HUB_R2_SECRET_ACCESS_KEY || null

if (
  isLocalDev &&
  (!previewD1DatabaseId || !previewKvNamespaceId || !previewCacheNamespaceId || !previewR2BucketName)
) {
  throw new Error(
    'Missing preview Cloudflare binding IDs in wrangler.staging.jsonc. Expected D1 binding DB, KV binding KV, CACHE binding CACHE and R2 binding BLOB.'
  )
}

if (isLocalDev && (!R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY)) {
  throw new Error(
    'Missing Cloudflare R2 credentials for local remote dev. Set NUXT_HUB_R2_ACCESS_KEY_ID and NUXT_HUB_R2_SECRET_ACCESS_KEY.'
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
    // In local `pnpm dev`, we must never use local sqlite/KV/cache.
    // DB + KV/CACHE are wired separately (see `runtimeConfig.hubRemoteDev` and `nitro.storage`).
    db: isLocalDev ? false : 'sqlite',
    kv: isLocalDev ? false : true,
    blob: isLocalDev
      ? {
          driver: 's3',
          accessKeyId: R2_ACCESS_KEY_ID!,
          secretAccessKey: R2_SECRET_ACCESS_KEY!,
          bucket: previewR2BucketName!,
          region: 'auto',
          endpoint: `https://${CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        }
      : true,
    cache: isLocalDev ? false : true,
  },
  runtimeConfig: {
    hubRemoteDev: {
      previewD1DatabaseId: previewD1DatabaseId ?? '',
      previewKvNamespaceId: previewKvNamespaceId ?? '',
      previewCacheNamespaceId: previewCacheNamespaceId ?? '',
    },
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
    ...(isLocalDev
      ? {
          storage: {
            kv: {
              driver: 'cloudflare-kv-http',
              accountId: CLOUDFLARE_ACCOUNT_ID!,
              apiToken: CLOUDFLARE_API_TOKEN!,
              namespaceId: previewKvNamespaceId!,
            },
            cache: {
              driver: 'cloudflare-kv-http',
              accountId: CLOUDFLARE_ACCOUNT_ID!,
              apiToken: CLOUDFLARE_API_TOKEN!,
              namespaceId: previewCacheNamespaceId!,
            },
          },
        }
      : {}),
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
    preset: isLocalDev ? 'node-server' : 'cloudflare-module',
    alias: {
      'node:path': 'pathe',
      path: 'pathe',
    },
    externals: {
      inline: ['picomatch']
    }
  },
  vite: {
    server: isLocalDev
      ? {
          // Prevent brief websocket blips (sleep/alt-tab/network transitions) from forcing a full reload.
          hmr: {
            timeout: 120_000,
          },
          // Some local-only runtime directories can be written to during dev (NuxtHub, Wrangler, caches).
          // If the watcher sees these changes it may trigger rebuilds/restarts, which look like "refresh on focus".
          watch: {
            ignored: [
              '**/.git/**',
              '**/node_modules/**',
              '**/.nuxt/**',
              '**/.output/**',
              '**/dist/**',
              '**/_wt/**',
              '**/.wrangler/**',
              '**/.data/**',
              '**/.cache/**',
              '**/.xdg-config/**',
              '**/.home/**',
              '**/.serena/**',
              '**/dev_logs.log',
            ],
          },
        }
      : undefined,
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
