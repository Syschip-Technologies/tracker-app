<!--
  Invariants:
  Header controls match MobileFullscreenSurface: a back chevron goes in #leading and then no close X renders; otherwise the close X (#close, error soft pill) sits on the right. #done replaces the whole right side. No placeholder spans.
  Like MobileFullscreenSurface, the content pads by --native-keyboard-inset so its scroller ends above the iOS keyboard.
-->
<script setup lang="ts">
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{
  'after:enter': []
  'after:leave': []
}>()

const props = withDefaults(defineProps<{
  title?: string
  description?: string
  dismissible?: boolean
  layer?: 'default' | 'raised'
  headerTone?: 'surface' | 'ledger'
  saveState?: 'saving' | 'saved' | 'failed' | null
  footerVisible?: boolean
  nativeBack?: () => void
}>(), {
  dismissible: true,
  layer: 'default',
  headerTone: 'surface',
  footerVisible: true,
  saveState: null,
  nativeBack: undefined
})

const accessibleTitle = computed(() => props.title || 'Mobile dialog')
const accessibleDescription = computed(() => props.description || 'Full screen mobile dialog')
const modalUi = computed(() => ({
  overlay: props.layer === 'raised' ? 'z-[60]' : undefined,
  content: [
    // Rises with the iOS keyboard like MobileFullscreenSurface, so its scroller ends above it.
    '!fixed !inset-0 h-dvh max-h-dvh w-full min-w-0 max-w-full !translate-x-0 !translate-y-0 overflow-hidden rounded-none bg-[color:var(--mobile-ledger-page)] p-0 pb-[var(--native-keyboard-inset)] sm:rounded-none',
    props.layer === 'raised' ? 'z-[70]' : undefined
  ]
}))
const handleNativeBack = () => {
  if (props.nativeBack) props.nativeBack()
  else open.value = false
}
useMobileOverlayBack(open, handleNativeBack)
useFullscreenViewportLock(open)
</script>

<template>
  <UModal
    v-model:open="open"
    fullscreen
    :title="accessibleTitle"
    :description="accessibleDescription"
    :dismissible="props.dismissible"
    @after:enter="emit('after:enter')"
    @after:leave="emit('after:leave')"
    :ui="modalUi"
  >
    <slot name="trigger" />

    <template #content>
      <div class="flex h-full w-full min-h-0 min-w-0 max-w-full flex-col bg-[color:var(--mobile-ledger-page)] text-default">
        <slot name="header">
          <MobileFullscreenHeader :title="accessibleTitle" :description="props.description" :tone="props.headerTone">
            <template #leading>
              <slot name="leading" />
            </template>
            <template #actions>
              <slot name="done">
                <slot v-if="!$slots.leading" name="close">
                  <UButton
                    color="error"
                    variant="soft"
                    square
                    icon="i-lucide-x"
                    class="mobile-icon-button mobile-icon-button--close"
                    aria-label="Close"
                    @click="open = false"
                  />
                </slot>
              </slot>
            </template>
          </MobileFullscreenHeader>
        </slot>
        <div v-if="props.saveState" class="flex h-8 shrink-0 items-center border-b border-[color:var(--mobile-ledger-divider)] px-[var(--mobile-page-x)]">
          <MobileSavingState :state="props.saveState" inline />
        </div>
        <div class="flex w-full min-h-0 min-w-0 max-w-full flex-1 flex-col">
          <div v-if="$slots['content-header']" class="w-full min-w-0 max-w-full shrink-0">
            <slot name="content-header" />
          </div>
          <div class="relative w-full min-h-0 min-w-0 max-w-full flex-1">
            <div
              class="h-full w-full min-h-0 min-w-0 max-w-full overflow-x-clip overflow-y-auto overscroll-y-contain"
              :class="$slots.footer && props.footerVisible ? '' : 'pb-[var(--native-safe-area-bottom)]'"
            >
              <slot />
            </div>
          </div>
        </div>
        <div v-if="$slots.footer && props.footerVisible" class="mobile-surface-footer w-full min-w-0 max-w-full shrink-0 px-[var(--mobile-page-x)] py-3 pb-[max(12px,var(--native-safe-area-bottom))]">
          <slot name="footer" />
        </div>
      </div>
    </template>
  </UModal>
</template>
