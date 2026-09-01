<script setup lang="ts">
defineProps<{
  title: string
  description?: string
}>()
</script>

<template>
  <div class="mobile-settings-control-row-container border-b border-[var(--mobile-ledger-divider)] last:border-b-0">
    <div class="mobile-settings-control-row grid min-h-[62px] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5">
      <div class="min-w-0 flex-1">
        <p class="text-sm font-semibold leading-tight text-[var(--mobile-ledger-heading)]">{{ title }}</p>
        <p v-if="description" class="mt-0.5 max-w-[30ch] text-xs leading-[1.35] text-[var(--mobile-ledger-muted)]">{{ description }}</p>
      </div>
      <div class="mobile-settings-control-row__control flex min-w-0 items-center justify-end">
        <slot />
      </div>
    </div>
  </div>
</template>

<style scoped>
.mobile-settings-control-row-container { container-type: inline-size; }
@container (max-width: 21rem) {
  .mobile-settings-control-row { grid-template-columns: minmax(0, 1fr); align-items: stretch; }
  .mobile-settings-control-row__control { width: 100%; justify-content: flex-start; }
}
</style>
