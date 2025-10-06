<script setup lang="ts">
import { ref, computed } from 'vue';
import { useTextWidth } from '~/composables/useTextWidth';

const props = defineProps<{
  cardId: number;
  modelValue: string;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: string];
}>();

const text = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value)
});

// Use the text width composable to calculate dynamic width
const { width } = useTextWidth({
  text,
  fontSize: '14px',
  fontFamily: 'Outfit, sans-serif',
  lineHeight: 1.5,
  padding: 32,
  emptyWidth: 80,
  baseWidth: 160,
  maxLines: 3,
  maxWidth: 600
});

const isHovered = ref(false);

const cardStyle = computed(() => ({
  width: `${width.value}px`
}));
</script>

<template>
  <div
    :style="{
      ...cardStyle,
      borderColor: isHovered ? 'rgb(var(--ui-primary) / 0.6)' : 'rgb(var(--ui-border) / 0.6)',
      backgroundColor: 'rgb(var(--ui-bg) / 0.5)',
      minHeight: '100px'
    }"
    class="border-2 p-3"
    style="border-radius: var(--ui-radius)"
    @mouseenter="isHovered = true"
    @mouseleave="isHovered = false"
  >
    <!-- Card header with ID -->
    <div class="flex items-center justify-between mb-2 text-xs" style="color: var(--ui-text-muted);">
      <span class="font-mono">#{{ cardId }}</span>
      <span class="font-mono opacity-60">{{ Math.round(width) }}px</span>
    </div>
    
    <!-- Editable text input -->
    <textarea
      v-model="text"
      class="w-full resize-none bg-transparent text-sm outline-none overflow-hidden"
      :style="{
        height: '63px',
        lineHeight: '1.5',
        fontFamily: 'Outfit, sans-serif',
        color: 'var(--ui-text)'
      }"
      :placeholder="text ? '' : 'Type here...'"
    />
  </div>
</template>