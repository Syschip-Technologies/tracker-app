<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ status: string }>();

const indicator = computed(() => {
  switch (props.status) {
    case 'Saved':
      return { label: 'Saved', dot: 'bg-success-500' };
    case 'Saving…':
      return { label: 'Saving…', dot: 'bg-warning-500' };
    case 'Error saving':
      return { label: 'Error saving', dot: 'bg-error-500' };
    default:
      return { label: props.status, dot: 'bg-warning-500' };
  }
});
</script>

<template>
  <div class="inline-flex min-w-[130px] items-center justify-end">
    <UBadge
      color="neutral"
      variant="soft"
      size="md"
      :ui="{
        base: 'inline-flex items-center gap-1.5',
        rounded: 'rounded-full',
        font: 'font-medium',
        padding: 'px-3 py-1'
      }"
    >
      <span :class="['h-2 w-2 rounded-full', indicator.dot]" />
      <span>{{ indicator.label }}</span>
    </UBadge>
  </div>
</template>
