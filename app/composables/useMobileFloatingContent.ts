/**
 * Invariants:
 * Supplies collision padding from the --native-safe-area-* variables (read via a probe element, not env()), re-measured on window and visualViewport resize (keyboard). The mobile flag is read at mount.
 * It does not disable collision flipping: consumers keep stable geometry (e.g. DateCalendarPanel) so an open overlay never flips side.
 */
type FloatingSide = 'top' | 'right' | 'bottom' | 'left'
type FloatingAlign = 'start' | 'center' | 'end'

type FloatingContentOptions = {
  side?: FloatingSide
  align?: FloatingAlign
  sideOffset?: number
  collisionPadding?: number
  mobile?: boolean | Readonly<Ref<boolean>>
}

type NativeInsets = { top: number; right: number; bottom: number; left: number }

const EMPTY_INSETS: NativeInsets = { top: 0, right: 0, bottom: 0, left: 0 }

export function useMobileFloatingContent(options: FloatingContentOptions = {}) {
  const mobile = computed(() => typeof options.mobile === 'boolean'
    ? options.mobile
    : options.mobile?.value ?? false)
  const nativeInsets = ref<NativeInsets>(EMPTY_INSETS)

  const measureInsets = () => {
    if (!import.meta.client || !mobile.value) return
    const probe = document.createElement('div')
    probe.style.cssText = [
      'position:fixed',
      'visibility:hidden',
      'pointer-events:none',
      'padding-top:var(--native-safe-area-top)',
      'padding-right:var(--native-safe-area-right)',
      'padding-bottom:var(--native-safe-area-bottom)',
      'padding-left:var(--native-safe-area-left)'
    ].join(';')
    document.body.append(probe)
    const style = getComputedStyle(probe)
    const parseInset = (value: string) => {
      const parsed = Number.parseFloat(value)
      return Number.isFinite(parsed) ? parsed : 0
    }
    nativeInsets.value = {
      top: parseInset(style.paddingTop),
      right: parseInset(style.paddingRight),
      bottom: parseInset(style.paddingBottom),
      left: parseInset(style.paddingLeft)
    }
    probe.remove()
  }

  onMounted(() => {
    if (!mobile.value) return
    measureInsets()
    window.addEventListener('resize', measureInsets)
    window.visualViewport?.addEventListener('resize', measureInsets)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('resize', measureInsets)
    window.visualViewport?.removeEventListener('resize', measureInsets)
  })

  const collisionPadding = computed(() => {
    const minimum = options.collisionPadding ?? (mobile.value ? 12 : 8)
    if (!mobile.value) return minimum
    return {
      top: nativeInsets.value.top + minimum,
      right: nativeInsets.value.right + minimum,
      bottom: nativeInsets.value.bottom + minimum,
      left: nativeInsets.value.left + minimum
    }
  })

  const content = computed(() => ({
    side: options.side ?? 'bottom',
    align: options.align,
    sideOffset: options.sideOffset ?? 8,
    collisionPadding: collisionPadding.value
  }))

  return { collisionPadding, content }
}
