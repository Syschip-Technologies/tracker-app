<script setup lang="ts">
const emit = defineEmits<{
  dismiss: [];
}>();
</script>

<template>
  <div
    class="options-modal-loading fixed inset-0 z-[300] grid place-items-center px-4 py-8 cursor-pointer"
    role="status"
    aria-live="polite"
    aria-label="Opening settings"
    @click.self="emit('dismiss')"
  >
    <div
      class="flex w-full max-w-64 flex-col items-center gap-3 rounded-md bg-elevated px-6 py-5 text-center shadow-md cursor-default"
      aria-busy="true"
      @click.stop
    >
      <UIcon name="i-lucide-circle-dashed" class="size-7 animate-spin text-primary" aria-hidden="true" />
      <p class="font-display text-sm font-semibold text-highlighted">Opening settings…</p>
    </div>
  </div>
</template>

<style scoped>
.options-modal-loading {
  background: var(--app-modal-overlay-bg);
  backdrop-filter: blur(var(--app-modal-overlay-blur));
  -webkit-backdrop-filter: blur(var(--app-modal-overlay-blur));
}
</style>
