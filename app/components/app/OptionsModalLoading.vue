<template>
  <div
    class="options-modal-loading fixed inset-0 z-[300] grid place-items-center px-4 py-8"
    role="status"
    aria-live="polite"
    aria-label="Opening settings"
  >
    <div class="flex w-full max-w-64 flex-col items-center gap-3 rounded-md bg-elevated px-6 py-5 text-center shadow-md" aria-busy="true">
      <span class="options-modal-loading__spinner size-7 rounded-full border-2" aria-hidden="true" />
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

.options-modal-loading__spinner {
  border-color: color-mix(in srgb, var(--ui-primary) 22%, transparent);
  border-top-color: var(--ui-primary);
  animation: optionsModalLoadingSpin 0.72s linear infinite;
  will-change: transform;
}

@keyframes optionsModalLoadingSpin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .options-modal-loading__spinner {
    animation: none;
  }
}
</style>
