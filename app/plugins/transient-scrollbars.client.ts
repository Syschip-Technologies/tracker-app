const SCROLLBAR_HIDE_DELAY_MS = 650

export default defineNuxtPlugin(() => {
  const hideTimers = new Map<HTMLElement, ReturnType<typeof setTimeout>>()
  let activeMobileTarget: HTMLElement | null = null

  const clearScrolling = (target: HTMLElement) => {
    const timer = hideTimers.get(target)
    if (timer) clearTimeout(timer)
    hideTimers.delete(target)
    delete target.dataset.appScrolling
  }

  const markScrolling = (event: Event) => {
    const target = event.target === document
      ? document.documentElement
      : event.target
    if (!(target instanceof HTMLElement)) return

    // My Story's timeline supplies its own scroll-position control. Match the
    // actual scroller, including layout ancestors, without affecting its portals.
    if (
      target.matches('.mobile-story-page')
      || target.closest('.mobile-story-page')
      || target.querySelector('.mobile-story-page')
    ) {
      clearScrolling(target)
      if (activeMobileTarget === target) activeMobileTarget = null
      return
    }

    const overflowTolerance = 1
    const hasVerticalOverflow = target.scrollHeight > target.clientHeight + overflowTolerance
    const hasHorizontalOverflow = target.scrollWidth > target.clientWidth + overflowTolerance
    if (!hasVerticalOverflow && !hasHorizontalOverflow) return

    const mobileShellActive = Boolean(document.querySelector('.mobile-app-frame'))
    // Scroll chaining can move from a nested sheet to its page in one gesture.
    // Keep only the current mobile scroller marked so two thumbs cannot linger.
    if (mobileShellActive && activeMobileTarget && activeMobileTarget !== target) {
      clearScrolling(activeMobileTarget)
    }
    if (mobileShellActive) activeMobileTarget = target

    target.dataset.appScrolling = 'true'
    const previousTimer = hideTimers.get(target)
    if (previousTimer) clearTimeout(previousTimer)
    hideTimers.set(target, setTimeout(() => {
      delete target.dataset.appScrolling
      hideTimers.delete(target)
      if (activeMobileTarget === target) activeMobileTarget = null
    }, SCROLLBAR_HIDE_DELAY_MS))
  }

  document.addEventListener('scroll', markScrolling, true)

  const cleanup = () => {
    document.removeEventListener('scroll', markScrolling, true)
    for (const [element, timer] of hideTimers) {
      clearTimeout(timer)
      delete element.dataset.appScrolling
    }
    hideTimers.clear()
    activeMobileTarget = null
  }

  import.meta.hot?.dispose(cleanup)
})
