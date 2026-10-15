<!--
  Invariants:
  The label shares MobileSettingsControlRow title type (`text-sm`/600); slotted inputs, textareas and selects keep the 16px mobile minimum so iOS never zooms.
-->
<script setup lang="ts">
defineProps<{
  label: string
  forId: string
  description?: string
}>()
</script>

<template>
  <div class="grid gap-2.5 border-b border-[var(--mobile-ledger-divider)] p-3.5 last:border-b-0 [&_:is(input,textarea,select)]:text-base">
    <MobileSettingsLabelWithInfo>
      <label :for="forId" class="mobile-settings-label-with-info__text text-sm font-semibold leading-tight text-[var(--mobile-ledger-heading)]">
        <span>{{ label }}</span>
      </label>
      <MobileSettingsInfoButton v-if="description" plain :text="description" :label="`About ${label}`" />
    </MobileSettingsLabelWithInfo>
    <slot />
  </div>
</template>
