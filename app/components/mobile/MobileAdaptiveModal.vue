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
useMobileOverlayBack(open, () => { open.value = false })
const { visible: keyboardVisible } = useNativeKeyboardState()
const surfaceExpanded = computed(() => props.expanded || keyboardVisible.value)

const contentClass = computed(() => [
  '!fixed !bottom-0 !left-0 !right-0 !top-auto !m-0 w-full max-w-none !translate-x-0 !translate-y-0 overflow-hidden border-t border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-page)] p-0 shadow-2xl sm:max-w-none',
  'transition-[height,border-radius] duration-300 ease-out motion-reduce:transition-none',
  keyboardVisible.value
    ? 'h-dvh max-h-dvh rounded-none'
    : surfaceExpanded.value
      ? 'h-dvh max-h-dvh rounded-none'
      : 'max-h-[calc(100dvh-var(--native-safe-area-top))] rounded-b-none rounded-t-[var(--mobile-sheet-radius)]'
].join(' '))

const contentStyle = computed(() => surfaceExpanded.value ? undefined : { height: props.collapsedHeight })
</script>

<template>
  <UModal
    v-model:open="open"
    :title="accessibleTitle"
    :description="accessibleDescription"
    :dismissible="props.dismissible"
    :close="false"
    :content="{ style: contentStyle }"
    :ui="{
      overlay: 'bg-[color:var(--mobile-dim-overlay)] backdrop-blur-[2px]',
      content: contentClass
    }"
    @close:prevent="emit('close:prevent')"
    @after:enter="emit('after:enter')"
  >
    <template #content>
      <div class="flex h-full min-h-0 flex-col text-[color:var(--mobile-ledger-text)]">
        <slot />
      </div>
    </template>
  </UModal>
</template>
