// https://nuxt.com/docs/api/configuration/nuxt-config

import { readFileSync } from 'node:fs'

const isLocalDev =
  process.env.npm_lifecycle_event === 'dev' ||
  process.env.NUXT_COMMAND === 'dev' ||
  process.argv.includes('dev')

const CLOUDFLARE_ACCOUNT_ID = process.env.NUXT_HUB_CLOUDFLARE_ACCOUNT_ID || null
const CLOUDFLARE_API_TOKEN = process.env.NUXT_HUB_CLOUDFLARE_API_TOKEN || null

const R2_ACCESS_KEY_ID = process.env.NUXT_HUB_R2_ACCESS_KEY_ID || null
const R2_SECRET_ACCESS_KEY = process.env.NUXT_HUB_R2_SECRET_ACCESS_KEY || null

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
    // In local `pnpm dev`, we must never use local sqlite/KV/cache/blob.
    // DB + KV/CACHE/BLOB are wired separately in local dev (via `server/database/client.ts` and `nitro.storage`).
    db: false,
    kv: isLocalDev
      ? {
          driver: 'cloudflare-kv-http',
          accountId: CLOUDFLARE_ACCOUNT_ID!,
          apiToken: CLOUDFLARE_API_TOKEN!,
          namespaceId: previewKvNamespaceId!,
        }
      : true,
    cache: isLocalDev
      ? {
          driver: 'cloudflare-kv-http',
          accountId: CLOUDFLARE_ACCOUNT_ID!,
          apiToken: CLOUDFLARE_API_TOKEN!,
          namespaceId: previewCacheNamespaceId!,
        }
      : true,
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
  },
  runtimeConfig: {
    hubRemoteDev: {
      previewD1DatabaseId: previewD1DatabaseId ?? '',
      previewKvNamespaceId: previewKvNamespaceId ?? '',
      previewCacheNamespaceId: previewCacheNamespaceId ?? '',
      previewR2BucketName: previewR2BucketName ?? '',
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
    // In local `pnpm dev`, we run on Node (no Cloudflare bindings available).
    // Use `cloudflare-module` only for build/deploy.
    preset: isLocalDev ? 'node-server' : 'cloudflare-module',
    alias: {
      'node:path': 'pathe',
      path: 'pathe'
    },
    externals: {
      inline: ['picomatch', 'mime']
    }
  },
  vite: {
    ssr: {
      noExternal: ['picomatch', 'mime'],
    },
  },
  // Development
  devtools: false,
})
