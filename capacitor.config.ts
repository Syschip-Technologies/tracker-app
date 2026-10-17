import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'co.allmydays.app',
  appName: 'All My Days',
  webDir: '.output/public',
  bundledWebRuntime: false,
  server: {
    appStartPath: '/native-launch'
  },
  experimental: {
    ios: {
      spm: {
        packageOptions: {
          '@capacitor-firebase/messaging': { symlink: true }
        }
      }
    }
  },
  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: 'DEFAULT'
    },
    SystemBars: {
      insetsHandling: 'disable'
    },
    SplashScreen: {
      launchAutoHide: false,
      // No backgroundColor: on iOS it would override the LaunchScreen's SplashBackground colour set.
      launchFadeOutDuration: 220
    },
    Keyboard: {
      resize: 'none',
      resizeOnFullScreen: true,
      autoBackdropColor: 'dom'
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_notify',
      iconColor: '#155DFC',
      presentationOptions: ['banner', 'list']
    },
    FirebaseMessaging: {
      presentationOptions: ['alert', 'badge', 'sound']
    }
  },
  ...(process.env.CAPACITOR_DEV_SERVER_URL
    ? {
        server: {
          appStartPath: '/native-launch',
          url: process.env.CAPACITOR_DEV_SERVER_URL,
          // Only LAN http dev servers need cleartext; the iOS dev build uses tailnet HTTPS.
          ...(process.env.CAPACITOR_DEV_SERVER_URL.startsWith('http:') ? { cleartext: true } : {})
        }
      }
    : {})
}

export default config
