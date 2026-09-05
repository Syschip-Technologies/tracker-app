<script setup lang="ts">
defineProps<{
  label: string
  forId: string
  description?: string
}>()
</script>

<template>
  <div class="grid gap-2.5 border-b border-[var(--mobile-ledger-divider)] p-3.5 last:border-b-0">
    <div class="mobile-settings-label-with-info">
      <label :for="forId" class="mobile-settings-label-with-info__text text-sm font-bold leading-tight text-[var(--mobile-ledger-heading)]">
        {{ label }}
      </label>
      <MobileSettingsInfoButton v-if="description" plain :text="description" :label="`About ${label}`" />
    </div>
    <slot />
  </div>
</template>
