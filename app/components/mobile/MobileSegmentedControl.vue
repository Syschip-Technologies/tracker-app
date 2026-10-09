<!--
  Invariants:
  Shared mobile choice/tab control; callers pass aria-label, which falls through to the root. ARIA follows `kind`: tablist/tab + aria-selected, or radiogroup/radio + aria-checked.
  Quiet inset rail with a stable filled selected segment; full-width use has equal tracks and selection never changes geometry. Reuse for settings choices and content tabs; Today habit-status filters keep their own control.
  Info segments select via the wrapper's click.self and the info button stops propagation, so tapping info never changes selection; its tooltip (z-90) clears default/raised fullscreen layers but not the billing layer.
-->
<script setup lang="ts" generic="T extends string | number">
type SegmentedItem = {
  label: string
  value: T
  icon?: string
  info?: string
}

const props = withDefaults(defineProps<{
  modelValue: T
  items: ReadonlyArray<SegmentedItem>
  block?: boolean
  compact?: boolean
  kind?: 'choice' | 'tabs'
}>(), {
  block: false,
  compact: false,
  kind: 'choice'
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
    'rounded-md transition-[background-color,color,box-shadow] duration-200 motion-reduce:transition-none',
    props.block
      ? 'min-h-9 min-w-0 flex-1 justify-center whitespace-normal px-2.5 py-2 text-center leading-snug'
      : 'min-h-8 min-w-0 whitespace-normal px-2.5 py-1.5 text-center text-[11px] leading-tight',
    selected
      ? 'bg-[var(--mobile-segmented-selected-bg)] text-[var(--mobile-segmented-selected-text)] shadow-xs hover:!bg-[var(--mobile-segmented-selected-bg)] active:!bg-[var(--mobile-segmented-selected-bg)]'
      : '!bg-transparent text-[color:var(--mobile-ledger-muted)] hover:!bg-[color-mix(in_srgb,var(--ui-primary)_8%,transparent)]'
  ]
}

function segmentButtonSize() {
  if (!props.block) return 'xs'
  return props.compact ? 'xs' : 'sm'
}

function itemRole() {
  return props.kind === 'tabs' ? 'tab' : 'radio'
}
</script>

<template>
  <div
    class="max-w-full items-stretch gap-0.5 overflow-hidden rounded-lg bg-[var(--mobile-segmented-bg)] p-1"
    :class="[
      props.block ? 'grid min-h-11 w-full' : 'flex min-h-10 w-fit',
      props.compact ? 'mobile-segmented-control--compact' : ''
    ]"
    :style="equalTrackStyle"
    :role="props.kind === 'tabs' ? 'tablist' : 'radiogroup'"
  >
    <template v-for="item in props.items" :key="item.value">
      <div
        v-if="item.info"
        class="relative flex min-w-0 items-stretch"
        :class="props.block ? 'min-h-9 w-full' : 'min-h-8'"
      >
        <div
          :class="[segmentButtonClass(item.value), 'flex w-full cursor-pointer items-center justify-center gap-1 !px-2']"
          @click.self="emit('update:modelValue', item.value)"
        >
          <UButton
            type="button"
            color="neutral"
            variant="ghost"
            :size="segmentButtonSize()"
            :aria-checked="props.kind === 'choice' ? isSelected(item.value) : undefined"
            :aria-selected="props.kind === 'tabs' ? isSelected(item.value) : undefined"
            :role="itemRole()"
            class="min-h-9 min-w-0 !bg-transparent !px-0 !text-[inherit] hover:!bg-transparent active:!bg-transparent"
            @click="emit('update:modelValue', item.value)"
          >
            <span class="flex min-w-0 items-center justify-center gap-1.5 leading-none">
              <slot name="leading" :item="item" :selected="isSelected(item.value)">
                <UIcon v-if="item.icon" :name="item.icon" class="size-4 shrink-0" aria-hidden="true" />
              </slot>
              <span class="min-w-0 leading-none"><slot name="label" :item="item" :selected="isSelected(item.value)">{{ item.label }}</slot></span>
            </span>
          </UButton>
          <MobileSettingsInfoButton
            :text="item.info"
            :label="`About ${item.label.toLowerCase()}`"
            :selected="isSelected(item.value)"
            plain
          />
        </div>
      </div>
      <UButton
        v-else
        type="button"
        :color="isSelected(item.value) ? 'primary' : 'neutral'"
        :variant="isSelected(item.value) ? 'solid' : 'ghost'"
        :size="segmentButtonSize()"
        :aria-checked="props.kind === 'choice' ? isSelected(item.value) : undefined"
        :aria-selected="props.kind === 'tabs' ? isSelected(item.value) : undefined"
        :role="itemRole()"
        :class="[segmentButtonClass(item.value), props.block ? 'w-full' : '']"
        @click="emit('update:modelValue', item.value)"
      >
        <span class="flex min-w-0 items-center justify-center gap-1.5 leading-none">
          <slot name="leading" :item="item" :selected="isSelected(item.value)">
            <UIcon v-if="item.icon" :name="item.icon" class="size-4 shrink-0" aria-hidden="true" />
          </slot>
          <span class="min-w-0 leading-none"><slot name="label" :item="item" :selected="isSelected(item.value)">{{ item.label }}</slot></span>
        </span>
      </UButton>
    </template>
  </div>
</template>

<style scoped>
.mobile-segmented-control--compact :deep([data-slot="base"]) {
  font-size: 11px !important;
  line-height: 1.3;
}
</style>
