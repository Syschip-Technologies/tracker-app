<script setup lang="ts">
const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  'close:prevent': []
}>()

const props = withDefaults(defineProps<{
  title?: string
  description?: string
  dismissible?: boolean
  layer?: number
}>(), {
  dismissible: true,
  layer: 100
})

const accessibleTitle = computed(() => props.title || 'Mobile sheet')
const accessibleDescription = computed(() => props.description || 'Bottom sheet dialog')
const { visible: keyboardVisible } = useNativeKeyboardState()
const nativePlatform = getCapacitorNativePlatform()
let pendingOutsideDismissal = false
let outsideDismissTimer: ReturnType<typeof window.setTimeout> | undefined
let outsideClickListener: ((event: MouseEvent) => void) | undefined

const clearOutsideDismissal = () => {
  if (outsideDismissTimer !== undefined) {
    window.clearTimeout(outsideDismissTimer)
    outsideDismissTimer = undefined
  }
  if (outsideClickListener) {
    document.removeEventListener('click', outsideClickListener, true)
    outsideClickListener = undefined
  }
  pendingOutsideDismissal = false
}

const requestDismiss = () => {
  if (props.dismissible) {
    open.value = false
    return
  }
  emit('close:prevent')
}

const dismissOutsideInNextTask = () => {
  if (outsideDismissTimer !== undefined) return
  outsideDismissTimer = window.setTimeout(() => {
    outsideDismissTimer = undefined
    pendingOutsideDismissal = false
    if (open.value) requestDismiss()
  }, 0)
}

const consumeOutsideClick = () => {
  outsideClickListener = (event) => {
    event.preventDefault()
    event.stopImmediatePropagation()
    document.removeEventListener('click', outsideClickListener!, true)
    outsideClickListener = undefined
    dismissOutsideInNextTask()
  }
  document.addEventListener('click', outsideClickListener, { capture: true, once: true })
}

const onPointerDownOutside = (event: CustomEvent<{ originalEvent: PointerEvent }>) => {
  event.preventDefault()
  if (pendingOutsideDismissal) return
  pendingOutsideDismissal = true
  if (event.detail.originalEvent.pointerType === 'touch') {
    dismissOutsideInNextTask()
    return
  }
  consumeOutsideClick()
}

const onClosePrevent = () => {
  if (pendingOutsideDismissal) return
  requestDismiss()
}

watch(open, (isOpen) => {
  if (!isOpen) clearOutsideDismissal()
})
onBeforeUnmount(clearOutsideDismissal)

useMobileOverlayBack(open, requestDismiss)

const keyboardHeight = computed(() => nativePlatform === 'ios'
  ? 'calc(100dvh - var(--native-safe-area-top) - var(--native-keyboard-height))'
  : 'calc(100dvh - var(--native-safe-area-top))')
const contentStyle = computed(() => keyboardVisible.value
  ? { height: keyboardHeight.value }
  : undefined)
const sheetMaxHeightClass = '!max-h-[calc(100dvh-var(--mobile-tabbar-height)-var(--mobile-tabbar-overhang)-var(--mobile-home-indicator-height)-var(--native-safe-area-bottom))]'
const sheetUi = computed(() => {
  const zIndex = props.layer >= 120
    ? { overlay: 'z-[120]', content: 'z-[121]' }
    : props.layer >= 110
      ? { overlay: 'z-[110]', content: 'z-[111]' }
      : { overlay: 'z-[100]', content: 'z-[101]' }
  const position = keyboardVisible.value
    ? '!top-[var(--native-safe-area-top)] !bottom-auto h-auto min-h-0 max-h-none rounded-none'
    : '!bottom-[calc(var(--mobile-tabbar-height)+var(--mobile-tabbar-overhang)+var(--mobile-home-indicator-height)+var(--native-safe-area-bottom))] !top-auto h-auto rounded-b-none rounded-t-[var(--mobile-sheet-radius)]'
  return {
    overlay: `bg-[color:var(--mobile-dim-overlay)] backdrop-blur-[2px] ${zIndex.overlay}`,
    content: `!fixed !left-0 !right-0 !m-0 w-full max-w-none !translate-x-0 !translate-y-0 overflow-hidden border-t border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] p-0 sm:max-w-none ${position} ${keyboardVisible.value ? '' : sheetMaxHeightClass} ${zIndex.content}`
  }
})
</script>

<template>
  <UModal
    v-model:open="open"
    :title="accessibleTitle"
    :description="accessibleDescription"
    :dismissible="false"
    :close="false"
    :content="{ onPointerDownOutside }"
    :ui="sheetUi"
    @close:prevent="onClosePrevent"
  >
    <template #content>
      <div class="flex h-full w-full min-h-0 flex-col" :class="keyboardVisible ? '' : sheetMaxHeightClass" :style="contentStyle">
        <div class="shrink-0 pt-2">
          <div class="mx-auto h-1 w-10 rounded-full bg-[color:var(--mobile-ledger-border)]" aria-hidden="true" />
        </div>
        <div
          v-if="props.title || props.description || $slots.actions"
          class="relative shrink-0 px-[var(--mobile-page-x)] pt-3"
        >
          <div class="flex min-h-11 items-start gap-3">
            <div class="min-w-0 flex-1">
              <h2 v-if="props.title" class="font-display text-lg font-extrabold text-[color:var(--mobile-ledger-heading)]">
                {{ props.title }}
              </h2>
              <p v-if="props.description" class="mt-1 text-sm text-[color:var(--mobile-ledger-text)]">
                {{ props.description }}
              </p>
            </div>
            <div v-if="$slots.actions"><slot name="actions" /></div>
          </div>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto px-[var(--mobile-page-x)] pb-4 text-[color:var(--mobile-ledger-text)]">
          <slot />
        </div>
        <div v-if="$slots.footer" class="shrink-0 px-[var(--mobile-page-x)] pb-[max(1rem,var(--native-safe-area-bottom))] text-[color:var(--mobile-ledger-text)]">
          <slot name="footer" />
        </div>
      </div>
    </template>
  </UModal>
 </template>
