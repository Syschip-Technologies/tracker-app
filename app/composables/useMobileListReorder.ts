type MobileListReorderOptions<T> = {
  items: () => readonly T[]
  setItems: (items: T[]) => void
  itemKey: (item: T) => string
  listElement: Ref<HTMLElement | null>
  disabled?: () => boolean
  onCommit?: (items: T[], previousItems: T[]) => void | Promise<void>
  onCommitError?: (error: unknown) => void
}

type ActivePointer = {
  id: number
  itemId: string
  startX: number
  startY: number
}

const ACTIVATION_DELAY_MS = 220
const ACTIVATION_MOVE_LIMIT_PX = 10

export function useMobileListReorder<T>(options: MobileListReorderOptions<T>) {
  const haptics = useNativeHaptics()
  const activeId = ref<string | null>(null)
  const dragging = computed(() => activeId.value !== null)
  const committing = ref(false)

  let pointer: ActivePointer | null = null
  let initialItems: T[] | null = null
  let activationTimer: ReturnType<typeof setTimeout> | null = null
  let pointerY: number | null = null
  let autoScrollFrame: number | null = null

  const keysMatch = (left: readonly T[], right: readonly T[]) => (
    left.length === right.length
    && left.every((item, index) => options.itemKey(item) === options.itemKey(right[index] as T))
  )

  const clearActivationTimer = () => {
    if (activationTimer) clearTimeout(activationTimer)
    activationTimer = null
  }

  const removePointerListeners = () => {
    if (!import.meta.client) return
    window.removeEventListener('pointermove', handlePointerMove)
    window.removeEventListener('pointerup', handlePointerUp)
    window.removeEventListener('pointercancel', cancel)
    window.removeEventListener('blur', cancel)
  }

  const reset = () => {
    clearActivationTimer()
    removePointerListeners()
    if (autoScrollFrame !== null) cancelAnimationFrame(autoScrollFrame)
    autoScrollFrame = null
    pointerY = null
    pointer = null
    initialItems = null
    activeId.value = null
  }

  function cancel(event?: Event) {
    if (typeof PointerEvent !== 'undefined' && event instanceof PointerEvent && pointer && event.pointerId !== pointer.id) return
    const previousItems = initialItems
    reset()
    if (previousItems) options.setItems(previousItems)
  }

  const reorderAt = (clientY: number) => {
    const itemId = activeId.value
    const list = options.listElement.value
    if (!itemId || !list) return

    const current = [...options.items()]
    const moved = current.find(item => options.itemKey(item) === itemId)
    if (!moved) return

    const rows = Array.from(list.querySelectorAll<HTMLElement>('[data-mobile-reorder-id]'))
      .filter(row => row.dataset.mobileReorderId !== itemId)
    const insertionIndex = rows.findIndex((row) => {
      const bounds = row.getBoundingClientRect()
      return clientY < bounds.top + (bounds.height / 2)
    })
    const next = current.filter(item => options.itemKey(item) !== itemId)
    next.splice(insertionIndex < 0 ? next.length : insertionIndex, 0, moved)
    if (keysMatch(next, current)) return
    options.setItems(next)
    void haptics.selection()
  }

  const scrollOwner = () => {
    if (!import.meta.client) return null
    let candidate = options.listElement.value?.parentElement ?? null
    while (candidate && candidate !== document.body) {
      const overflowY = getComputedStyle(candidate).overflowY
      if (/(auto|scroll)/.test(overflowY) && candidate.scrollHeight > candidate.clientHeight + 1) return candidate
      candidate = candidate.parentElement
    }
    return null
  }

  const runAutoScroll = () => {
    autoScrollFrame = null
    if (!dragging.value || pointerY === null) return
    const owner = scrollOwner()
    if (!owner) return

    const bounds = owner.getBoundingClientRect()
    const edgeSize = Math.min(56, bounds.height * 0.18)
    const topPressure = Math.max(0, bounds.top + edgeSize - pointerY)
    const bottomPressure = Math.max(0, pointerY - (bounds.bottom - edgeSize))
    const direction = bottomPressure > 0 ? 1 : topPressure > 0 ? -1 : 0
    if (!direction) return

    const pressure = Math.max(topPressure, bottomPressure) / edgeSize
    const previousScrollTop = owner.scrollTop
    owner.scrollTop += direction * Math.max(2, pressure * 10)
    if (owner.scrollTop === previousScrollTop) return
    reorderAt(pointerY)
    autoScrollFrame = requestAnimationFrame(runAutoScroll)
  }

  const scheduleAutoScroll = () => {
    if (autoScrollFrame === null) autoScrollFrame = requestAnimationFrame(runAutoScroll)
  }

  function handlePointerMove(event: PointerEvent) {
    if (!pointer || event.pointerId !== pointer.id) return
    if (!dragging.value) {
      if (Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) > ACTIVATION_MOVE_LIMIT_PX) reset()
      return
    }
    if (event.cancelable) event.preventDefault()
    pointerY = event.clientY
    reorderAt(event.clientY)
    scheduleAutoScroll()
  }

  const commit = async (next: T[], previous: T[]) => {
    if (!options.onCommit || keysMatch(next, previous)) return
    committing.value = true
    try {
      await options.onCommit(next, previous)
    } catch (error) {
      options.setItems(previous)
      options.onCommitError?.(error)
    } finally {
      committing.value = false
    }
  }

  function handlePointerUp(event: PointerEvent) {
    if (!pointer || event.pointerId !== pointer.id) return
    const shouldCommit = dragging.value
    const previous = initialItems ? [...initialItems] : []
    const next = [...options.items()]
    reset()
    if (shouldCommit) void commit(next, previous)
  }

  const start = (event: PointerEvent, itemId: string) => {
    if (!import.meta.client || options.disabled?.() || committing.value || !event.isPrimary) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    cancel()
    pointer = { id: event.pointerId, itemId, startX: event.clientX, startY: event.clientY }
    initialItems = [...options.items()]
    window.addEventListener('pointermove', handlePointerMove, { passive: false })
    window.addEventListener('pointerup', handlePointerUp)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('blur', cancel)
    activationTimer = setTimeout(() => {
      if (!pointer || pointer.id !== event.pointerId) return
      activeId.value = itemId
      void haptics.impact('light')
    }, ACTIVATION_DELAY_MS)
  }

  const move = (itemId: string, direction: -1 | 1) => {
    if (options.disabled?.() || dragging.value || committing.value) return
    const previous = [...options.items()]
    const from = previous.findIndex(item => options.itemKey(item) === itemId)
    const to = from + direction
    if (from < 0 || to < 0 || to >= previous.length) return
    const next = [...previous]
    const [moved] = next.splice(from, 1)
    if (!moved) return
    next.splice(to, 0, moved)
    options.setItems(next)
    void haptics.selection()
    void commit(next, previous)
  }

  onBeforeUnmount(cancel)

  return {
    activeId: readonly(activeId),
    dragging,
    committing: readonly(committing),
    start,
    move,
    cancel
  }
}
