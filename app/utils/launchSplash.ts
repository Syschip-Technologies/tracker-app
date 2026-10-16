// The apps' static launch splash (app/spa-loading-template.html) stays over the app until the loading state it shows
// has ended; this fades it out over whatever is underneath (AuthSplash or the first app page). Idempotent.
export function releaseLaunchSplash() {
  if (!import.meta.client) return
  const splash = document.getElementById('amd-launch')
  if (!splash || splash.dataset.released) return
  splash.dataset.released = 'true'
  splash.style.pointerEvents = 'none'
  splash.style.transition = 'opacity 220ms ease'
  splash.style.opacity = '0'
  setTimeout(() => {
    splash.remove()
    document.getElementById('amd-launch-style')?.remove()
  }, 260)
}
