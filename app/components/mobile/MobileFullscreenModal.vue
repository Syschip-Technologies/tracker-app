<script setup lang="ts">
const open = defineModel<boolean>('open', { default: false })

withDefaults(defineProps<{
  title?: string
  description?: string
  dismissible?: boolean
}>(), {
  dismissible: true
})
</script>

<template>
  <UModal
    v-model:open="open"
    fullscreen
    scrollable
    :title="title"
    :description="description"
    :dismissible="dismissible"
    :ui="{
      content: 'bg-[color:var(--ui-bg)]',
      header: 'pt-[max(1rem,var(--native-safe-area-top))]',
      body: 'px-4 pb-[max(1rem,var(--native-safe-area-bottom))]'
    }"
  >
    <slot name="trigger" />

    <template #body>
      <slot />
    </template>

    <template v-if="$slots.footer" #footer>
      <slot name="footer" />
    </template>
  </UModal>
</template>
