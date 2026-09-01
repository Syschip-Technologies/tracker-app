<script setup lang="ts">
defineProps<{
  label?: string
}>()
</script>

<template>
  <section class="overflow-hidden rounded-[var(--mobile-surface-radius)] border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]">
    <div v-if="label || $slots.actions" class="flex min-h-12 items-center justify-between gap-3 px-3.5 py-3">
      <p v-if="label" class="text-[15px] font-semibold text-highlighted">{{ label }}</p>
      <slot name="actions" />
    </div>
    <div class="mobile-media-strip flex gap-2 overflow-x-auto border-t border-[color:var(--ui-border)] px-[14px] py-[10px]">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.mobile-media-strip {
  scrollbar-width: none;
}

.mobile-media-strip::-webkit-scrollbar {
  display: none;
}
</style>
