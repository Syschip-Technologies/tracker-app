<script setup lang="ts">
const open = defineModel<boolean>('open', { default: false })

const props = withDefaults(defineProps<{
  title?: string
  description?: string
  dismissible?: boolean
}>(), {
  dismissible: true
})

const accessibleTitle = computed(() => props.title || 'Mobile sheet')
const accessibleDescription = computed(() => props.description || 'Bottom sheet dialog')
useMobileOverlayBack(open, () => { open.value = false })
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
      content: '!fixed !bottom-0 !left-0 !right-0 !top-auto max-h-[88dvh] w-full max-w-none !translate-x-0 !translate-y-0 overflow-hidden rounded-b-none rounded-t-[var(--mobile-sheet-radius)] border-t border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] p-0 sm:max-w-none'
    }"
  >
    <template #content>
      <div class="flex max-h-[88dvh] flex-col">
        <div class="mx-auto mt-2 h-1 w-10 rounded-full bg-[color:var(--mobile-ledger-border)]" aria-hidden="true" />
        <div v-if="props.title || props.description || $slots.actions" class="px-[var(--mobile-page-x)] pt-3">
          <div class="flex min-h-11 items-start gap-3">
            <div class="min-w-0 flex-1">
              <h2 v-if="props.title" class="font-display text-lg font-extrabold text-[color:var(--mobile-ledger-heading)]">
                {{ props.title }}
              </h2>
              <p v-if="props.description" class="mt-1 text-sm text-[color:var(--mobile-ledger-text)]">
                {{ props.description }}
              </p>
            </div>
            <slot name="actions" />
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
