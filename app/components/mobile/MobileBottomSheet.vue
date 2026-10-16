<!--
  Invariants:
  For quick selection, filtering, status/tag editing and compact logging. Owns top border/radius (--mobile-sheet-radius), keyboard bounds, the safe-area footer and registration with useMobileOverlayBack for hardware Back.
  Outside dismissal waits for and swallows the next click (350ms fallback) to prevent ghost clicks; only the topmost sheet reacts, and a topmost non-dismissible sheet swallows it and emits close:prevent.
  avoidTabBar defaults to true. With the keyboard up the sheet rests on it at its content height (iOS --native-keyboard-inset; Android measures the strip below the visual viewport, as MobileAdaptiveModal does). Bottom padding is a gap plus the system inset, never the larger of the two. The drag-down gesture is disabled while the keyboard is visible and ignores inputs, sliders and reorder handles.
-->
<script setup lang="ts">
import type { ModalProps } from '@nuxt/ui'
const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  'close:prevent': []
  'after:leave': []
}>()

const props = withDefaults(defineProps<{
  title?: string
  description?: string
  dismissible?: boolean
  layer?: number
  avoidTabBar?: boolean
  headerTone?: 'surface' | 'ledger'
  bodyTone?: 'card' | 'page'
  roomyBottom?: boolean
}>(), {
  dismissible: true,
  layer: 100,
  avoidTabBar: true,
  headerTone: 'surface',
  bodyTone: 'card',
  roomyBottom: false
})

const accessibleTitle = computed(() => props.title || 'Mobile sheet')
const accessibleDescription = computed(() => props.description || 'Bottom sheet dialog')
const { visible: keyboardVisible, inset: keyboardInset } = useNativeKeyboardState()
const gestureSurface = ref<HTMLElement | null>(null)
let pendingOutsideDismissal = false
let outsideDismissTimer: number | undefined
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

const completeOutsideDismissal = () => {
  clearOutsideDismissal()
  if (open.value) requestDismiss()
}

const consumeOutsideClick = () => {
  outsideClickListener = (event) => {
    event.preventDefault()
    event.stopImmediatePropagation()
    completeOutsideDismissal()
  }
  document.addEventListener('click', outsideClickListener, { capture: true, once: true })
}

