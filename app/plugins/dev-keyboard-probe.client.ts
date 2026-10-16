// Temporary iOS keyboard diagnosis (dev builds on a phone only): traces taps, focus changes, programmatic
// focus()/blur() callers, keyboard events and viewport resizes, and posts them to server/api/dev/keyboard-probe.
// Never records typed values. Remove with that route once the keyboard cause is fixed.
export default defineNuxtPlugin(() => {
  if (!import.meta.dev || !isCapacitorNativeRuntime()) return

  const started = performance.now()
  const queue: string[] = []
  const describe = (value: unknown) => {
    if (!(value instanceof Element)) return String(value ?? '-')
    const classes = [...value.classList].slice(0, 3).join('.')
    const type = value instanceof HTMLInputElement ? `[${value.type}]` : ''
    return `${value.tagName.toLowerCase()}${type}${value.id ? `#${value.id}` : ''}${classes ? `.${classes}` : ''}`
  }
  const caller = () => (new Error().stack ?? '').split('\n').slice(2, 6).map(line => line.trim().replace(/https?:\/\/[^/]+/, '')).join(' < ')
  const log = (name: string, detail: Record<string, unknown> = {}) => {
    const fields = Object.entries(detail).map(([key, value]) => `${key}=${typeof value === 'string' ? value : JSON.stringify(value)}`)
    queue.push(`${(performance.now() - started).toFixed(0).padStart(7)}ms ${name} ${fields.join(' ')}`)
  }
  const flush = () => {
    if (!queue.length) return
    const lines = queue.splice(0, queue.length)
    void fetch(`${window.location.origin}/api/dev/keyboard-probe`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lines }),
      keepalive: true
    }).catch(() => undefined)
  }
  setInterval(flush, 400)

  const isField = (value: unknown) => value instanceof HTMLInputElement || value instanceof HTMLTextAreaElement
    || (value instanceof HTMLElement && value.isContentEditable)
  for (const name of ['pointerdown', 'touchstart', 'click']) {
    document.addEventListener(name, (event) => {
      setTimeout(() => log(name, { target: describe(event.target), prevented: event.defaultPrevented, active: describe(document.activeElement) }), 0)
    }, { capture: true, passive: true })
  }
  for (const name of ['focusin', 'focusout']) {
    document.addEventListener(name, (event) => {
      const target = event.target
      setTimeout(() => log(name, {
        target: describe(target),
        related: describe((event as FocusEvent).relatedTarget),
        connected: target instanceof Node ? target.isConnected : '-',
        active: describe(document.activeElement)
      }), 0)
    }, { capture: true })
  }

  // Who moves focus in code while a text field is focused (or blurs one): the stack names the component.
  const nativeFocus = HTMLElement.prototype.focus
  const nativeBlur = HTMLElement.prototype.blur
  HTMLElement.prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
    if (isField(document.activeElement) && this !== document.activeElement) log('focus()', { target: describe(this), from: describe(document.activeElement), by: caller() })
    return nativeFocus.call(this, options)
  }
  HTMLElement.prototype.blur = function (this: HTMLElement) {
    if (isField(this)) log('blur()', { target: describe(this), by: caller() })
    return nativeBlur.call(this)
  }

  for (const name of ['keyboardWillShow', 'keyboardDidShow', 'keyboardWillHide', 'keyboardDidHide']) {
    window.addEventListener(name, (event) => {
      log(name, { height: (event as Event & { keyboardHeight?: number }).keyboardHeight ?? '-', active: describe(document.activeElement) })
    })
  }
  const viewport = () => ({ inner: window.innerHeight, visual: Math.round(window.visualViewport?.height ?? 0), active: describe(document.activeElement) })
  window.addEventListener('resize', () => log('window.resize', viewport()))
  window.visualViewport?.addEventListener('resize', () => log('visualViewport.resize', viewport()))
  document.addEventListener('visibilitychange', () => log('visibility', { state: document.visibilityState }))

  log('probe.start', { href: window.location.pathname, ...viewport() })
  void import('@capacitor/keyboard')
    .then(({ Keyboard }) => Keyboard.getResizeMode())
    .then(result => log('resizeMode', { mode: result.mode }))
    .catch(error => log('resizeMode', { error: String(error) }))
})
