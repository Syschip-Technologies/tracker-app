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
  preserveCollapsedOnKeyboard?: boolean
}>(), {
  expanded: false,
  dismissible: true,
  collapsedHeight: 'min(56dvh,20.5rem)',
  preserveCollapsedOnKeyboard: false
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

const preserveCollapsedOnKeyboard = computed(() => props.preserveCollapsedOnKeyboard && !props.expanded)
const surfaceExpanded = computed(() => props.expanded || (keyboardVisible.value && !preserveCollapsedOnKeyboard.value))
const keyboardHeight = computed(() => 'calc(100dvh - var(--native-safe-area-top) - var(--native-keyboard-height))')
const collapsedKeyboardBottom = computed(() => nativePlatform === 'ios'
  ? '!bottom-[var(--native-keyboard-height)]'
  : '!bottom-0')
const contentClass = computed(() => [
  '!fixed !left-0 !right-0 !m-0 w-full max-w-none !translate-x-0 !translate-y-0 overflow-hidden border-t border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-page)] p-0 shadow-2xl sm:max-w-none',
  'transition-[height,border-radius] duration-300 ease-out motion-reduce:transition-none',
  keyboardVisible.value && !preserveCollapsedOnKeyboard.value
    ? '!top-[var(--native-safe-area-top)] !bottom-auto h-auto min-h-0 max-h-none rounded-none'
    : surfaceExpanded.value
      ? '!bottom-0 !top-auto h-dvh max-h-dvh rounded-none'
      : `${keyboardVisible.value ? collapsedKeyboardBottom.value : '!bottom-0'} !top-auto h-auto max-h-[calc(100dvh-var(--native-safe-area-top))] rounded-b-none rounded-t-[var(--mobile-sheet-radius)]`
].join(' '))
const contentStyle = computed(() => {
  if (keyboardVisible.value && !preserveCollapsedOnKeyboard.value) return { height: keyboardHeight.value }
  return surfaceExpanded.value ? undefined : { height: props.collapsedHeight }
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
