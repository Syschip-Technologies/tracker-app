// https://nuxt.com/docs/api/configuration/nuxt-config

import { copyFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ModuleOptions as HubOptions } from '@nuxthub/core'
import { STORY_EXTRACTION_DEFAULT_MODEL } from './lib/domain/storyIngestionConfig'
import { appIcons } from './app/utils/appIcons'
import { ACCOUNT_DATA_RUNTIME_DEFAULTS } from './lib/config/accountDataRuntime'
import { configuredSourceArchiveUrl, sourceArchiveLinkHeader } from './lib/domain/sourceArchive'
import { SITE_NAME, SITE_ORIGIN } from './lib/marketing/site'

const isLocalDev =
  process.env.npm_lifecycle_event === 'dev' ||
  process.env.NUXT_COMMAND === 'dev' ||
  process.argv.includes('dev')

const disableHmr = process.env.NUXT_DEV_DISABLE_HMR === '1'
const NUXT_WORKSPACE_DIR = process.env.NUXT_WORKSPACE_DIR || null
const typecheckBuildDir = process.env.NUXT_TYPECHECK_BUILD_DIR
const appTarget = process.env.NUXT_PUBLIC_APP_TARGET || 'web'
const isCapacitorTarget = appTarget === 'capacitor'
const mobileApiOrigin = (process.env.NUXT_PUBLIC_MOBILE_API_ORIGIN || '').replace(/\/+$/, '')
const webOrigin = (process.env.NUXT_PUBLIC_WEB_ORIGIN || (isLocalDev ? 'http://localhost:3000' : '')).replace(/\/+$/, '')
const phoneUploadBaseUrl = (process.env.NUXT_PUBLIC_PHONE_UPLOAD_BASE_URL || '').replace(/\/+$/, '')
const capacitorHubBlobStub = fileURLToPath(new URL('./stubs/capacitorHubBlobStub.ts', import.meta.url))
const apiErrorHandler = fileURLToPath(new URL('./server/error.ts', import.meta.url))
const vidstackProdPlayer = fileURLToPath(new URL('./node_modules/vidstack/prod/define/vidstack-player.js', import.meta.url))
const vidstackProdPlayerUi = fileURLToPath(new URL('./node_modules/vidstack/prod/define/vidstack-player-ui.js', import.meta.url))
const vidstackProdPlyrLayout = fileURLToPath(new URL('./node_modules/vidstack/prod/define/plyr-layout.js', import.meta.url))
const appEnv = process.env.NUXT_PUBLIC_APP_ENV || (isLocalDev ? 'development' : 'preview')
const isProductionApp = appEnv === 'production'
if (isProductionApp && isCapacitorTarget && (!process.env.AMD_MOBILE_ARCHIVE_REVISION
  || process.env.AMD_MOBILE_ARCHIVE_REVISION !== process.env.NUXT_PUBLIC_RELEASE)) {
  throw new Error('Use the production mobile wrapper to verify the matching source archive before generating the shell.')
}
const sourceOfferUrl = configuredSourceArchiveUrl(
  process.env.NUXT_PUBLIC_SOURCE_OFFER_REPOSITORY || '',
  process.env.NUXT_PUBLIC_RELEASE || '',
  isProductionApp
)
if (isProductionApp && (process.env.WORKERS_CI === '1' || process.env.WORKERS_CI_COMMIT_SHA)
  && process.env.NUXT_PUBLIC_RELEASE !== process.env.WORKERS_CI_COMMIT_SHA) {
  throw new Error('The source offer revision differs from the Workers build commit.')
}
const billingEnvironment = process.env.NUXT_BILLING_ENVIRONMENT
  || (appEnv === 'production' ? 'production' : appEnv === 'preview' ? 'staging' : 'development')
