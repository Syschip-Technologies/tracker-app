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
  <div class="inline-flex min-h-8 items-stretch gap-0.5 overflow-hidden rounded-[9px] bg-[var(--mobile-segmented-bg)]" role="radiogroup" :aria-label="ariaLabel">
    <UButton
      v-for="item in items"
      :key="item.value"
      type="button"
      color="neutral"
      variant="ghost"
      size="xs"
      :aria-checked="modelValue === item.value"
      role="radio"
      class="min-h-8 rounded-none px-[9px] text-[10.5px] max-[370px]:px-[7px]"
      :class="modelValue === item.value
        ? '!bg-[var(--mobile-segmented-selected-bg)] !text-[var(--mobile-segmented-selected-text)] hover:!bg-[var(--mobile-segmented-selected-bg)] active:!bg-[var(--mobile-segmented-selected-bg)]'
        : '!bg-transparent text-[color:var(--mobile-ledger-muted)] hover:!bg-[color-mix(in_srgb,var(--ui-primary)_8%,transparent)]'"
      @click="emit('update:modelValue', item.value)"
    >
      {{ item.label }}
    </UButton>
  </div>
</template>
