<script setup lang="ts">
defineProps<{
  label: string
  forId: string
  description?: string
}>()
</script>

<template>
  <div class="grid gap-[7px] border-b border-[var(--mobile-ledger-divider)] p-[13px] last:border-b-0">
    <label :for="forId" class="text-[13px] font-bold text-[var(--mobile-ledger-heading)]">{{ label }}</label>
    <slot />
    <span v-if="description" class="text-[11.5px] leading-[1.4] text-[var(--mobile-ledger-muted)]">{{ description }}</span>
  </div>
</template>
