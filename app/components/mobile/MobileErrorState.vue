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
    class="mobile-state grid grid-cols-[auto_1fr] items-start gap-3 rounded-[var(--mobile-surface-radius)] border px-[18px] py-[17px] shadow-[var(--mobile-ledger-shadow)]"
    :class="offline ? 'border-[color:var(--mobile-ledger-behind-border)] bg-[color:var(--mobile-ledger-behind-bg)]' : 'border-[color:var(--mobile-ledger-progress-border)] bg-[color:var(--mobile-ledger-progress-bg)]'"
  >
    <span
      class="flex size-8 items-center justify-center rounded-lg"
      :class="offline ? 'text-[color:var(--mobile-ledger-behind-text)]' : 'text-[color:var(--mobile-ledger-progress-text)]'"
    >
      <UIcon :name="offline ? 'i-lucide-wifi-off' : 'i-lucide-triangle-alert'" class="size-[18px]" aria-hidden="true" />
    </span>
    <div>
      <p class="text-sm font-bold" :class="offline ? 'text-[color:var(--mobile-ledger-behind-text)]' : 'text-[color:var(--mobile-ledger-progress-text)]'">{{ title }}</p>
      <p class="mt-1 text-xs leading-5 opacity-80" :class="offline ? 'text-[color:var(--mobile-ledger-behind-text)]' : 'text-[color:var(--mobile-ledger-progress-text)]'">{{ message }}</p>
    </div>
    <slot />
  </div>
</template>
