<script setup lang="ts">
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
}>(), {
  expanded: false,
  dismissible: true,
  collapsedHeight: 'min(56dvh,20.5rem)',
  keyboardTop: 'var(--native-safe-area-top)',
  preservePageHeaderOnKeyboard: false
})

const accessibleTitle = computed(() => props.title || 'Mobile composer')
const accessibleDescription = computed(() => props.description || 'Edit content')
const { visible: keyboardVisible } = useNativeKeyboardState()
// Keep the document from being auto-panned by the focused field while the
// fixed sheet is being resized for the keyboard. The sheet owns its own
// scrolling, so the background viewport must remain stationary.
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
const contentClass = computed(() => [
  '!fixed !left-0 !right-0 !m-0 w-full max-w-none !translate-x-0 !translate-y-0 overflow-hidden border-t border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-page)] p-0 shadow-2xl sm:max-w-none',
  'transition-[height,border-radius] duration-300 ease-out motion-reduce:transition-none',
  surfaceExpanded.value
      ? '!bottom-0 !top-auto h-dvh max-h-dvh rounded-none'
      : `h-auto ${keyboardVisible.value ? 'max-h-none' : 'max-h-[calc(100dvh-var(--native-safe-area-top))]'} rounded-b-none rounded-t-[var(--mobile-sheet-radius)]`
].join(' '))
const contentProps = computed(() => {
  if (surfaceExpanded.value) return undefined

  // Capacitor resizes the WebView body when the keyboard opens. Keep the
  // sheet's line-derived height stable and anchor the actual dialog surface
  // to the resized viewport. If the sheet is taller than the remaining space,
  // clamp its top so the header remains reachable instead of being clipped.
  const height = props.collapsedHeight
  return {
    style: keyboardVisible.value
      ? {
          top: `max(${props.keyboardTop}, calc(100dvh - ${height}))`,
          bottom: 'auto'
        }
      : {
          top: 'auto',
          bottom: '0'
        }
  }
})
const contentStyle = computed(() => {
  return surfaceExpanded.value ? undefined : { height: props.collapsedHeight }
})
const overlayClass = computed(() => [
  'bg-[color:var(--mobile-dim-overlay)] backdrop-blur-[2px]',
  keyboardVisible.value && props.preservePageHeaderOnKeyboard
    ? '!top-[calc(var(--native-safe-area-top)+var(--mobile-page-header-height))]'
    : ''
].join(' '))
</script>

<template>
  <UModal
    v-model:open="open"
    :title="accessibleTitle"
    :description="accessibleDescription"
    :dismissible="props.dismissible"
    :close="false"
    :content="contentProps"
    :ui="{
      overlay: overlayClass,
      content: contentClass
    }"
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
