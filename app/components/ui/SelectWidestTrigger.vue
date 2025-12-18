<script setup lang="ts">
type UiLike = Record<string, any> | null | undefined

const props = defineProps<{
  modelValue: unknown
  ui: UiLike
  placeholder: string
  label: string
  sizerText: string
  extra?: string
}>()

const hasValue = computed(() => props.modelValue !== undefined && props.modelValue !== null && props.modelValue !== '')

const resolveUiClass = (ui: UiLike, key: 'value' | 'placeholder') => {
  const raw = (ui as any)?.[key]
  if (typeof raw === 'function') {
    try {
      return raw({})
    } catch {
      return ''
    }
  }
  return typeof raw === 'string' ? raw : ''
}

const valueClass = computed(() => resolveUiClass(props.ui, 'value'))
const placeholderClass = computed(() => resolveUiClass(props.ui, 'placeholder'))

const displayLabel = computed(() => (hasValue.value ? (props.label || props.placeholder) : props.placeholder))
const sizer = computed(() => props.sizerText || props.placeholder)
</script>

<template>
  <span class="inline-grid">
    <span
      class="col-start-1 row-start-1"
      :class="hasValue ? valueClass : placeholderClass"
    >
      {{ displayLabel }}
    </span>

    <span
      class="col-start-1 row-start-1 block invisible whitespace-pre h-0 overflow-hidden pointer-events-none"
      :class="valueClass"
      :style="{ paddingRight: extra }"
      aria-hidden="true"
    >
      {{ sizer }}
    </span>
  </span>
</template>
