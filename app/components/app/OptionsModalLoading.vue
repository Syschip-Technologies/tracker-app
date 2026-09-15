<template>
  <div
    class="options-modal-loading fixed inset-0 z-[300] grid place-items-center px-4 py-8"
    role="status"
    aria-live="polite"
    aria-label="Opening settings"
  >
    <section
      class="relative flex h-[70dvh] max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-lg bg-[color:var(--ui-card-bg)]"
      aria-busy="true"
    >
      <div class="h-1 w-full overflow-hidden bg-[color:color-mix(in_srgb,var(--ui-primary)_16%,var(--ui-bg-muted))]" aria-hidden="true">
        <span class="options-modal-loading__progress block h-full w-[38%] bg-primary" />
      </div>

      <header class="flex min-h-16 items-center justify-between border-b border-default px-5">
        <h2 class="font-display text-xl font-semibold text-highlighted">Settings</h2>
        <span class="text-sm text-muted">Opening…</span>
      </header>

      <div class="flex min-h-0 flex-1" aria-hidden="true">
        <aside class="hidden w-44 shrink-0 space-y-3 border-r border-default px-5 py-6 sm:block">
          <USkeleton class="h-7 w-24 rounded-md" />
          <USkeleton class="h-7 w-20 rounded-md" />
          <USkeleton class="h-7 w-28 rounded-md" />
          <div class="pt-4">
            <USkeleton class="h-3 w-12 rounded-sm" />
          </div>
          <USkeleton class="ml-3 h-7 w-20 rounded-md" />
          <USkeleton class="ml-3 h-7 w-16 rounded-md" />
          <USkeleton class="ml-3 h-7 w-24 rounded-md" />
        </aside>

        <div class="min-w-0 flex-1 space-y-6 px-8 py-7">
          <div v-for="index in 5" :key="index" class="grid items-center gap-2 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-5">
            <USkeleton class="h-4 w-24 rounded-sm" />
            <USkeleton class="h-9 w-full max-w-64 rounded-md" />
          </div>
        </div>
      </div>
    </section>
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
