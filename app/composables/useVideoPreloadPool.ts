type NetworkInformationLike = {
  saveData?: boolean
  effectiveType?: string
}

type NavigatorWithConnection = Navigator & {
  connection?: NetworkInformationLike
}

type WindowWithIdleCallback = Window & {
  requestIdleCallback?: (callback: IdleRequestCallback, options?: IdleRequestOptions) => number
  cancelIdleCallback?: (handle: number) => void
}

const CONSTRAINED_CONNECTIONS = new Set(['slow-2g', '2g'])

export function useVideoPreloadPool(maxEntries = 4) {
  const videos = new Map<string, HTMLVideoElement>()
  let idleHandle: number | null = null
  let idleHandleKind: 'idle' | 'timeout' | null = null

  const canPreload = () => {
    if (!import.meta.client || !navigator.onLine) return false
    const connection = (navigator as NavigatorWithConnection).connection
    return !connection?.saveData && !CONSTRAINED_CONNECTIONS.has(connection?.effectiveType ?? '')
  }

  const disposeVideo = (video: HTMLVideoElement) => {
    video.pause()
    video.removeAttribute('src')
    video.load()
  }

  const removeOldest = () => {
    const oldestUrl = videos.keys().next().value
    if (!oldestUrl) return
    const oldestVideo = videos.get(oldestUrl)
    if (oldestVideo) disposeVideo(oldestVideo)
    videos.delete(oldestUrl)
  }

  const remember = (url: string, video: HTMLVideoElement) => {
    while (videos.size >= Math.max(1, maxEntries)) removeOldest()
    videos.set(url, video)
  }

  const preloadMetadata = (url: string) => {
    if (!url || !canPreload() || videos.has(url)) return
    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.preload = 'metadata'
    video.src = url
    video.load()
    remember(url, video)
  }

  const preloadAuto = (url: string) => {
    if (!url || !canPreload()) return
    const existing = videos.get(url)
    if (existing) {
      videos.delete(url)
      videos.set(url, existing)
      if (existing.preload !== 'auto') {
        existing.preload = 'auto'
        existing.load()
      }
      return
    }

    const video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.src = url
    video.load()
    remember(url, video)
  }

  const cancelScheduled = () => {
    if (idleHandle === null || !import.meta.client) return
    const idleWindow = window as WindowWithIdleCallback
    if (idleHandleKind === 'idle') idleWindow.cancelIdleCallback?.(idleHandle)
    else window.clearTimeout(idleHandle)
    idleHandle = null
    idleHandleKind = null
  }

  const schedule = (urls: string[], preferredUrl?: string | null) => {
    cancelScheduled()
    if (!canPreload()) return

    const uniqueUrls = [...new Set(urls.filter(Boolean))].slice(0, Math.max(1, maxEntries))
    if (!uniqueUrls.length) return

    const warm = () => {
      idleHandle = null
      idleHandleKind = null
      if (!canPreload()) return
      for (const url of uniqueUrls) preloadMetadata(url)
      if (preferredUrl && uniqueUrls.includes(preferredUrl)) preloadAuto(preferredUrl)
    }

    const idleWindow = window as WindowWithIdleCallback
    if (idleWindow.requestIdleCallback) {
      idleHandleKind = 'idle'
      idleHandle = idleWindow.requestIdleCallback(warm, { timeout: 1200 })
    } else {
      idleHandleKind = 'timeout'
      idleHandle = window.setTimeout(warm, 500)
    }
  }

  const dispose = () => {
    cancelScheduled()
    for (const video of videos.values()) disposeVideo(video)
    videos.clear()
  }

  onScopeDispose(dispose)

  return {
    schedule,
    preloadAuto,
    dispose
  }
}
