const SCROLLBAR_HIDE_DELAY_MS = 650

export default defineNuxtPlugin((nuxtApp) => {
  const hideTimers = new Map<HTMLElement, ReturnType<typeof setTimeout>>()

  const markScrolling = (event: Event) => {
    const target = event.target === document
      ? document.documentElement
      : event.target
    if (!(target instanceof HTMLElement)) return

    // Mobile owns a single fixed overlay indicator, including for teleported
    // sheets and modals that sit outside the shell element in the DOM.
    if (document.querySelector('.mobile-app-frame')) return

    const overflowTolerance = 1
    const hasVerticalOverflow = target.scrollHeight > target.clientHeight + overflowTolerance
    const hasHorizontalOverflow = target.scrollWidth > target.clientWidth + overflowTolerance
    if (!hasVerticalOverflow && !hasHorizontalOverflow) return

    target.dataset.appScrolling = 'true'
    const previousTimer = hideTimers.get(target)
    if (previousTimer) clearTimeout(previousTimer)
    hideTimers.set(target, setTimeout(() => {
      delete target.dataset.appScrolling
      hideTimers.delete(target)
    }, SCROLLBAR_HIDE_DELAY_MS))
  }

  document.addEventListener('scroll', markScrolling, true)

  nuxtApp.hook('app:beforeUnmount', () => {
    document.removeEventListener('scroll', markScrolling, true)
    for (const [element, timer] of hideTimers) {
      clearTimeout(timer)
      delete element.dataset.appScrolling
    }
    hideTimers.clear()
  })
})
