<script setup lang="ts">
import type { SelectProps } from '@nuxt/ui'
import type { JournalFontSize } from '~~/lib/domain/userPreferences'
import { JOURNAL_FONT_SIZE_OPTIONS } from '~/utils/journalTypography'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  modelValue: JournalFontSize
  size?: 'sm' | 'md'
  content?: SelectProps['content']
  ui?: SelectProps['ui']
}>(), {
  size: 'md'
})

const emit = defineEmits<{
  'update:modelValue': [value: JournalFontSize]
}>()

const updateModelValue = (value: unknown) => emit('update:modelValue', value as JournalFontSize)

const sizerClass = computed(() => props.size === 'sm'
  ? 'ps-2.5 pe-8 text-xs'
  : 'ps-2.5 pe-9 text-sm')
</script>

<template>
  <span class="inline-grid w-fit max-w-full shrink-0">
    <span
      v-for="option in JOURNAL_FONT_SIZE_OPTIONS"
      :key="option.value"
      aria-hidden="true"
      class="pointer-events-none invisible col-start-1 row-start-1 whitespace-nowrap tabular-nums"
      :class="sizerClass"
    >{{ option.label }}</span>
    <USelect
      :model-value="props.modelValue"
      :items="JOURNAL_FONT_SIZE_OPTIONS"
      value-key="value"
      label-key="label"
      :size="props.size"
      :content="props.content"
      :ui="props.ui"
      class="col-start-1 row-start-1 w-full max-w-full"
      v-bind="$attrs"
      @update:model-value="updateModelValue"
    >
      <template #default>
        <span class="whitespace-nowrap tabular-nums">{{ props.modelValue }} px</span>
      </template>
    </USelect>
  </span>
</template>
