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

// Packaged apps run at these origins and call the configured API origin. A live dev build is served by the dev
// server itself (iOS over Tailscale, Android through adb reverse), so its API is its own origin: one dev server then
// serves every phone, however each one reaches it.
const PACKAGED_APP_ORIGINS = new Set(['capacitor://localhost', 'https://localhost'])

export function nativeApiOrigin(configured: unknown) {
  if (isCapacitorNativeRuntime() && !PACKAGED_APP_ORIGINS.has(window.location.origin)) return window.location.origin
  return String(configured || '').replace(/\/+$/, '')
}
