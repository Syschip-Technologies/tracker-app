import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'co.allmydays.app',
  appName: 'All My Days',
  webDir: '.output/public',
  bundledWebRuntime: false,
  loggingBehavior: 'none',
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
      launchFadeOutDuration: 220,
      backgroundColor: '#F8FAFC'
    },
    Keyboard: {
      resize: 'body',
      resizeOnFullScreen: true,
      autoBackdropColor: 'dom'
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_notify',
      iconColor: '#5B5BD6',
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
          cleartext: true
        }
      }
    : {})
}

export default config
