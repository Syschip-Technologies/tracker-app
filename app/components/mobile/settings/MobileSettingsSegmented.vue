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
  <div class="mobile-settings-segmented" role="radiogroup" :aria-label="ariaLabel">
    <UButton
      v-for="item in items"
      :key="item.value"
      type="button"
      color="neutral"
      :variant="modelValue === item.value ? 'solid' : 'ghost'"
      size="xs"
      :aria-checked="modelValue === item.value"
      role="radio"
      :class="{ 'mobile-settings-segment-active': modelValue === item.value }"
      @click="emit('update:modelValue', item.value)"
    >
      {{ item.label }}
    </UButton>
  </div>
</template>
