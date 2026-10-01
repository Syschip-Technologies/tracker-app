<template>
  <Transition name="web-auth-splash" appear>
    <div
      class="web-auth-splash-surface fixed inset-0 z-[500] grid min-h-dvh place-items-center overflow-hidden px-6 font-['Outfit',var(--font-display),sans-serif] text-[var(--auth-text)]"
      role="status"
      aria-label="Loading All My Days"
      aria-live="polite"
    >
      <div class="web-auth-splash-lockup flex flex-col items-center gap-5 text-center sm:flex-row sm:gap-6 sm:text-left">
        <Logo class="size-[4.75rem] shrink-0 rounded-[1.15rem] [filter:drop-shadow(0_14px_22px_rgb(15_23_42/0.14))]" />
        <span aria-hidden="true" class="hidden h-14 w-px bg-[var(--auth-border)] sm:block" />
        <div>
          <h1 class="font-display text-[2rem] font-bold leading-none tracking-[-0.03em] text-[var(--auth-text)] sm:text-[2.25rem]">
            All My Days
          </h1>
          <p class="mt-2 text-sm font-medium leading-relaxed text-[var(--auth-text-muted)] sm:text-[15px]">
            Build a joyful daily record in under 20 seconds
          </p>
        </div>
      </div>

      <UIcon
        name="i-lucide-circle-dashed"
        class="web-auth-splash-spinner absolute bottom-[clamp(2rem,9vh,5.5rem)] size-5 animate-spin text-[var(--auth-primary)] motion-reduce:animate-none"
        aria-hidden="true"
      />
    </div>
  </Transition>
</template>

<style scoped>
.web-auth-splash-surface {
  color-scheme: light;
  background:
    radial-gradient(ellipse 36rem 22rem at 50% 48%, color-mix(in srgb, var(--auth-primary) 10%, transparent), transparent 72%),
    var(--auth-canvas);
}

.web-auth-splash-lockup {
  animation: web-auth-lockup-arrive 420ms cubic-bezier(.22, 1, .36, 1) both;
}

.web-auth-splash-spinner {
  animation-duration: 900ms;
}

.web-auth-splash-enter-active,
.web-auth-splash-leave-active {
  transition: opacity 180ms ease-out;
}

.web-auth-splash-enter-from,
.web-auth-splash-leave-to {
  opacity: 0;
}

@keyframes web-auth-lockup-arrive {
  from { opacity: 0; transform: translateY(.5rem) scale(.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@media (prefers-reduced-motion: reduce) {
  .web-auth-splash-lockup {
    animation: none;
  }
}
</style>
