<script setup lang="ts" generic="T extends string | number">
const props = withDefaults(defineProps<{
  modelValue: T
  items: Array<{ label: string; value: T; info?: string }>
  ariaLabel: string
  block?: boolean
}>(), {
  block: false
})

const emit = defineEmits<{
  'update:modelValue': [value: T]
}>()

const equalTrackStyle = computed(() => props.block
  ? { gridTemplateColumns: `repeat(${props.items.length}, minmax(0, 1fr))` }
  : undefined)

function isSelected(value: T) {
  return props.modelValue === value
}

function segmentButtonClass(value: T) {
  const selected = isSelected(value)
  return [
    'rounded-none',
    props.block
      ? 'min-h-10 min-w-0 flex-1 justify-center whitespace-normal px-3 py-2 text-center text-xs leading-tight'
      : 'min-h-8 min-w-0 whitespace-normal px-2 py-1.5 text-center text-[11px] leading-tight',
    selected
      ? 'hover:!bg-[var(--ui-primary)] active:!bg-[var(--ui-primary)]'
      : '!bg-transparent text-[color:var(--mobile-ledger-muted)] hover:!bg-[color-mix(in_srgb,var(--ui-primary)_8%,transparent)]'
  ]
}
</script>

<template>
  <div
    class="max-w-full items-stretch gap-0.5 overflow-hidden rounded-[9px] bg-[var(--mobile-segmented-bg)]"
    :class="props.block ? 'grid min-h-10 w-full' : 'flex min-h-8 w-fit'"
    :style="equalTrackStyle"
    role="radiogroup"
    :aria-label="props.ariaLabel"
  >
    <template v-for="item in props.items" :key="item.value">
      <div
        v-if="item.info"
        class="relative flex min-w-0 items-stretch"
        :class="props.block ? 'min-h-10 w-full' : 'min-h-8'"
      >
        <UButton
          type="button"
          :color="isSelected(item.value) ? 'primary' : 'neutral'"
          :variant="isSelected(item.value) ? 'solid' : 'ghost'"
          :size="props.block ? 'sm' : 'xs'"
          :aria-checked="isSelected(item.value)"
          role="radio"
          :class="[segmentButtonClass(item.value), 'w-full !px-9']"
          @click="emit('update:modelValue', item.value)"
        >
          {{ item.label }}
        </UButton>
        <span
          class="absolute right-1 top-1/2 z-10 flex -translate-y-1/2 items-center"
          @pointerdown.stop
          @click.stop
        >
          <MobileSettingsInfoButton
            :text="item.info"
            :label="`About ${item.label.toLowerCase()}`"
            :selected="isSelected(item.value)"
            plain
          />
        </span>
      </div>
      <UButton
        v-else
        type="button"
        :color="isSelected(item.value) ? 'primary' : 'neutral'"
        :variant="isSelected(item.value) ? 'solid' : 'ghost'"
        :size="props.block ? 'sm' : 'xs'"
        :aria-checked="isSelected(item.value)"
        role="radio"
        :class="[segmentButtonClass(item.value), props.block ? 'w-full' : '']"
        @click="emit('update:modelValue', item.value)"
      >
        {{ item.label }}
      </UButton>
    </template>
  </div>
</template>