const includeGatewayTest = !isCapacitorTarget && (
  (appEnv === 'preview' && billingEnvironment === 'staging')
  || (appEnv === 'development' && ['development', 'test'].includes(billingEnvironment))
)
const analyticsEnabled = process.env.NUXT_PUBLIC_ANALYTICS_ENABLED === 'true'
const posthogPublicKey = process.env.NUXT_PUBLIC_POSTHOG_KEY || ''
const posthogHost = process.env.NUXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com'
// Browser network allowlist (CSP connect-src). Sentry reports through the
// same-origin /api/bridge tunnel. A payment provider added later must extend this.
const originOf = (value: string | undefined) => {
  try { return value ? new URL(value).origin : null } catch { return null }
}
const supabaseOrigin = originOf(process.env.SUPABASE_URL) ?? 'https://*.supabase.co'
const posthogOrigin = originOf(posthogHost)
// Razorpay Standard Checkout (checkout.js loads from checkout.razorpay.com; it calls api/lumberjack
// and renders its form and 3-D Secure steps in frames, which frame-src already allows over HTTPS).
const razorpayOrigins = ['https://checkout.razorpay.com', 'https://api.razorpay.com', 'https://lumberjack.razorpay.com']
// Bundled mobile builds run at capacitor://localhost (iOS) or https://localhost (Android), so their backend
// (API, media, Sentry tunnel) is cross-origin and must be listed explicitly; on the web it is 'self'.
const mobileApiSources = isCapacitorTarget && originOf(mobileApiOrigin) ? [originOf(mobileApiOrigin)!] : []
const cspConnectSources = [
  "'self'",
  ...mobileApiSources,
  supabaseOrigin,
  ...(analyticsEnabled && posthogOrigin ? [posthogOrigin, posthogOrigin.replace('.i.posthog.com', '-assets.i.posthog.com')] : []),
  // Web billing checkout (Razorpay).
  ...razorpayOrigins,
  ...(isLocalDev ? ['ws:', 'wss:', 'http://localhost:*'] : [])
]
const sentryDsn = process.env.NUXT_PUBLIC_SENTRY_DSN || process.env.SENTRY_DSN || ''
const sentryEnabled = sentryDsn.length > 0
const sentryRelease =
  process.env.SENTRY_RELEASE
  || process.env.WORKERS_CI_COMMIT_SHA
  || process.env.NUXT_PUBLIC_RELEASE
  || process.env.CF_PAGES_COMMIT_SHA
  || process.env.GITHUB_SHA
  || ''
const sentryDist =
  process.env.SENTRY_DIST
  || (process.env.WORKERS_CI_COMMIT_SHA ? process.env.WORKERS_CI_COMMIT_SHA.slice(0, 12) : '')
  || (process.env.CF_PAGES_COMMIT_SHA ? process.env.CF_PAGES_COMMIT_SHA.slice(0, 12) : '')
const sentryOrg = process.env.SENTRY_ORG || 'dayweave'
const sentryProject = process.env.SENTRY_PROJECT || 'javascript-nuxt'
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN || ''
const sentrySourceMapsConfigured =
  sentryEnabled && !isLocalDev && Boolean(sentryAuthToken && sentryOrg && sentryProject)
// Cloudflare CI builds can OOM when generating/uploading large client sourcemaps.
// Keep this opt-in so default preview/prod pipelines stay stable.
const sentryClientSourceMapsOptIn =
  process.env.NUXT_ENABLE_SENTRY_CLIENT_SOURCEMAPS === '1'
  || process.env.NUXT_ENABLE_SENTRY_CLIENT_SOURCEMAPS === 'true'
const sentryBuildSourceMapsEnabled = sentrySourceMapsConfigured && sentryClientSourceMapsOptIn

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

