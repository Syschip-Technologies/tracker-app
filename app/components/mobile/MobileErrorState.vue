<!--
  Invariants:
  The one mobile error state for a failed load or action: error tone by default, the "behind" tone when offline.
  Inline field errors stay with their field; this is for a surface that could not do its job.
-->
<script setup lang="ts">
withDefaults(defineProps<{
  title?: string
  message?: string
  offline?: boolean
}>(), {
  title: 'Something went wrong',
  message: 'Try again in a moment.',
  offline: false
})
</script>

<template>
  <div
    class="mobile-state grid grid-cols-[auto_1fr] items-start gap-3 rounded-card border p-4 shadow-[var(--mobile-ledger-shadow)]"
    :class="offline ? 'border-[color:var(--mobile-ledger-behind-border)] bg-[color:var(--mobile-ledger-behind-bg)]' : 'border-error/30 bg-[color:color-mix(in_srgb,var(--ui-error)_7%,var(--mobile-ledger-card))]'"
  >
    <span
      class="flex size-8 items-center justify-center rounded-lg"
      :class="offline ? 'text-[color:var(--mobile-ledger-behind-text)]' : 'text-error'"
    >
      <UIcon :name="offline ? 'i-lucide-wifi-off' : 'i-lucide-triangle-alert'" class="size-[18px]" aria-hidden="true" />
    </span>
    <div>
      <p class="text-sm font-bold" :class="offline ? 'text-[color:var(--mobile-ledger-behind-text)]' : 'text-error'">{{ title }}</p>
      <p class="mt-1 text-xs leading-5 opacity-80" :class="offline ? 'text-[color:var(--mobile-ledger-behind-text)]' : 'text-error'">{{ message }}</p>
    </div>
    <slot />
  </div>
</template>
