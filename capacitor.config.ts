import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'co.allmydays.app',
  appName: 'All My Days',
  webDir: '.output/public',
  bundledWebRuntime: false,
  server: {
    appStartPath: '/native-launch'
  },
  ...(process.env.CAPACITOR_DEV_SERVER_URL
    ? {
        server: {
          appStartPath: '/native-launch',
          url: process.env.CAPACITOR_DEV_SERVER_URL,
          cleartext: true
        }
      }
    : {})
}

export default config
