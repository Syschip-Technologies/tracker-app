<script setup lang="ts">
withDefaults(defineProps<{
  bodyClass?: string
}>(), {
  bodyClass: ''
})
</script>

<template>
  <UCard
    class="overflow-hidden !rounded-[1.25rem] !border !border-[var(--auth-border)] !bg-[var(--auth-surface)] !shadow-[var(--auth-card-shadow)]"
    :ui="{ body: `p-[1.125rem] ${bodyClass}` }"
  >
    <slot />
  </UCard>
</template>
