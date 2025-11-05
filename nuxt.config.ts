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
      link: [
        { rel: 'preload', as: 'style', href: '/_nuxt/assets/main.css' }
      ],
      script: [
        {
          key: 'tracker-early-prefs',
          children: `!function(){try{function c(n){var m=document.cookie.split(';');for(var i=0;i<m.length;i++){var p=m[i].trim();if(p.indexOf(n+'=')===0){return decodeURIComponent(p.substring(n.length+1))}}return null}var fm={"ibm-plex-sans":"IBM Plex Sans","outfit":"Outfit","source-sans-3":"Source Sans 3","figtree":"Figtree","inter":"Inter","geist":"Geist"};var neut=c('tracker-neutral');if(neut){document.documentElement.setAttribute('data-neutral',neut)}var b=c('tracker-font-body');var t=c('tracker-font-title');if(b&&fm[b]){document.documentElement.style.setProperty('--font-sans','\''+fm[b]+'\', \'Segoe UI\', \'Helvetica Neue\', Arial, sans-serif')}if(t&&fm[t]){document.documentElement.style.setProperty('--font-display','\''+fm[t]+'\', \'Segoe UI\', \'Helvetica Neue\', Arial, sans-serif')}if(!neut||!b||!t){var raw=localStorage.getItem('tracker.user.preferences.v2');if(raw){try{var parsed=JSON.parse(raw)||{};var prefs=parsed.prefs||{};if(!neut&&prefs.neutralPalette){document.documentElement.setAttribute('data-neutral',prefs.neutralPalette);document.cookie='tracker-neutral='+encodeURIComponent(prefs.neutralPalette)+';path=/;max-age=31536000'}if(!b&&prefs.bodyFont&&fm[prefs.bodyFont]){document.documentElement.style.setProperty('--font-sans','\''+fm[prefs.bodyFont]+'\', \'Segoe UI\', \'Helvetica Neue\', Arial, sans-serif);document.cookie='tracker-font-body='+encodeURIComponent(prefs.bodyFont)+';path=/;max-age=31536000'}if(!t&&prefs.titleFont&&fm[prefs.titleFont]){document.documentElement.style.setProperty('--font-display','\''+fm[prefs.titleFont]+'\', \'Segoe UI\', \'Helvetica Neue\', Arial, sans-serif);document.cookie='tracker-font-title='+encodeURIComponent(prefs.titleFont)+';path=/;max-age=31536000'}}catch(e){}}}}catch(e){}}();`
        }
      ]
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
  // In local development, target the Preview environment DB by default
  $development: {
    hub: {
      remote: 'true'
    }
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
    alias: {
      'node:path': 'pathe',
      path: 'pathe'
    },
    externals: {
      inline: ['picomatch']
    }
  },
  vite: {
    ssr: {
      noExternal: ['picomatch'],
    },
  },
  // Development
  devtools: false,
})
