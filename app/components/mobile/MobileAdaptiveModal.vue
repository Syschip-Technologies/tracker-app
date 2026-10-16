<script setup lang="ts">
import type { ModalProps } from '@nuxt/ui'

type ModalContentProps = NonNullable<ModalProps['content']> & {
  style: Record<string, string>
}

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  'close:prevent': []
  'after:enter': []
}>()

const props = withDefaults(defineProps<{
  expanded?: boolean
  title?: string
  description?: string
  dismissible?: boolean
  collapsedHeight?: string
  keyboardTop?: string
  preservePageHeaderOnKeyboard?: boolean
  interactiveBackground?: boolean
  layer?: 50 | 100
}>(), {
  expanded: false,
  dismissible: true,
  collapsedHeight: 'min(56dvh,20.5rem)',
  keyboardTop: 'var(--native-safe-area-top)',
  preservePageHeaderOnKeyboard: false,
  interactiveBackground: false,
  layer: 50
})

const accessibleTitle = computed(() => props.title || 'Mobile composer')
const accessibleDescription = computed(() => props.description || 'Edit content')
const { visible: keyboardVisible, inset: keyboardInset } = useNativeKeyboardState()
const keyboardViewportTop = ref(0)
const keyboardViewportHeight = ref(0)
let viewportMeasureFrame: number | null = null
let preservingPageHeader = false
// Lock background scrolling while the sheet is active. Android keyboard
// movement is handled separately against the visual viewport below.
useFullscreenViewportLock(open)
const requestDismiss = () => {
  if (props.dismissible) {
    open.value = false
    return
  }
  emit('close:prevent')
}
useMobileOverlayBack(open, requestDismiss)

const surfaceExpanded = computed(() => props.expanded)
const interactiveCollapsed = computed(() => props.interactiveBackground && !surfaceExpanded.value)
const handleRootOpenUpdate = (value: boolean) => {
  if (!value && interactiveCollapsed.value) return
  open.value = value
}
const shouldPreservePageHeader = computed(() => (
  open.value
  && keyboardVisible.value
  && props.preservePageHeaderOnKeyboard
  && !surfaceExpanded.value
))

function applyPageHeaderBoundary(active: boolean) {
  if (!props.preservePageHeaderOnKeyboard) return
  const root = document.documentElement
  preservingPageHeader = active
  root.classList.toggle('mobile-preserve-page-header-on-keyboard', active)
  if (active) {
    root.style.setProperty('--mobile-keyboard-viewport-top', `${keyboardViewportTop.value}px`)
    root.style.setProperty(
      '--mobile-keyboard-page-header-bottom',
      `calc(${keyboardViewportTop.value}px + ${props.keyboardTop} + 1px)`
    )
    return
  }
  root.style.removeProperty('--mobile-keyboard-viewport-top')
  root.style.removeProperty('--mobile-keyboard-page-header-bottom')
}

function measureVisualViewport() {
  viewportMeasureFrame = null
  const viewport = window.visualViewport
  keyboardViewportTop.value = Math.max(0, viewport?.offsetTop ?? 0)
  // The usable bottom is the higher of the visual viewport's bottom (Android shrinks it) and the keyboard's top in
  // layout terms (iOS overlays without shrinking it); both agree on Android.
  const visibleBottom = Math.min(keyboardViewportTop.value + (viewport?.height ?? window.innerHeight), window.innerHeight - keyboardInset.value)
  keyboardViewportHeight.value = Math.max(0, visibleBottom - keyboardViewportTop.value)
  applyPageHeaderBoundary(shouldPreservePageHeader.value)
}

function scheduleVisualViewportMeasure() {
  if (viewportMeasureFrame !== null) return
  viewportMeasureFrame = window.requestAnimationFrame(measureVisualViewport)
}

watch([shouldPreservePageHeader, keyboardInset], scheduleVisualViewportMeasure, { flush: 'post' })

