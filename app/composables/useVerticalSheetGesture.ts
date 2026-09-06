import type { MaybeRefOrGetter, Ref } from 'vue'

export type VerticalSheetGestureDirection = 'up' | 'down'

type VerticalSheetGestureOptions = {
  surface: Ref<HTMLElement | null>
  enabled: MaybeRefOrGetter<boolean>
  allowedDirections: MaybeRefOrGetter<VerticalSheetGestureDirection[]>
  onCommit: (direction: VerticalSheetGestureDirection) => void
  exclude?: string
  stationary?: string
  threshold?: number
}

type GestureStart = {
  identifier: number
  x: number
  y: number
  scrollContainer: HTMLElement | null
  previewMovement: boolean
}

export function useVerticalSheetGesture(options: VerticalSheetGestureOptions) {
  const direction = ref<VerticalSheetGestureDirection | null>(null)
  const offset = ref(0)
  let start: GestureStart | null = null
  let locked = false
  let suppressClickUntil = 0

  const reset = () => {
    start = null
    locked = false
    direction.value = null
    offset.value = 0
  }

  const findScrollContainer = (target: EventTarget | null) => {
    const boundary = options.surface.value
    let element = target instanceof HTMLElement ? target : null
    while (element && element !== boundary) {
      const overflowY = window.getComputedStyle(element).overflowY
      if ((overflowY === 'auto' || overflowY === 'scroll') && element.scrollHeight > element.clientHeight + 1) return element
      element = element.parentElement
    }
    return null
  }

  const scrollCanConsume = (gestureDirection: VerticalSheetGestureDirection, container: HTMLElement | null) => Boolean(
    container && (gestureDirection === 'down'
      ? container.scrollTop > 1
      : container.scrollTop + container.clientHeight < container.scrollHeight - 1)
  )

  const touchFor = (event: TouchEvent, identifier: number) => (
    Array.from(event.changedTouches).find(touch => touch.identifier === identifier)
    ?? Array.from(event.touches).find(touch => touch.identifier === identifier)
  )

  const onTouchStart = (event: TouchEvent) => {
    if (!toValue(options.enabled) || event.touches.length !== 1) return
    if (options.exclude && event.target instanceof Element && event.target.closest(options.exclude)) return
    const touch = event.touches[0]
    if (!touch) return
    start = {
      identifier: touch.identifier,
      x: touch.clientX,
      y: touch.clientY,
      scrollContainer: findScrollContainer(event.target),
      previewMovement: !(options.stationary && event.target instanceof Element && event.target.closest(options.stationary))
    }
  }

  const onTouchMove = (event: TouchEvent) => {
    const activeStart = start
    if (!activeStart || !toValue(options.enabled)) {
      reset()
      return
    }
    const touch = touchFor(event, activeStart.identifier)
    if (!touch) return
    const x = touch.clientX - activeStart.x
    const y = touch.clientY - activeStart.y
    if (!activeStart.previewMovement && Math.abs(y) > 1 && Math.abs(y) > Math.abs(x)) {
      event.preventDefault()
    }
    if (!locked) {
      if (Math.hypot(x, y) < 10) return
      if (Math.abs(y) <= Math.abs(x) * 1.25) {
        reset()
        return
      }
      const nextDirection: VerticalSheetGestureDirection = y < 0 ? 'up' : 'down'
      if (!toValue(options.allowedDirections).includes(nextDirection) || scrollCanConsume(nextDirection, activeStart.scrollContainer)) {
        reset()
        return
      }
      locked = true
      direction.value = nextDirection
    }
    if ((direction.value === 'up' && y >= 0) || (direction.value === 'down' && y <= 0)) {
      reset()
      return
    }
    event.preventDefault()
    offset.value = !activeStart.previewMovement || window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? 0
      : Math.max(-24, Math.min(24, y * 0.24))
  }

  const finish = (event: TouchEvent) => {
    const activeStart = start
    if (!activeStart) return
    const touch = touchFor(event, activeStart.identifier)
    const committedDirection = direction.value
    const distance = touch ? touch.clientY - activeStart.y : 0
    const shouldCommit = locked && committedDirection && Math.abs(distance) >= (options.threshold ?? 48)
    if (locked) suppressClickUntil = Date.now() + 350
    reset()
    if (shouldCommit) options.onCommit(committedDirection)
  }

  const onClick = (event: MouseEvent) => {
    if (Date.now() >= suppressClickUntil) return
    event.preventDefault()
    event.stopImmediatePropagation()
  }

  const attach = (element: HTMLElement | null) => {
    if (!element) return
    element.addEventListener('touchstart', onTouchStart, { capture: true, passive: true })
    element.addEventListener('touchmove', onTouchMove, { capture: true, passive: false })
    element.addEventListener('touchend', finish, true)
    element.addEventListener('touchcancel', reset, true)
    element.addEventListener('click', onClick, true)
  }

  const detach = (element: HTMLElement | null) => {
    if (!element) return
    element.removeEventListener('touchstart', onTouchStart, true)
    element.removeEventListener('touchmove', onTouchMove, true)
    element.removeEventListener('touchend', finish, true)
    element.removeEventListener('touchcancel', reset, true)
    element.removeEventListener('click', onClick, true)
  }

  watch(options.surface, (element, previous) => {
    detach(previous)
    attach(element)
  }, { flush: 'post' })
  onBeforeUnmount(() => detach(options.surface.value))

  return {
    direction: readonly(direction),
    offset: readonly(offset),
    reset
  }
}
