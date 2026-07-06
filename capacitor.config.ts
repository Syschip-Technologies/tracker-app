import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'co.allmydays.app',
  appName: 'All My Days',
  webDir: '.output/public',
  bundledWebRuntime: false,
  ...(process.env.CAPACITOR_DEV_SERVER_URL
    ? {
        server: {
          url: process.env.CAPACITOR_DEV_SERVER_URL,
          cleartext: true
        }
      }
    : {})
}

export default config