// Dev-only pre-bundling: list lazily imported client packages here, or the first visit that reaches one
// triggers a Vite re-optimize and full page reload. Add entries Vite reports as "discovered at runtime".
const VITE_OPTIMIZE_DEPS_INCLUDE = [
  '@aparajita/capacitor-secure-storage',
  '@capacitor/app',
  '@capacitor/browser',
  '@capacitor/camera',
  '@capacitor/core',
  '@capacitor/filesystem',
  '@capacitor/haptics',
  '@capacitor/keyboard',
  '@capacitor/local-notifications',
  '@capacitor/network',
  '@capacitor/splash-screen',
  '@capacitor/status-bar',
  '@capgo/capacitor-audio-recorder',
  '@internationalized/date',
  '@revenuecat/purchases-capacitor',
  'posthog-js',
  '@sentry/browser',
  '@sentry/nuxt',
  '@nuxt/ui > prosemirror-state',
  '@nuxt/ui > prosemirror-transform',
  '@nuxt/ui > prosemirror-model',
  '@nuxt/ui > prosemirror-view',
  '@nuxt/ui > prosemirror-gapcursor',
  '@supabase/supabase-js',
  '@vueuse/core',
  'html-to-image',
  'uqr',
  'zod',
]

if (isCapacitorTarget && !mobileApiOrigin) {
  throw new Error(
    'Missing NUXT_PUBLIC_MOBILE_API_ORIGIN for Capacitor builds. Set it to the deployed backend origin, for example https://allmydays.co.'
  )
}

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
  ...(NUXT_WORKSPACE_DIR
    ? { workspaceDir: NUXT_WORKSPACE_DIR }
    : {}),
  // Vite and Vue compile against the root tsconfig, which extends .nuxt.
  ...(typecheckBuildDir ? { buildDir: typecheckBuildDir } : {}),
  appConfig: {
    sourceOfferUrl: sourceOfferUrl || ''
  },
  ssr: !isCapacitorTarget,
  compatibilityDate: '2025-04-25',
  // Nuxt 4 directory structure and features
  // https://nuxt.com/docs/getting-started/upgrade#testing-nuxt-4
  future: { compatibilityVersion: 4 },
  // Keep Sentry source maps limited to browser bundles. Full server+client maps
  // push Cloudflare's build memory too hard for this app and are not required
  // for the main debugging value we want from preview/prod Sentry.
  sourcemap: isLocalDev
    ? { client: false, server: false }
    : {
        client: sentryBuildSourceMapsEnabled ? 'hidden' : false,
        server: false
      },
  // Nuxt Modules
  // https://nuxt.com/modules
  alias: {
    ...(isCapacitorTarget ? { 'hub:blob': capacitorHubBlobStub } : {}),
    'node:path': 'pathe',
    path: 'pathe',
  },
  modules: [
    ...(isCapacitorTarget ? [] : ['@nuxthub/core']),
    '@nuxt/fonts',
    '@nuxt/ui',
    '@nuxtjs/supabase',
    '@nuxtjs/color-mode',
    '@sentry/nuxt/module',
    'nuxt-security',
    '@nuxtjs/robots'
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
  vue: {
    compilerOptions: {
      isCustomElement: (tag) => tag.startsWith('media-')
    }
  },
  ui: {
    fonts: false
  },
  icon: {
    // Every collection the app uses is installed and served by /api/_nuxt_icon. The public Iconify API is
    // outside CSP connect-src, so a slow local response must not race into a blocked request.
    fallbackToApi: false,
    clientBundle: {
      // Web fetches other icons from its server on demand. Bundled mobile builds have no server, so they bundle
      // every icon the source names, plus Nuxt UI's built-in defaults (close, chevrons, loaders).
      scan: isCapacitorTarget
        ? { globInclude: ['{app,lib}/**/*.{vue,ts}', 'node_modules/@nuxt/ui/dist/shared/*.mjs'], globExclude: ['app/pages/dev/**'] }
        : false,
      icons: [
        ...new Set(Object.values(appIcons).map(icon => icon.replace(/^i-([^-]+)-/, '$1:'))),
        'ion:footsteps',
        'lucide:arrow-right',
        'lucide:calendar',
        'lucide:calendar-fold',
        'lucide:check-circle-2',
        'lucide:chevron-down',
        'lucide:chevron-left',
        'lucide:chevron-right',
        'lucide:flask-conical',
        'lucide:gauge',
        'lucide:house',
        'lucide:layout-panel-top',
        'lucide:link',
        'lucide:log-out',
        'lucide:list-chevrons-down-up',
        'lucide:list-chevrons-up-down',
        'lucide:menu',
        'lucide:moon-star',
        'lucide:more-vertical',
        'lucide:notebook-pen',
        'lucide:palette',
        'lucide:panel-right-close',
        'lucide:panel-right-open',
        'ph:intersection-duotone',
        'lucide:pin',
        'lucide:pencil-line',
        'lucide:plus-circle',
        'lucide:search',
        'lucide:settings-2',
        'lucide:sliders-horizontal',
        'lucide:sun'
      ]
    }
  },
  colorMode: {
    // First load is dark for everyone (owner, 2026-10-16); a saved choice, including System, wins after that.
    preference: 'dark',
    fallback: 'dark',
    classSuffix: '',
    storage: 'cookie',
    storageKey: 'nuxt-color-mode'
  },
  app: {
    viewTransition: false,
    head: {
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' }
      ],
      link: [
        { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico?v=3' },
        { rel: 'shortcut icon', href: '/favicon.ico?v=3' },
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32x32.png?v=3' },
        { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png?v=3' },
        { rel: 'icon', type: 'image/png', sizes: '192x192', href: '/icon-192.png?v=3' },
        { rel: 'icon', type: 'image/png', sizes: '512x512', href: '/icon-512.png?v=3' }
      ],
      script: []
    }
  },
  sentry: {
    enabled: sentryEnabled,
    org: sentryOrg || undefined,
    project: sentryProject || undefined,
    authToken: sentryAuthToken || undefined,
    release: sentryRelease
      ? { name: sentryRelease }
      : undefined,
    sourcemaps: {
      disable: !sentryBuildSourceMapsEnabled,
      filesToDeleteAfterUpload: ['.output/**/public/**/*.map']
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
        preload: false,
        global: true
      },
      {
        name: 'Figtree',
        fallbacks: ['Segoe UI', 'Helvetica Neue', 'Arial', 'system-ui'],
        preload: false,
        global: true
      },
      {
        name: 'Source Sans 3',
        fallbacks: ['Segoe UI', 'Helvetica Neue', 'Arial', 'system-ui'],
        preload: true,
        global: true
      },
      {
        name: 'Carlito',
        fallbacks: ['Calibri', 'Segoe UI', 'Arial', 'system-ui'],
        weights: [400, 700],
        styles: ['normal', 'italic'],
        preload: false,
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
        preload: false,
        global: true
      },
      {
        name: 'Geist',
        provider: 'none',
        fallbacks: ['Segoe UI', 'Helvetica Neue', 'Arial', 'system-ui']
      }
    ],
  },
  ...(!isCapacitorTarget ? {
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
    } satisfies HubOptions,
  } : {}),
  runtimeConfig: {
    storyLifeSetup: {
      enabled: process.env.NUXT_STORY_LIFE_SETUP_ENABLED === 'true',
      providerPolicyAttested: process.env.NUXT_STORY_LIFE_SETUP_PROVIDER_POLICY_ATTESTED === 'true',
      requireProviderPolicyAttestation: appEnv === 'production' || appEnv === 'preview',
      geminiApiKey: process.env.NUXT_STORY_LIFE_SETUP_GEMINI_API_KEY || '',
      model: STORY_EXTRACTION_DEFAULT_MODEL,
      // Every processing attempt counts, including provider failures and cancels, so 3 a day could end a first run.
      // 10 per user leaves room to retry; the global cap bounds worst-case spend (~$0.03 per 10-minute recording).
      userDailyAttempts: 10,
      globalDailyAttempts: 1000
    },
    fcm: {
      projectId: process.env.FCM_PROJECT_ID || '',
      clientEmail: process.env.FCM_CLIENT_EMAIL || '',
      privateKey: process.env.FCM_PRIVATE_KEY || ''
    },
    reminders: {
      enabled: process.env.NUXT_REMINDERS_ENABLED === 'true',
      richMediaEnabled: process.env.NUXT_REMINDERS_RICH_MEDIA_ENABLED === 'true',
      mediaSigningSecret: process.env.REMINDER_MEDIA_SIGNING_SECRET || ''
    },
    appleSignIn: {
      teamId: process.env.APPLE_TEAM_ID || '',
      keyId: process.env.APPLE_SIGN_IN_KEY_ID || '',
      privateKey: process.env.APPLE_SIGN_IN_PRIVATE_KEY || '',
      bundleId: process.env.APPLE_BUNDLE_ID || 'co.allmydays.app',
      servicesId: process.env.APPLE_SERVICES_ID || 'co.allmydays.app.auth',
      encryptionKey: process.env.APPLE_CREDENTIAL_ENCRYPTION_KEY || ''
    },
    accountData: {
      ...ACCOUNT_DATA_RUNTIME_DEFAULTS,
      operationsSecret: process.env.ACCOUNT_DATA_OPERATIONS_SECRET || '',
      deletionHmacSecret: process.env.ACCOUNT_DELETION_HMAC_SECRET || '',
      supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || ''
    },
    hubRemoteDev: {
      previewD1DatabaseId: previewD1DatabaseId ?? '',
      previewKvNamespaceId: previewKvNamespaceId ?? '',
      previewCacheNamespaceId: previewCacheNamespaceId ?? '',
    },
    sentry: {
      dsn: sentryDsn,
      release: sentryRelease,
      dist: sentryDist
    },
    billing: {
      enabled: process.env.NUXT_BILLING_ENABLED === 'true',
      quotaEnforcementEnabled: process.env.NUXT_BILLING_QUOTA_ENFORCEMENT === 'true',
      environment: billingEnvironment,
      webEnabled: process.env.NUXT_BILLING_WEB_ENABLED === 'true',
      appleEnabled: process.env.NUXT_BILLING_APPLE_ENABLED === 'true',
      googleEnabled: process.env.NUXT_BILLING_GOOGLE_ENABLED === 'true',
      operationsSecret: process.env.BILLING_OPERATIONS_SECRET || '',
      acquisitionRolloutAt: process.env.BILLING_ACQUISITION_ROLLOUT_AT || '',
      revenueCatSecretKey: process.env.REVENUECAT_SECRET_KEY || '',
      revenueCatWebhookSecret: process.env.REVENUECAT_WEBHOOK_SECRET || '',
      revenueCatWebhookAuthSecret: process.env.REVENUECAT_WEBHOOK_AUTH_SECRET || '',
      revenueCatProjectId: process.env.REVENUECAT_PROJECT_ID || ''
    },
    public: {
      appEnv,
      // Restore local/preview exports; production remains an explicit rollout.
      // Keep the presentation kill switch independent of backend admission gates.
      accountExportUiEnabled: process.env.NUXT_PUBLIC_ACCOUNT_EXPORT_UI_ENABLED === undefined
        ? !isProductionApp
        : process.env.NUXT_PUBLIC_ACCOUNT_EXPORT_UI_ENABLED === 'true',
      auth: {
        // Shown only once Apple, Supabase and the server revocation key are configured (T0039).
        appleEnabled: process.env.NUXT_PUBLIC_AUTH_APPLE_ENABLED === 'true'
      },
      billing: {
        enabled: process.env.NUXT_BILLING_ENABLED === 'true',
        webEnabled: process.env.NUXT_BILLING_WEB_ENABLED === 'true',
        appleEnabled: process.env.NUXT_BILLING_APPLE_ENABLED === 'true',
        googleEnabled: process.env.NUXT_BILLING_GOOGLE_ENABLED === 'true',
        revenueCatIosKey: process.env.NUXT_PUBLIC_BILLING_REVENUECAT_IOS_KEY || '',
        revenueCatAndroidKey: process.env.NUXT_PUBLIC_BILLING_REVENUECAT_ANDROID_KEY || ''
      },
      analytics: {
        enabled: analyticsEnabled,
        sources: process.env.NUXT_PUBLIC_ANALYTICS_SOURCES || '',
        media: process.env.NUXT_PUBLIC_ANALYTICS_MEDIA || '',
        campaigns: process.env.NUXT_PUBLIC_ANALYTICS_CAMPAIGNS || '',
        referrerMap: process.env.NUXT_PUBLIC_ANALYTICS_REFERRER_MAP || '',
        productIds: process.env.NUXT_PUBLIC_ANALYTICS_PRODUCT_IDS || '',
        offeringIds: process.env.NUXT_PUBLIC_ANALYTICS_OFFERING_IDS || ''
      },
      appTarget,
      // Beta feedback (HUMAN_TO_DO Q1): the owner's Google Form, as its pre-filled link (answers VERSION, PLATFORM, SCREEN).
      // NUXT_PUBLIC_FEEDBACK_FORM_URL overrides it; set it to an empty value to hide the floating Feedback button
      // (components/app/FeedbackButton.vue). Native builds keep the value they were built with.
      feedbackFormUrl: process.env.NUXT_PUBLIC_FEEDBACK_FORM_URL
        ?? '?usp=pp_url&entry.117017443=VERSION&entry.1700891700=PLATFORM&entry.271773688=SCREEN',
      mobileApiOrigin,
      webOrigin,
      phoneUploadBaseUrl,
      posthog: {
        publicKey: posthogPublicKey,
        host: posthogHost,
        debug: isLocalDev && analyticsEnabled
      },
      sentry: {
        dsn: sentryDsn,
        release: sentryRelease,
        dist: sentryDist
      }
    }
  },
  hooks: {
    'nitro:build:public-assets'(nitro) {
      copyFileSync(new URL('./LICENSE', import.meta.url), join(nitro.options.output.publicDir, 'LICENSE'))
    },
    'pages:extend'(pages) {
      for (let index = pages.length - 1; index >= 0; index -= 1) {
        const path = pages[index]!.path
        const devPage = path === '/dev' || path.startsWith('/dev/')
        if ((!isLocalDev && devPage) || (!includeGatewayTest && path === '/pay-test')) pages.splice(index, 1)
      }
    },
    'prerender:routes'({ routes }) {
      if (isCapacitorTarget) {
        routes.clear()
      }
    },
    'vite:extendConfig'(config, { isClient }) {
      if (!isLocalDev || isClient) {
        return
      }

      // Vite 7's server environment creates a WebSocket even though Nuxt
      // disables its HMR. Client HMR already uses Nuxt's HTTP server.
      Object.assign(config, {
        server: { ...config.server, ws: false }
      })
    }
  },
  security: {
    removeLoggers: false,
    sri: false,
    requestSizeLimiter: {
      maxRequestSizeInBytes: 2_000_000,
      maxUploadFileRequestInBytes: 25_000_000,
      throwError: true
    },
    // Its limiter is per-isolate memory on Workers and cannot enforce anything.
    // Abuse limits use the shared Cloudflare bindings (server/utils/burstRateLimit.ts).
    rateLimiter: false,
    allowedMethodsRestricter: {
      methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      throwError: true
    },
    hidePoweredBy: true,
    headers: {
      // Razorpay's checkout runs in cross-origin frames and popups. nuxt-security's default COEP
      // (credentialless) makes browsers refuse any frame that does not itself send COEP and CORP, which
      // theirs don't ("api.razorpay.com refused to connect"); nothing here needs cross-origin isolation.
      // COOP still keeps other sites' windows away from ours, while our checkout popups keep their opener.
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: 'same-origin-allow-popups',
      permissionsPolicy: {
        microphone: ['self'],
        // nuxt-security's default (fullscreen=()) blocked every video's fullscreen control, the landing film's
        // fullscreen-on-play on phones included; same-origin documents only.
        fullscreen: ['self']
      },
      contentSecurityPolicy: {
        'default-src': ["'self'"],
        'connect-src': [...new Set(cspConnectSources)],
        'media-src': ["'self'", ...mobileApiSources, 'blob:', 'data:'],
        'worker-src': ["'self'", 'blob:'],
        'manifest-src': ["'self'"],
        // Hosted checkout/OAuth frames are provider-owned; keep them HTTPS-only.
        'frame-src': ["'self'", 'https:'],
        'base-uri': ["'none'"],
        'font-src': ["'self'", 'https:', 'data:'],
        'form-action': ["'self'", ...razorpayOrigins],
        'frame-ancestors': ["'self'"],
        'img-src': ["'self'", ...mobileApiSources, 'data:', 'blob:', 'https://cdn.razorpay.com'],
        'object-src': ["'none'"],
        'script-src-attr': ["'none'"],
        'style-src': ["'self'", 'https:', "'unsafe-inline'"],
        'script-src': ["'self'", 'https:', "'unsafe-inline'", "'strict-dynamic'", "'nonce-{{nonce}}'", "'wasm-unsafe-eval'"],
        'upgrade-insecure-requests': isProductionApp
      }
    }
  },
  // Canonical identity for the robots and site-config modules: always the production origin (lib/marketing/site.ts).
  site: { url: SITE_ORIGIN, name: SITE_NAME },
  // Production: every crawler, search and AI alike, may read the public site; only the public pages are indexable
  // (routeRules below). AI crawlers are allowed on purpose so AI answers can cite the comparison pages (owner,
  // 2026-11-29): the public site holds only marketing and legal text. Google and Bing may also fetch the app and
  // /u/ capability links, because they keep those out of search only by reading their noindex; every other crawler
  // (many ignore noindex) stays out of them. The API is closed to all, the landing videos excepted. Previews block
  // all crawling.
  robots: {
    credits: false,
    botDetection: false,
    blockNonSeoBots: true,
    disallowNonIndexableRoutes: false,
    sitemap: isProductionApp ? ['/sitemap.xml'] : [],
    groups: isProductionApp
      ? [
          {
            userAgent: ['Googlebot', 'Bingbot'],
            allow: ['/', '/api/landing/'],
            disallow: ['/api/']
          },
          {
            userAgent: ['*'],
            allow: ['/', '/api/landing/'],
            disallow: ['/api/', '/app/', '/u/']
          }
        ]
      : [
          {
            userAgent: ['*'],
            disallow: ['/']
          }
        ]
  },
  routeRules: {
    ...(sourceOfferUrl ? {
      '/api/**': {
        headers: {
          link: sourceArchiveLinkHeader(sourceOfferUrl)
        }
      }
    } : {}),
    // Sign-up lives on the login page's second tab; /signup is the shareable address for it.
    '/signup': { redirect: '/login?tab=signup' },
    // Public account-deletion address (Google Play's deletion URL): the steps live in the Privacy Policy.
    // 302 so it can become its own page later without browsers having cached the hop.
    '/delete-account': { redirect: { to: '/privacy#delete-account', statusCode: 302 } },
    '/sentry-example-page': {
      ssr: false,
      robots: { indexable: false }
    },
    // Nothing is indexable by default; in production the public pages opt in (the sitemap lists the same set,
    // lib/marketing/pages.ts INDEXABLE_PAGES). Sign-in, the app and capability links stay out of search.
    '/**': {
      robots: { indexable: false }
    },
    ...Object.fromEntries(['/', '/pricing', '/privacy', '/terms', '/compare', '/compare/**', '/guides/**']
      .map(path => [path, { robots: { indexable: isProductionApp } }])),
    '/_nuxt/**': {
      robots: true
    },
    '/api/auth/**': {
      security: {
        allowedMethodsRestricter: {
          methods: ['POST'],
          throwError: true
        }
      }
    },
    '/api/media/upload-session/**': {
      security: {
        requestSizeLimiter: {
          maxRequestSizeInBytes: 30_000_000,
          maxUploadFileRequestInBytes: 30_000_000,
          throwError: true
        },
        allowedMethodsRestricter: {
          methods: ['GET', 'POST', 'PUT', 'DELETE'],
          throwError: true
        }
      }
    },
    '/api/story/ingestions/**': {
      robots: { indexable: false },
      security: {
        allowedMethodsRestricter: {
          methods: ['GET', 'POST', 'PATCH', 'DELETE'],
          throwError: true
        }
      }
    },
    '/api/story/ingestions/**/process': {
      security: {
        requestSizeLimiter: {
          maxRequestSizeInBytes: 15 * 1024 * 1024,
          maxUploadFileRequestInBytes: 15 * 1024 * 1024,
          throwError: true
        }
      }
    },
    '/api/media/blob/**': {
      security: {
        requestSizeLimiter: {
          maxRequestSizeInBytes: 30_000_000,
          maxUploadFileRequestInBytes: 30_000_000,
          throwError: true
        },
        allowedMethodsRestricter: {
          methods: ['POST', 'PUT', 'DELETE'],
          throwError: true
        }
      }
    },
    '/api/dev/**': {
      robots: { indexable: false },
      security: {
        allowedMethodsRestricter: {
          methods: ['GET', 'POST', 'PUT'],
          throwError: true
        }
      }
    },
    '/api/bridge/envelope': {
      robots: { indexable: false },
      security: {
        // Sentry envelopes can contain stack/message payload that looks like HTML/XSS to generic body filters.
        // Validate DSN and project inside the tunnel handler instead.
        xssValidator: false,
        allowedMethodsRestricter: {
          methods: ['POST'],
          throwError: true
        }
      }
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
        autoRefreshToken: true,
      },
    },
  },
  experimental: {
    // Off by default (app.viewTransition); the auth pages opt in so the brand stays and the card morphs between them.
    viewTransition: true,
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
    errorHandler: apiErrorHandler,
    handlers: includeGatewayTest ? ['offer', 'start', 'confirm'].map(action => ({
      route: `/api/gateway-test/${action}`,
      method: 'post' as const,
      handler: fileURLToPath(new URL(`./server/gateway-test/${action}.ts`, import.meta.url))
    })) : [],
    // Precompressed copies serve the web; in a native bundle they only add size, and Android's
    // asset merger rejects `x.js.gz` beside `x.js` as a duplicate resource.
    compressPublicAssets: !isCapacitorTarget,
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
      ...(isCapacitorTarget ? { 'hub:blob': capacitorHubBlobStub } : {}),
      'node:path': 'pathe',
      path: 'pathe',
    },
    externals: {
      inline: ['picomatch']
    }
  },
  vite: {
    cacheDir: NUXT_WORKSPACE_DIR ? `${NUXT_WORKSPACE_DIR}/vite` : '.cache/vite',
    resolve: {
      alias: [
        { find: /^vidstack\/player$/, replacement: vidstackProdPlayer },
        { find: /^vidstack\/player\/ui$/, replacement: vidstackProdPlayerUi },
        { find: /^vidstack\/player\/layouts\/plyr$/, replacement: vidstackProdPlyrLayout },
      ],
    },
    server: {
      // The iPhone dev build reaches a slot dev server through `tailscale serve` (`./agent mobile <slot> ios-live`).
      allowedHosts: ['.ts.net'],
      ...(disableHmr ? { hmr: false, ws: false } : {})
    },
    optimizeDeps: {
      include: VITE_OPTIMIZE_DEPS_INCLUDE,
    },
    plugins: [
      {
        name: 'tracker:optimize-client-dependencies',
        configEnvironment: {
          order: 'post',
          handler(name, config) {
            if (name !== 'client') return
            config.optimizeDeps ||= {}
            config.optimizeDeps.include = Array.from(new Set([
              ...(config.optimizeDeps.include ?? []),
              ...VITE_OPTIMIZE_DEPS_INCLUDE,
            ]))
          },
        },
      },
      {
        name: 'fix-cookie-cjs-in-browser',
        enforce: 'pre',
        transform(code, id) {
          const normalizedId = id.replaceAll('\\', '/')
          const baseId = normalizedId.split('?', 1)[0] ?? ''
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
