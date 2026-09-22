<script setup lang="ts">
defineOptions({ inheritAttrs: false });

defineProps<{ open: boolean; embedded?: boolean }>();
const emit = defineEmits<{ 'update:open': [value: boolean] }>();
</script>

<template>
  <slot v-if="embedded" name="body" />
  <UModal v-else v-bind="$attrs" :open="open" @update:open="emit('update:open', $event)">
    <template #body><slot name="body" /></template>
  </UModal>
</template>
