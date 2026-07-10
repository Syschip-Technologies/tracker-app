<script setup lang="ts">
withDefaults(defineProps<{
  title?: string
  description?: string
  padded?: boolean
}>(), {
  padded: true
})
</script>

<template>
  <section class="min-h-full" :class="padded ? 'mobile-page' : ''">
    <MobileHeaderRow
      v-if="title || description || $slots.actions || $slots.before"
      :title="title"
      :description="description"
    >
      <template v-if="$slots.before" #before>
        <slot name="before" />
      </template>
      <template v-if="$slots.actions" #actions>
        <slot name="actions" />
      </template>
    </MobileHeaderRow>
    <slot />
  </section>
</template>
