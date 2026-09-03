<script setup lang="ts">
defineProps<{
  text: string
  label?: string
}>()

const open = ref(false)
</script>

<template>
  <span class="inline-flex shrink-0">
    <UTooltip
      v-model:open="open"
      :text="text"
      :content="{ side: 'top', align: 'end', sideOffset: 8, collisionPadding: 12 }"
      :ui="{ content: 'h-auto max-w-[calc(100vw-2rem)] whitespace-normal px-3 py-2 text-center text-xs leading-relaxed sm:max-w-72' }"
    >
      <UButton
        type="button"
        color="neutral"
        variant="ghost"
        size="xs"
        square
        icon="i-lucide-info"
        class="mobile-icon-button mobile-icon-button--compact shrink-0"
        :aria-label="label || `More information: ${text}`"
        :aria-expanded="open"
        @click.stop="open = !open"
      />
    </UTooltip>
  </span>
</template>
