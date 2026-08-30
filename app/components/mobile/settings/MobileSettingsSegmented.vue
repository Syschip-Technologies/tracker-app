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
      :variant="modelValue === item.value ? 'solid' : 'ghost'"
      size="xs"
      :aria-checked="modelValue === item.value"
      role="radio"
      class="min-h-[26px] rounded-md px-[9px] text-[10.5px] text-[var(--mobile-ledger-muted)] max-[370px]:px-[7px]"
      :ui="modelValue === item.value ? { base: 'bg-[var(--ui-primary)] text-[var(--ui-primary-foreground)] shadow-[0_2px_7px_color-mix(in_srgb,var(--ui-primary)_22%,transparent)]' } : undefined"
      @click="emit('update:modelValue', item.value)"
    >
      {{ item.label }}
    </UButton>
  </div>
</template>
