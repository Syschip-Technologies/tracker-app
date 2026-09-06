<script setup lang="ts">
withDefaults(defineProps<{
  title?: string
  description?: string
}>(), {
  title: 'Permission needed',
  description: 'Enable this permission in system settings to continue.'
})
</script>

<template>
  <div class="mobile-state grid gap-3 rounded-[var(--mobile-surface-radius)] border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] px-[18px] py-[17px] shadow-[var(--mobile-ledger-shadow)]">
    <div class="flex items-center gap-2">
      <span class="flex size-8 items-center justify-center rounded-lg bg-warning/10 text-warning">
        <UIcon name="i-lucide-lock-keyhole" class="size-[18px]" aria-hidden="true" />
      </span>
      <p class="text-sm font-bold text-[color:var(--mobile-ledger-heading)]">{{ title }}</p>
    </div>
    <p class="text-xs leading-5 text-[color:var(--mobile-ledger-muted)]">{{ description }}</p>
    <slot />
  </div>
</template>
