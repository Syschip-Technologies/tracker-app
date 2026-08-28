type MobileOverlayBackEntry = {
  id: symbol
  close: () => void
}

const useMobileOverlayBackState = () =>
  useState<MobileOverlayBackEntry[]>('mobile-overlay-back-stack', () => [])

export function useMobileOverlayBack(open: Readonly<Ref<boolean>>, close: () => void) {
  const id = Symbol('mobile-overlay')
  const overlayStack = useMobileOverlayBackState()

  const sync = (isOpen: boolean) => {
    const index = overlayStack.value.findIndex(entry => entry.id === id)
    if (isOpen && index < 0) overlayStack.value = [...overlayStack.value, { id, close }]
    if (!isOpen && index >= 0) overlayStack.value = overlayStack.value.filter(entry => entry.id !== id)
  }

  watch(open, sync, { immediate: true })
  onBeforeUnmount(() => sync(false))
}

export function useMobileOverlayBackStack() {
  return useMobileOverlayBackState()
}
