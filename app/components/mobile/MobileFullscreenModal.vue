<script setup lang="ts">
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{
  'after:leave': []
}>()

const props = withDefaults(defineProps<{
  title?: string
  description?: string
  dismissible?: boolean
  saveState?: 'saving' | 'saved' | 'failed' | null
  footerVisible?: boolean
}>(), {
  dismissible: true,
  footerVisible: true,
  saveState: null
})

const accessibleTitle = computed(() => props.title || 'Mobile dialog')
const accessibleDescription = computed(() => props.description || 'Full screen mobile dialog')
const fullscreenScrollElement = ref<HTMLElement | null>(null)
useMobileOverlayBack(open, () => { open.value = false })
useFullscreenViewportLock(open)
</script>

<template>
  <UModal
    v-model:open="open"
    fullscreen
    :title="accessibleTitle"
    :description="accessibleDescription"
    :dismissible="props.dismissible"
    @after:leave="emit('after:leave')"
    :ui="{
      content: '!fixed !inset-0 h-dvh max-h-dvh w-screen max-w-none !translate-x-0 !translate-y-0 overflow-hidden rounded-none bg-[color:var(--ui-bg)] p-0 sm:rounded-none'
    }"
  >
    <slot name="trigger" />

    <template #content>
      <div class="flex h-full min-h-0 flex-col bg-[color:var(--mobile-ledger-page)] text-default">
        <slot name="header">
          <header class="mobile-fullscreen-page-header">
            <div class="mobile-fullscreen-page-header-inner">
            <slot name="close">
              <UButton
                color="neutral"
                variant="soft"
                square
                icon="i-lucide-x"
                class="mobile-icon-button"
                aria-label="Close"
                @click="open = false"
              />
            </slot>
            <div class="mobile-fullscreen-page-header-copy">
              <h2 class="truncate font-display text-[15px] font-extrabold text-[color:var(--mobile-ledger-heading)]">{{ accessibleTitle }}</h2>
              <p v-if="props.description" class="truncate text-[11px] text-[color:var(--mobile-ledger-muted)]">{{ props.description }}</p>
            </div>
            <slot name="done">
              <button type="button" class="min-h-11 min-w-11 text-sm font-bold text-primary" @click="open = false">
                Done
              </button>
            </slot>
            </div>
          </header>
        </slot>
        <div v-if="props.saveState" class="flex h-8 shrink-0 items-center border-b border-[color:var(--mobile-ledger-divider)] px-3.5">
          <MobileSavingState :state="props.saveState" inline />
        </div>
        <div class="flex min-h-0 flex-1 flex-col">
          <div v-if="$slots['content-header']" class="shrink-0">
            <slot name="content-header" />
          </div>
          <div class="relative min-h-0 flex-1">
            <div ref="fullscreenScrollElement" class="mobile-fullscreen-modal-scroll h-full min-h-0 overflow-x-clip overflow-y-auto">
              <slot />
            </div>
            <MobileTransientScrollbar :scroll-element="fullscreenScrollElement" />
          </div>
        </div>
        <div v-if="$slots.footer && props.footerVisible" class="shrink-0 border-t border-[color:var(--ui-border)] px-3.5 py-3 pb-[max(12px,var(--native-safe-area-bottom))]">
          <slot name="footer" />
        </div>
      </div>
    </template>
  </UModal>
</template>
