/**
 * Link target for a public legal page. Native builds hand the public web URL to
 * Capacitor, which opens hosts outside the app in the system browser (the app's
 * landing layout has no header to navigate back from inside the WebView).
 * `newTab` keeps an in-progress web surface (settings, Life Setup) open.
 */
export function useLegalLink() {
  const origin = String(useRuntimeConfig().public.mobileApiOrigin || '').replace(/\/+$/, '')
  return (path: string, options: { newTab?: boolean } = {}) => {
    if (isCapacitorNativeRuntime() && origin) return { to: `${origin}${path}`, external: true }
    return options.newTab ? { to: path, target: '_blank' } : { to: path }
  }
}
