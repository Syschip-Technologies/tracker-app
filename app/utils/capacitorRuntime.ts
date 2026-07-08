import { Capacitor } from '@capacitor/core'

export function isCapacitorNativeRuntime() {
  return import.meta.client && Capacitor.isNativePlatform()
}

export type CapacitorNativePlatform = 'ios' | 'android' | 'unknown'

export function getCapacitorNativePlatform(): CapacitorNativePlatform {
  if (!isCapacitorNativeRuntime()) {
    return 'unknown'
  }

  const platform = Capacitor.getPlatform()
  return platform === 'ios' || platform === 'android' ? platform : 'unknown'
}
