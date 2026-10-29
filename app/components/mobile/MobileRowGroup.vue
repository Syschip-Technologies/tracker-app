<script setup lang="ts">
withDefaults(defineProps<{
  label?: string
  separated?: boolean
}>(), {
  separated: true
})
</script>

<template>
  <section :class="separated ? 'space-y-1.5' : ''">
    <p v-if="label" class="mobile-section-label">{{ label }}</p>
    <div class="mobile-group">
      <slot />
    </div>
  </section>
</template>
