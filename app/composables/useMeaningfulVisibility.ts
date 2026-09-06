import type { Ref } from 'vue'

type MeaningfulVisibilityOptions = {
  dwellMs?: number
  visibleRatio?: number
}

const INTERSECTION_THRESHOLDS = Array.from({ length: 21 }, (_, index) => index / 20)

/**
 * Treats an element as seen only after it occupies a meaningful share of the
 * viewport for a continuous dwell while the document is active.
 */
export function useMeaningfulVisibility(
  target: Ref<HTMLElement | null>,
  key: () => string | null,
  onSeen: () => void,
  options: MeaningfulVisibilityOptions = {}
) {
  const dwellMs = options.dwellMs ?? 1000
  const visibleRatio = options.visibleRatio ?? 0.5
  let observer: IntersectionObserver | null = null
  let dwellTimer: ReturnType<typeof setTimeout> | null = null
  let qualifying = false
  let acknowledgedKey: string | null = null

  const clearDwell = () => {
    if (dwellTimer) clearTimeout(dwellTimer)
    dwellTimer = null
  }

  const markSeen = () => {
    const activeKey = key()
    if (!activeKey || acknowledgedKey === activeKey) return
    acknowledgedKey = activeKey
    qualifying = false
    clearDwell()
    onSeen()
  }

  const scheduleDwell = () => {
    if (!qualifying || document.visibilityState !== 'visible' || dwellTimer || acknowledgedKey === key()) return
    dwellTimer = setTimeout(() => {
      dwellTimer = null
      if (qualifying && document.visibilityState === 'visible') markSeen()
    }, dwellMs)
  }

  const hasMeaningfulCoverage = (entry: IntersectionObserverEntry) => {
    if (!entry.isIntersecting) return false
    const rootWidth = entry.rootBounds?.width ?? window.innerWidth
    const rootHeight = entry.rootBounds?.height ?? window.innerHeight
    const availableArea = Math.min(entry.boundingClientRect.width, rootWidth)
      * Math.min(entry.boundingClientRect.height, rootHeight)
    const visibleArea = entry.intersectionRect.width * entry.intersectionRect.height
    return availableArea > 0 && visibleArea >= availableArea * visibleRatio
  }

  const observe = () => {
    observer?.disconnect()
    observer = null
    qualifying = false
    clearDwell()

    const element = target.value
    const activeKey = key()
    if (!element || !activeKey || acknowledgedKey === activeKey) return

    if (typeof IntersectionObserver === 'undefined') {
      qualifying = true
      scheduleDwell()
      return
    }

    observer = new IntersectionObserver((entries) => {
      const entry = entries[0]
      qualifying = Boolean(entry && hasMeaningfulCoverage(entry))
      if (qualifying) scheduleDwell()
      else clearDwell()
    }, { threshold: INTERSECTION_THRESHOLDS })
    observer.observe(element)
  }

  const handleDocumentVisibility = () => {
    if (document.visibilityState === 'visible') scheduleDwell()
    else clearDwell()
  }

  watch(
    [target, key],
    ([, activeKey], [, previousKey]) => {
      if (activeKey !== previousKey) acknowledgedKey = null
      nextTick(observe)
    },
    { flush: 'post' }
  )

  onMounted(() => {
    document.addEventListener('visibilitychange', handleDocumentVisibility)
    observe()
  })

  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', handleDocumentVisibility)
    observer?.disconnect()
    clearDwell()
  })

  return { markSeen }
}
