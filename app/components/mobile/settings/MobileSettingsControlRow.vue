<script setup lang="ts">
defineProps<{
  title: string
  detail?: string
  description?: string
}>()
</script>

<template>
  <div class="mobile-settings-control-row-container border-b border-[var(--mobile-ledger-divider)] last:border-b-0">
    <div class="mobile-settings-control-row grid min-h-[62px] grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2.5 gap-y-2 px-3.5 py-3">
      <div class="mobile-settings-control-row__label min-w-0 flex-1">
        <p class="text-sm font-semibold leading-tight text-[var(--mobile-ledger-heading)]">{{ title }}</p>
        <p v-if="detail" class="mt-1 text-xs leading-snug text-[var(--mobile-ledger-muted)]">{{ detail }}</p>
      </div>
      <div class="mobile-settings-control-row__control flex min-w-0 items-center justify-end">
        <slot />
      </div>
      <MobileSettingsInfoButton
        v-if="description"
        class="mobile-settings-control-row__info"
        :text="description"
        :label="`About ${title}`"
      />
    </div>
  </div>
</template>

<style scoped>
.mobile-settings-control-row-container { container-type: inline-size; }
@container (max-width: 17.5rem) {
  .mobile-settings-control-row { grid-template-columns: minmax(0, 1fr) auto; }
  .mobile-settings-control-row__label { grid-column: 1 / -1; }
  .mobile-settings-control-row__control { grid-column: 1; grid-row: 2; width: 100%; justify-content: flex-start; }
  .mobile-settings-control-row__info { grid-column: 2; grid-row: 2; }
}
</style>