onMounted(() => {
  window.visualViewport?.addEventListener('resize', scheduleVisualViewportMeasure, { passive: true })
  window.visualViewport?.addEventListener('scroll', scheduleVisualViewportMeasure, { passive: true })
  window.addEventListener('resize', scheduleVisualViewportMeasure, { passive: true })
  scheduleVisualViewportMeasure()
})

onBeforeUnmount(() => {
  window.visualViewport?.removeEventListener('resize', scheduleVisualViewportMeasure)
  window.visualViewport?.removeEventListener('scroll', scheduleVisualViewportMeasure)
  window.removeEventListener('resize', scheduleVisualViewportMeasure)
  if (viewportMeasureFrame !== null) window.cancelAnimationFrame(viewportMeasureFrame)
  if (preservingPageHeader) applyPageHeaderBoundary(false)
})

const contentClass = computed(() => [
  '!fixed !left-0 !right-0 !m-0 w-full max-w-none !translate-x-0 !translate-y-0 overflow-hidden mobile-surface-boundary-top bg-[color:var(--mobile-ledger-page)] p-0 shadow-2xl sm:max-w-none',
  props.layer === 100 ? 'z-[101]' : 'z-[51]',
  'transition-[height,border-radius] duration-300 ease-out motion-reduce:transition-none',
  surfaceExpanded.value
      ? '!bottom-0 !top-auto h-dvh max-h-dvh rounded-none'
      : `h-auto ${keyboardVisible.value ? 'max-h-none' : 'max-h-[calc(100dvh-var(--native-safe-area-top))]'} rounded-b-none rounded-t-[var(--mobile-sheet-radius)]`
].join(' '))
const collapsedSurfaceHeight = computed(() => {
  if (!keyboardVisible.value) {
    return `min(${props.collapsedHeight}, calc(100dvh - var(--native-safe-area-top)))`
  }

  const viewportBottom = keyboardViewportTop.value + keyboardViewportHeight.value
  const availableHeight = `max(0px, calc(${viewportBottom}px - ${keyboardViewportTop.value}px - ${props.keyboardTop} - 1px))`
  return `min(${props.collapsedHeight}, ${availableHeight})`
})
const contentProps = computed<ModalContentProps | undefined>(() => {
  if (surfaceExpanded.value) return undefined

  // Keep the sheet's line-derived height stable and anchor it to the visible
  // visual viewport. If Android scrolls that viewport toward the focused
  // field, both the sheet and its preserved page-header boundary move by the
  // same offset.
  const height = collapsedSurfaceHeight.value
  const viewportBottom = keyboardViewportTop.value + keyboardViewportHeight.value
  return {
    style: keyboardVisible.value
      ? {
          top: `max(calc(${keyboardViewportTop.value}px + ${props.keyboardTop} + 1px), calc(${viewportBottom}px - ${height}))`,
          bottom: 'auto'
        }
      : {
          top: 'auto',
          bottom: '0'
        }
  }
})
const contentStyle = computed(() => {
  return surfaceExpanded.value ? undefined : { height: collapsedSurfaceHeight.value }
})
const overlayClass = computed(() => [
  'bg-[color:var(--mobile-dim-overlay)] backdrop-blur-[2px]',
  props.layer === 100 ? 'z-[100]' : 'z-[50]',
  shouldPreservePageHeader.value
    ? 'mobile-keyboard-page-header-overlay'
    : ''
].join(' '))
</script>

<template>
  <UModal
    :open="open"
    :title="accessibleTitle"
    :description="accessibleDescription"
    :dismissible="interactiveCollapsed ? true : props.dismissible"
    :modal="surfaceExpanded || !props.interactiveBackground"
    :overlay="surfaceExpanded || !props.interactiveBackground"
    :close="false"
    :content="contentProps"
    :ui="{
      overlay: overlayClass,
      content: contentClass
    }"
    @update:open="handleRootOpenUpdate"
    @close:prevent="emit('close:prevent')"
    @after:enter="emit('after:enter')"
  >
    <template #content>
      <div class="flex h-full w-full min-h-0 flex-col text-[color:var(--mobile-ledger-text)]" :style="contentStyle">
        <slot />
      </div>
    </template>
  </UModal>
</template>
