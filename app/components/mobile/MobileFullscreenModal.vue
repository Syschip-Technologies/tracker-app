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
  saveState?: 'saving' | 'saved' | 'failed' | null
  footerVisible?: boolean
}>(), {
  dismissible: true,
  layer: 'default',
  footerVisible: true,
  saveState: null
})

const accessibleTitle = computed(() => props.title || 'Mobile dialog')
const accessibleDescription = computed(() => props.description || 'Full screen mobile dialog')
const modalUi = computed(() => ({
  overlay: props.layer === 'raised' ? 'z-[60]' : undefined,
  content: [
    '!fixed !inset-0 h-dvh max-h-dvh w-screen max-w-none !translate-x-0 !translate-y-0 overflow-hidden rounded-none bg-[color:var(--ui-bg)] p-0 sm:rounded-none',
    props.layer === 'raised' ? 'z-[70]' : undefined
  ]
}))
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
    @after:enter="emit('after:enter')"
    @after:leave="emit('after:leave')"
    :ui="modalUi"
  >
    <slot name="trigger" />

    <template #content>
      <div class="flex h-full min-h-0 flex-col bg-[color:var(--mobile-ledger-page)] text-default">
        <slot name="header">
          <header class="shrink-0 border-b border-[var(--mobile-ledger-divider)] bg-[var(--mobile-ledger-card)] shadow-[inset_0_1px_0_var(--mobile-ledger-divider)]">
            <div class="grid min-h-[calc(var(--mobile-page-header-height)+var(--native-safe-area-top))] grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-x-1 px-[var(--mobile-page-x)] pb-[13px] pt-[calc(var(--native-safe-area-top)+9px)]">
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
            <div class="min-w-0 text-center">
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
            <div class="h-full min-h-0 overflow-x-clip overflow-y-auto overscroll-y-contain">
              <slot />
            </div>
          </div>
        </div>
        <div v-if="$slots.footer && props.footerVisible" class="shrink-0 border-t border-[color:var(--ui-border)] px-3.5 py-3 pb-[max(12px,var(--native-safe-area-bottom))]">
          <slot name="footer" />
        </div>
      </div>
    </template>
  </UModal>
</template>
