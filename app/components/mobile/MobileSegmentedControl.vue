<script setup lang="ts" generic="T extends string | number">
const props = withDefaults(defineProps<{
  modelValue: T
  items: Array<{ label: string; value: T }>
  ariaLabel: string
  block?: boolean
}>(), {
  block: false
})

const emit = defineEmits<{
  'update:modelValue': [value: T]
}>()
</script>

<template>
  <div
    class="flex max-w-full items-stretch gap-0.5 overflow-hidden rounded-[9px] bg-[var(--mobile-segmented-bg)]"
    :class="props.block ? 'min-h-10 w-full' : 'min-h-8 w-fit'"
    role="radiogroup"
    :aria-label="props.ariaLabel"
  >
    <UButton
      v-for="item in props.items"
      :key="item.value"
      type="button"
      color="neutral"
      variant="ghost"
      :size="props.block ? 'sm' : 'xs'"
      :aria-checked="props.modelValue === item.value"
      role="radio"
      class="rounded-none"
      :class="[
        props.block ? 'min-h-10 min-w-0 flex-1 justify-center whitespace-normal px-3 py-2 text-center text-xs leading-tight' : 'min-h-8 min-w-0 whitespace-normal px-2 py-1.5 text-center text-[11px] leading-tight',
        props.modelValue === item.value
          ? '!bg-[var(--mobile-segmented-selected-bg)] !text-[var(--mobile-segmented-selected-text)] hover:!bg-[var(--mobile-segmented-selected-bg)] active:!bg-[var(--mobile-segmented-selected-bg)]'
          : '!bg-transparent text-[color:var(--mobile-ledger-muted)] hover:!bg-[color-mix(in_srgb,var(--ui-primary)_8%,transparent)]'
      ]"
      @click="emit('update:modelValue', item.value)"
    >
      {{ item.label }}
    </UButton>
  </div>
</template>
