import { Capacitor } from '@capacitor/core'

export function isCapacitorNativeRuntime() {
  return import.meta.client && Capacitor.isNativePlatform()
}
