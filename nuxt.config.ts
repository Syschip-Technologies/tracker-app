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
      link: [],
      script: [
        {
          key: 'prepaint-preferences',
          tagPriority: 'critical',
          children: `(function(){try{var doc=document.documentElement;if(!doc) return;function current(name){return doc.style.getPropertyValue(name);}function readCookie(name){var parts=('; '+document.cookie).split('; '+name+'=');if(parts.length===2){var value=parts.pop().split(';').shift();try{return decodeURIComponent(value);}catch(e){return value;}}return null;}var fontMap={"ibm-plex-sans":"IBM Plex Sans","outfit":"Outfit","source-sans-3":"Source Sans 3","figtree":"Figtree","inter":"Inter","geist":"Geist"};var neutral=readCookie('tracker-neutral');var bodyKey=readCookie('tracker-font-body');var titleKey=readCookie('tracker-font-title');var radius=readCookie('tracker-ui-radius');var mode=readCookie('nuxt-color-mode');if(!neutral||!bodyKey||!titleKey){try{var raw=localStorage.getItem('tracker.user.preferences.v2');if(raw){var parsed=JSON.parse(raw)||{};var prefs=parsed.prefs||{};if(!neutral&&typeof prefs.neutralPalette==='string'){neutral=prefs.neutralPalette;}if(!bodyKey&&typeof prefs.bodyFont==='string'){bodyKey=prefs.bodyFont;}if(!titleKey&&typeof prefs.titleFont==='string'){titleKey=prefs.titleFont;}}}catch(e){}}if(neutral&&!doc.getAttribute('data-neutral')){doc.setAttribute('data-neutral',neutral);}if(mode==='dark'&&!doc.classList.contains('dark')){doc.classList.add('dark');}else if(mode==='light'&&doc.classList.contains('dark')){doc.classList.remove('dark');}if(bodyKey&&fontMap[bodyKey]&&!current('--font-sans')){doc.style.setProperty('--font-sans',"'"+fontMap[bodyKey]+"', 'Segoe UI','Helvetica Neue',Arial,sans-serif");}if(titleKey&&fontMap[titleKey]&&!current('--font-display')){var titleFamily="'"+fontMap[titleKey]+"','Segoe UI','Helvetica Neue',Arial,sans-serif";doc.style.setProperty('--font-display',titleFamily);doc.style.setProperty('--font-title',titleFamily);}if(!current('--ui-radius')){doc.style.setProperty('--ui-radius',radius||'0.5rem');}}catch(e){}})();`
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
    ssr: {
      noExternal: ['picomatch'],
    },
  },
  // Development
  devtools: false,
})
