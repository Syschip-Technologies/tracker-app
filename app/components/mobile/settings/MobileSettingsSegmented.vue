<script setup lang="ts">
type SegmentValue = string | number

defineProps<{
  modelValue: SegmentValue
  items: Array<{ label: string; value: SegmentValue }>
  ariaLabel: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: SegmentValue]
}>()
</script>

<template>
  <div class="inline-flex min-h-8 items-stretch gap-0.5 rounded-[9px] border border-[var(--mobile-ledger-border)] bg-[color-mix(in_srgb,var(--mobile-ledger-field)_82%,transparent)] p-[3px]" role="radiogroup" :aria-label="ariaLabel">
    <UButton
      v-for="item in items"
      :key="item.value"
      type="button"
      color="neutral"
      variant="ghost"
      size="xs"
      :aria-checked="modelValue === item.value"
      role="radio"
      class="min-h-[26px] rounded-md px-[9px] text-[10.5px] max-[370px]:px-[7px]"
      :class="modelValue === item.value
        ? '!bg-[color:var(--mobile-settings-segment-selected-bg)] !text-[color:var(--mobile-settings-segment-selected-text)] ring-1 ring-inset ring-[color:var(--mobile-settings-segment-selected-border)] shadow-[var(--mobile-settings-segment-selected-shadow)] hover:!bg-[color:var(--mobile-settings-segment-selected-bg)]'
        : 'text-[color:var(--mobile-ledger-muted)]'"
      @click="emit('update:modelValue', item.value)"
    >
      {{ item.label }}
    </UButton>
  </div>
</template>