const onPointerDownOutside = (event: CustomEvent<{ originalEvent: PointerEvent }>) => {
  event.preventDefault()
  if (pendingOutsideDismissal) return
  const originalEvent = event.detail.originalEvent
  originalEvent.preventDefault()
  originalEvent.stopPropagation()
  originalEvent.stopImmediatePropagation()
  pendingOutsideDismissal = true
  consumeOutsideClick()
  outsideDismissTimer = window.setTimeout(completeOutsideDismissal, 350)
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
const { direction: gestureDirection, offset: gestureOffset } = useVerticalSheetGesture({
  surface: gestureSurface,
  enabled: computed(() => open.value && props.dismissible && !keyboardVisible.value),
  allowedDirections: ['down'],
  exclude: 'input, textarea, select, video, [contenteditable="true"], [role="slider"], [data-reorder-handle]',
  onCommit: requestDismiss
})

// With the keyboard up the sheet rests on it at its content height, growing toward the status bar only when it needs
// to. iOS reports the keyboard as --native-keyboard-inset; Android keeps a full-height layout and shrinks only the
// visual viewport, so (as MobileAdaptiveModal does) the strip below the visible area is measured while open.
const androidKeyboardCover = ref(0)
let viewportFrame = 0
function measureAndroidKeyboard() {
  viewportFrame = 0
  const viewport = window.visualViewport
  androidKeyboardCover.value = viewport ? Math.max(0, Math.round(window.innerHeight - viewport.offsetTop - viewport.height)) : 0
}
const scheduleAndroidKeyboardMeasure = () => { viewportFrame ||= requestAnimationFrame(measureAndroidKeyboard) }
watch(() => open.value && keyboardVisible.value && getCapacitorNativePlatform() === 'android', (active, _, onCleanup) => {
  if (!active) {
    androidKeyboardCover.value = 0
    return
  }
  const viewport = window.visualViewport
  viewport?.addEventListener('resize', scheduleAndroidKeyboardMeasure)
  viewport?.addEventListener('scroll', scheduleAndroidKeyboardMeasure)
  measureAndroidKeyboard()
  onCleanup(() => {
    viewport?.removeEventListener('resize', scheduleAndroidKeyboardMeasure)
    viewport?.removeEventListener('scroll', scheduleAndroidKeyboardMeasure)
    if (viewportFrame) cancelAnimationFrame(viewportFrame)
    viewportFrame = 0
  })
}, { immediate: true })
const keyboardCover = computed(() => keyboardInset.value || androidKeyboardCover.value)
// Bottom padding adds a gap above the system inset (home indicator, Android gesture handle or 3-button bar) rather
// than taking the larger of the two; resting on the keyboard, that inset is covered and drops out.
const sheetVars = computed(() => ({
  '--mobile-sheet-keyboard-cover': `${keyboardCover.value}px`,
  // Above the tab bar or the keyboard, the system inset is already cleared.
  '--mobile-sheet-safe-bottom': keyboardVisible.value || props.avoidTabBar ? '0px' : 'var(--native-safe-area-bottom)'
}))
// Reka passes `style` through to the content element, whose position classes read these vars; its props type omits it.
const modalContent = computed(() => ({ onPointerDownOutside, style: sheetVars.value }) as ModalProps['content'])
const contentStyle = computed(() => keyboardVisible.value
  ? { maxHeight: `calc(100dvh - var(--native-safe-area-top) - ${keyboardCover.value}px)` }
  : undefined)
const sheetMaxHeightClass = computed(() => props.avoidTabBar
  ? '!max-h-[calc(100dvh-var(--mobile-tabbar-height)-var(--mobile-tabbar-overhang)-var(--mobile-home-indicator-height)-var(--native-safe-area-bottom))]'
  : '!max-h-[calc(100dvh-var(--native-safe-area-top))]')
const sheetUi = computed(() => {
  const zIndex = props.layer >= 120
    ? { overlay: 'z-[120]', content: 'z-[121]' }
    : props.layer >= 110
      ? { overlay: 'z-[110]', content: 'z-[111]' }
      : { overlay: 'z-[100]', content: 'z-[101]' }
  const position = keyboardVisible.value
    ? '!bottom-[var(--mobile-sheet-keyboard-cover)] !top-auto h-auto min-h-0 max-h-none rounded-b-none rounded-t-[var(--mobile-sheet-radius)]'
    : props.avoidTabBar
      ? '!bottom-[calc(var(--mobile-tabbar-height)+var(--mobile-tabbar-overhang)+var(--mobile-home-indicator-height)+var(--native-safe-area-bottom))] !top-auto h-auto rounded-b-none rounded-t-[var(--mobile-sheet-radius)]'
      : '!bottom-0 !top-auto h-auto rounded-b-none rounded-t-[var(--mobile-sheet-radius)]'
  const bgClass = props.bodyTone === 'page'
    ? 'bg-[color:var(--mobile-ledger-page)]'
    : 'bg-[color:var(--mobile-ledger-card)]'
  return {
    overlay: `bg-[color:var(--mobile-dim-overlay)] backdrop-blur-[2px] ${zIndex.overlay}`,
    content: `!fixed !left-0 !right-0 !m-0 w-full min-w-0 max-w-full !translate-x-0 !translate-y-0 overflow-hidden mobile-surface-boundary-top ${bgClass} p-0 sm:max-w-none ${position} ${keyboardVisible.value ? '' : sheetMaxHeightClass.value} ${zIndex.content}`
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
    :content="modalContent"
    :ui="sheetUi"
    @close:prevent="onClosePrevent"
    @after:leave="emit('after:leave')"
  >
    <template #content>
      <div
        ref="gestureSurface"
        class="flex h-full w-full min-h-0 min-w-0 max-w-full flex-col overflow-x-clip"
        :class="[
          keyboardVisible ? '' : sheetMaxHeightClass,
          gestureDirection ? 'transition-none' : 'transition-transform duration-200 ease-out motion-reduce:transition-none'
        ]"
        :style="[
          contentStyle,
          gestureOffset ? { transform: `translateY(${gestureOffset}px)` } : undefined
        ]"
      >
        <div
          class="w-full min-w-0 max-w-full shrink-0"
          :class="props.headerTone === 'ledger' ? 'border-b border-[color:var(--mobile-ledger-header-border)] bg-[var(--mobile-ledger-header)] text-[color:var(--mobile-ledger-header-text)] shadow-[var(--mobile-ledger-header-shadow)]' : ''"
        >
          <div class="pt-2">
            <div
              class="mx-auto h-1 w-10 rounded-full"
              :class="props.headerTone === 'ledger' ? 'bg-[color:var(--mobile-ledger-header-muted)] opacity-50' : 'bg-[color:var(--mobile-ledger-border)]'"
              aria-hidden="true"
            />
          </div>
          <div
            v-if="props.title || $slots.title || props.description || $slots.actions"
            class="relative w-full min-w-0 max-w-full px-[var(--mobile-page-x)] pb-3 pt-2"
          >
            <div class="relative flex min-h-9 items-center justify-center">
              <div class="min-w-0 flex-1 text-center" :class="$slots.actions ? 'px-14' : ''">
                <h2
                  v-if="props.title || $slots.title"
                  class="mobile-header-title text-balance font-display text-[15px] font-extrabold"
                  :class="[
                    $slots.title ? 'flex items-center justify-center gap-2' : '',
                    props.headerTone === 'ledger' ? 'text-[color:var(--mobile-ledger-header-text)]' : 'text-[color:var(--mobile-ledger-heading)]'
                  ]"
                >
                  <slot name="title">{{ props.title }}</slot>
                </h2>
                <p
                  v-if="props.description"
                  class="mt-1 line-clamp-2 text-pretty text-caption font-semibold leading-tight"
                  :class="props.headerTone === 'ledger' ? 'text-[color:var(--mobile-ledger-header-muted)]' : 'text-[color:var(--mobile-ledger-muted)]'"
                >
                  {{ props.description }}
                </p>
              </div>
              <div
                v-if="$slots.actions"
                class="absolute right-0 top-1/2 shrink-0 -translate-y-1/2"
              >
                <slot name="actions" />
              </div>
            </div>
          </div>
        </div>
        <!-- A flex column, not h-full: with only a max-height (resting on the keyboard) a percentage height does not
             resolve, so the body would spill under the footer instead of shrinking and scrolling. -->
        <div class="relative flex w-full min-h-0 min-w-0 max-w-full flex-1 flex-col">
          <div
            class="mobile-bottom-sheet-scroll w-full min-h-0 min-w-0 max-w-full flex-1 overflow-x-clip overflow-y-auto px-[var(--mobile-page-x)] text-[color:var(--mobile-ledger-text)]"
            :class="$slots.footer
              ? (props.roomyBottom ? 'pb-3' : 'pb-4')
              : (props.roomyBottom ? 'pb-[max(1.5rem,calc(var(--mobile-sheet-safe-bottom)+0.75rem))]' : 'pb-[calc(0.75rem+var(--mobile-sheet-safe-bottom))]')"
          >
            <slot />
          </div>
        </div>
        <div
          v-if="$slots.footer"
          class="mobile-surface-footer w-full min-w-0 max-w-full shrink-0 px-[var(--mobile-page-x)] pt-3 text-[color:var(--mobile-ledger-text)]"
          :class="props.roomyBottom ? 'pb-[max(1.5rem,calc(var(--mobile-sheet-safe-bottom)+0.75rem))]' : 'pb-[calc(0.75rem+var(--mobile-sheet-safe-bottom))]'"
        >
          <slot name="footer" />
        </div>
      </div>
    </template>
  </UModal>
 </template>
