<script setup lang="ts">
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{
  'after:enter': []
  'after:leave': []
}>()

const props = withDefaults(defineProps<{
  title?: string
  description?: string
  saveState?: 'saving' | 'saved' | 'failed' | null
  footerVisible?: boolean
}>(), {
  footerVisible: true,
  saveState: null
})

const accessibleTitle = computed(() => props.title || 'Mobile page')
const close = () => { open.value = false }

useMobileOverlayBack(open, close)
useFullscreenViewportLock(open)
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-[opacity,transform] duration-200 ease-out motion-reduce:duration-0"
      enter-from-class="translate-x-3 opacity-0"
      leave-active-class="transition-[opacity,transform] duration-160 ease-in motion-reduce:duration-0"
      leave-to-class="translate-x-3 opacity-0"
      @after-enter="emit('after:enter')"
      @after-leave="emit('after:leave')"
    >
      <section
        v-if="open"
        class="fixed inset-0 z-[50] h-dvh max-h-dvh w-screen overflow-hidden bg-[color:var(--mobile-ledger-page)] text-default"
        :aria-label="accessibleTitle"
      >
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
                    @click="close"
                  />
                </slot>
                <div class="min-w-0 text-center">
                  <h2 class="truncate font-display text-[15px] font-extrabold text-[color:var(--mobile-ledger-heading)]">{{ accessibleTitle }}</h2>
                  <p v-if="props.description" class="truncate text-[11px] text-[color:var(--mobile-ledger-muted)]">{{ props.description }}</p>
                </div>
                <slot name="done">
                  <button type="button" class="min-h-11 min-w-11 text-sm font-bold text-primary" @click="close">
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
      </section>
    </Transition>
  </Teleport>
</template>
