<script setup lang="ts">
const props = defineProps<{ label?: string }>()
</script>

<template>
  <span class="inline-flex items-center rounded-full border border-default/60 bg-default/50 px-2 py-0.5 text-xs text-default">
    <UIcon name="i-lucide-bolt" class="mr-1 h-3 w-3" />
    {{ props.label || 'Test Badge' }}
  </span>
  
</template>

