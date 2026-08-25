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
}>(), {
  expanded: false,
  dismissible: true,
  collapsedHeight: 'min(56dvh,20.5rem)'
})

const accessibleTitle = computed(() => props.title || 'Mobile composer')
const accessibleDescription = computed(() => props.description || 'Edit content')
const { visible: keyboardVisible } = useNativeKeyboardState()
const nativePlatform = getCapacitorNativePlatform()
const requestDismiss = () => {
  if (props.dismissible) {
    open.value = false
    return
  }
  emit('close:prevent')
}
useMobileOverlayBack(open, requestDismiss)

const keyboardHeight = computed(() => nativePlatform === 'ios'
  ? 'calc(100dvh - var(--native-safe-area-top) - var(--native-keyboard-height))'
  : 'calc(100dvh - var(--native-safe-area-top))')

const contentClass = computed(() => {
  if (props.expanded) {
    return [
      '!fixed !left-0 !right-0 !m-0 w-full max-w-none !translate-x-0 !translate-y-0 overflow-hidden border-t border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-page)] p-0 shadow-2xl sm:max-w-none rounded-none',
      'transition-[height,border-radius] duration-300 ease-out motion-reduce:transition-none',
      keyboardVisible.value
        ? '!top-[var(--native-safe-area-top)] !bottom-auto h-auto min-h-0 max-h-none'
        : '!bottom-0 !top-auto h-dvh max-h-dvh'
    ].join(' ')
  }
  return [
    '!fixed !left-0 !right-0 !m-0 w-full max-w-none !translate-x-0 !translate-y-0 overflow-hidden border-t border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-page)] p-0 shadow-2xl sm:max-w-none rounded-b-none rounded-t-[var(--mobile-sheet-radius)]',
    'transition-[height,border-radius] duration-300 ease-out motion-reduce:transition-none',
    keyboardVisible.value
      ? '!bottom-[var(--native-keyboard-height,0px)] !top-auto h-auto max-h-[calc(100dvh-var(--native-safe-area-top)-var(--native-keyboard-height,0px))]'
      : '!bottom-0 !top-auto h-auto max-h-[calc(100dvh-var(--native-safe-area-top))]'
  ].join(' ')
})

const contentStyle = computed(() => {
  if (props.expanded) {
    if (keyboardVisible.value) return { height: keyboardHeight.value }
    return undefined
  }
  return { height: props.collapsedHeight }
})
</script>

<template>
  <UModal
    v-model:open="open"
    :title="accessibleTitle"
    :description="accessibleDescription"
    :dismissible="props.dismissible"
    :close="false"
    :ui="{
      overlay: 'bg-[color:var(--mobile-dim-overlay)] backdrop-blur-[2px]',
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
