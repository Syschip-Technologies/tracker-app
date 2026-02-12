export default defineNuxtPlugin(() => {
  if (!import.meta.dev) return
  if (typeof window === 'undefined') return

  const enabled = (() => {
    try {
      return window.localStorage.getItem('debug:reload-trace') === '1'
    } catch {
      return false
    }
  })()

  if (!enabled) return

  const log = (...args: any[]) => {
    // eslint-disable-next-line no-console
    console.info('[debug:reload-trace]', ...args)
  }

  try {
    const navEntry = performance.getEntriesByType?.('navigation')?.[0] as any
    log('boot', {
      href: window.location.href,
      navType: navEntry?.type,
      visibility: document.visibilityState,
      time: new Date().toISOString(),
    })
  } catch {
    log('boot', { href: window.location.href, time: new Date().toISOString() })
  }

  const wrapMethod = (target: any, method: string) => {
    try {
      const original = target?.[method]
      if (typeof original !== 'function') return
      if ((original as any).__debugWrapped) return

      const wrapped = function (this: any, ...args: any[]) {
        // eslint-disable-next-line no-console
        console.groupCollapsed(`[debug:reload-trace] ${method}(${args.map((a) => JSON.stringify(a)).join(', ')})`)
        // eslint-disable-next-line no-console
        console.trace()
        // eslint-disable-next-line no-console
        console.groupEnd()
        return original.apply(this, args)
      }
      ;(wrapped as any).__debugWrapped = true

      try {
        target[method] = wrapped
      } catch {
        // Some built-ins are non-writable; ignore.
      }
    } catch {
      // Ignore wrapping errors (keeps dev stable).
    }
  }

  // If the reload is triggered from JS (e.g. Vite dev client), this should capture it.
  wrapMethod(Location.prototype, 'reload')
  wrapMethod(Location.prototype, 'assign')
  wrapMethod(Location.prototype, 'replace')

  // History-based navigations can look like reloads too (rare).
  wrapMethod(History.prototype, 'pushState')
  wrapMethod(History.prototype, 'replaceState')

  window.addEventListener(
    'visibilitychange',
    () => {
      log('visibilitychange', { visibility: document.visibilityState, time: new Date().toISOString() })
    },
    { passive: true }
  )

  window.addEventListener(
    'pagehide',
    (event) => {
      log('pagehide', { persisted: (event as PageTransitionEvent).persisted, time: new Date().toISOString() })
    },
    { passive: true }
  )

  window.addEventListener(
    'beforeunload',
    () => {
      // eslint-disable-next-line no-console
      console.groupCollapsed('[debug:reload-trace] beforeunload')
      // eslint-disable-next-line no-console
      console.trace()
      // eslint-disable-next-line no-console
      console.groupEnd()
    },
    { capture: true }
  )
})

