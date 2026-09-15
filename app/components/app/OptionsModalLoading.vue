<template>
  <div
    class="options-modal-loading fixed inset-0 z-[300] grid place-items-center px-4 py-8"
    role="status"
    aria-live="polite"
    aria-label="Opening settings"
  >
    <div class="flex w-full max-w-64 flex-col items-center gap-3 rounded-md bg-elevated px-6 py-5 text-center shadow-md" aria-busy="true">
      <Logo class="size-9" aria-hidden="true" />
      <p class="font-display text-sm font-semibold text-highlighted">Opening settings…</p>
      <div class="h-1 w-full overflow-hidden rounded-full bg-[color:color-mix(in_srgb,var(--ui-primary)_16%,var(--ui-bg-muted))]" aria-hidden="true">
        <span class="options-modal-loading__progress block h-full w-[38%] rounded-full bg-primary" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.options-modal-loading {
  background: var(--app-modal-overlay-bg);
  backdrop-filter: blur(var(--app-modal-overlay-blur));
  -webkit-backdrop-filter: blur(var(--app-modal-overlay-blur));
}

.options-modal-loading__progress {
  animation: optionsModalLoadingProgress 1.15s cubic-bezier(0.4, 0, 0.2, 1) infinite;
  will-change: transform;
}

@keyframes optionsModalLoadingProgress {
  from { transform: translateX(-105%); }
  to { transform: translateX(265%); }
}

@media (prefers-reduced-motion: reduce) {
  .options-modal-loading__progress {
    width: 100%;
    animation: none;
    opacity: 0.72;
    transform: none;
  }
}
</style>
