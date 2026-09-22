<script setup lang="ts">
const emit = defineEmits<{
  dismiss: [];
}>();
</script>

<template>
  <div
    class="options-modal-loading fixed inset-0 z-[300] grid cursor-pointer place-items-center p-4"
    role="status"
    aria-live="polite"
    aria-label="Opening settings"
    @click.self="emit('dismiss')"
  >
    <div
      class="flex cursor-default items-center gap-3 rounded-md border border-default/70 bg-elevated px-4 py-3 text-sm text-default shadow-lg"
      aria-busy="true"
      @click.stop
    >
      <UIcon
        name="i-lucide-circle-dashed"
        class="size-5 shrink-0 animate-spin text-primary motion-reduce:animate-none"
        aria-hidden="true"
      />
      <span class="font-display font-semibold text-highlighted">Opening settings…</span>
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
