<!--
  Invariants:
  The label shares MobileSettingsControlRow title type (14px/600); `inline` puts the field right after the label (gap 12px, labels at least 3rem so stacked inline rows line up); slotted controls keep their own size (the iOS-only 16px text-entry floor in main.css stops focus zoom there).
-->
<script setup lang="ts">
defineProps<{
  label: string
  forId: string
  description?: string
  /** Label and field on one line, the field starting right after the label (short single-line fields). */
  inline?: boolean
}>()
</script>

<template>
  <div class="grid gap-2.5 border-b border-[var(--mobile-ledger-divider)] p-3.5 last:border-b-0" :class="{ 'grid-cols-[minmax(3rem,auto)_minmax(0,1fr)] items-center gap-x-3': inline }">
    <MobileSettingsLabelWithInfo>
      <label :for="forId" class="mobile-settings-label-with-info__text text-sm font-semibold leading-tight text-[var(--mobile-ledger-heading)]">
        <span>{{ label }}</span>
      </label>
      <MobileSettingsInfoButton v-if="description" plain :text="description" :label="`About ${label}`" />
    </MobileSettingsLabelWithInfo>
    <slot />
  </div>
</template>
