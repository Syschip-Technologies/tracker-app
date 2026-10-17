// The apps' static launch splash (app/spa-loading-template.html) stays over the app until the loading state it shows
// has ended. Each loading AuthSplash holds it (useLaunchSplashHolds); it fades only after a finished page has painted
// with no hold left, or when an AuthSplash stops loading, so nothing underneath is ever revealed half-drawn.
export function useLaunchSplashHolds() {
  return useState<number>('native.launch-splash-holds', () => 0)
}

/** Fades the static splash out after the next two frames (the page under it has painted), unless `when` says no. */
export function releaseLaunchSplash(when: () => boolean = () => true) {
  if (!import.meta.client || !document.getElementById('amd-launch')) return
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const splash = document.getElementById('amd-launch')
    if (!splash || splash.dataset.released || !when()) return
    splash.dataset.released = 'true'
    splash.style.pointerEvents = 'none'
    splash.style.transition = 'opacity 220ms ease'
    splash.style.opacity = '0'
    setTimeout(() => {
      splash.remove()
      document.getElementById('amd-launch-style')?.remove()
    }, 260)
  }))
}
