<script setup lang="ts">
const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(defineProps<{
  title?: string
  description?: string
  dismissible?: boolean
  layer?: number
  journalToned?: boolean
}>(), {
  dismissible: true,
  layer: 100,
  journalToned: false
})

const accessibleTitle = computed(() => props.title || 'Mobile sheet')
const accessibleDescription = computed(() => props.description || 'Bottom sheet dialog')
useMobileOverlayBack(open, () => { open.value = false })
const sheetUi = computed(() => {
  const zIndex = props.layer >= 120
    ? { overlay: 'z-[120]', content: 'z-[121]' }
    : props.layer >= 110
      ? { overlay: 'z-[110]', content: 'z-[111]' }
      : { overlay: 'z-[100]', content: 'z-[101]' }
  return {
    overlay: `bg-[color:var(--mobile-dim-overlay)] backdrop-blur-[2px] ${zIndex.overlay}`,
    content: `!fixed !bottom-0 !left-0 !right-0 !top-auto max-h-[88dvh] w-full max-w-none !translate-x-0 !translate-y-0 overflow-hidden rounded-b-none rounded-t-[var(--mobile-sheet-radius)] border-t border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] p-0 sm:max-w-none ${zIndex.content}`
  }
})
</script>

<template>
  <UModal
    v-model:open="open"
    :title="accessibleTitle"
    :description="accessibleDescription"
    :dismissible="props.dismissible"
    :close="false"
    :ui="sheetUi"
  >
    <template #content>
      <div class="flex max-h-[88dvh] flex-col">
        <div :class="props.journalToned ? 'bg-[color:var(--mobile-ledger-header)] pt-2' : 'pt-2'">
          <div class="mx-auto h-1 w-10 rounded-full" :class="props.journalToned ? 'bg-[color:var(--mobile-ledger-header-muted)] opacity-55' : 'bg-[color:var(--mobile-ledger-border)]'" aria-hidden="true" />
        </div>
        <div v-if="props.title || props.description || $slots.actions" class="relative" :class="props.journalToned ? 'bg-[color:var(--mobile-ledger-header)] px-[var(--mobile-page-x)] py-2.5 text-[color:var(--mobile-ledger-header-text)]' : 'px-[var(--mobile-page-x)] pt-3'">
          <div class="flex min-h-11 items-center" :class="props.journalToned ? 'justify-center text-center' : 'items-start gap-3'">
            <div class="min-w-0 flex-1" :class="props.journalToned && $slots.actions ? 'px-11' : ''">
              <h2 v-if="props.title" class="font-display font-extrabold" :class="props.journalToned ? 'text-[15px] text-[color:var(--mobile-ledger-header-text)]' : 'text-lg text-[color:var(--mobile-ledger-heading)]'">
                {{ props.title }}
              </h2>
              <p v-if="props.description" class="mt-1" :class="props.journalToned ? 'text-xs text-[color:var(--mobile-ledger-header-muted)]' : 'text-sm text-[color:var(--mobile-ledger-text)]'">
                {{ props.description }}
              </p>
            </div>
            <div v-if="$slots.actions" :class="props.journalToned ? 'absolute right-[var(--mobile-page-x)] top-1/2 -translate-y-1/2' : ''"><slot name="actions" /></div>
          </div>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto px-[var(--mobile-page-x)] pb-4">
          <slot />
        </div>
        <div v-if="$slots.footer" class="shrink-0 px-[var(--mobile-page-x)] pb-[max(1rem,var(--native-safe-area-bottom))]">
          <slot name="footer" />
        </div>
      </div>
    </template>
  </UModal>
</template>
