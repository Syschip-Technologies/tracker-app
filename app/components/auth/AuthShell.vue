<!--
  Invariants:
  Auth is always dark (owner, 2026-11-02), on a brand-blue canvas behind darker slate cards, one style on web and phone (owner, 2026-11-27): pins color-scheme dark (dark form controls) and, on iOS, the dark keyboard (restored to default on unmount) and remaps Nuxt UI tokens; pages also force colorMode 'dark'. On native it sets light status-bar content on mount and restores the app theme's on unmount. Every auth page opens with the same brand (Logo + BrandWordmark in light ink, never BrandLockup); supporting pages put their back action, title and description in the card header (AuthCard), never in a separate top bar. Between auth pages a view transition keeps the brand still and morphs the card (one position for every page, so nothing jumps).
  Outfit throughout, low color load, one clear primary action, shared semantic action/error/success styling on every auth route.
  Phone: one-step tighter type, spacing, brand and action height than tablet/desktop, but inputs stay 16px (smaller triggers iOS focus zoom) and touch targets stay at least 44px; logo/title block starts near the top safe area.
  Elsewhere: full-viewport splash is AuthSplash (one loading screen for web and native: launch, session check, login → app); password requirements stay quiet until a failed Create account, then remain until valid (login.vue).
-->
<script setup lang="ts">
// `title` names the page for assistive tech (the visible heading is the brand, or the card's own title).
const props = withDefaults(defineProps<{
  title?: string
}>(), {
  title: ''
})
const native = useNativeCapabilities()

onMounted(async () => {
  if (!isCapacitorNativeRuntime()) return
  await native.setStatusBarStyleForSurface('dark')
  await native.setKeyboardStyle('dark')
})

onBeforeUnmount(() => {
  if (!isCapacitorNativeRuntime()) return
  void native.configureStatusBar()
  void native.setKeyboardStyle('default')
})
</script>

<template>
  <div class="auth-surface native-safe-area-inset flex min-h-dvh flex-col overflow-x-hidden bg-[var(--auth-canvas)] font-['Outfit',var(--font-display),sans-serif] text-[var(--auth-text)]">
    <main class="mx-auto flex min-h-full w-[min(100%,27rem)] flex-1 flex-col justify-start px-4 pb-[max(1.5rem,var(--native-safe-area-bottom))] pt-[clamp(1.5rem,6vh,3.5rem)] sm:px-[1.125rem] sm:pt-[clamp(2.5rem,8vh,6rem)] [@media(max-height:680px)]:pt-4">
      <h1 v-if="props.title" class="sr-only">{{ props.title }}</h1>
      <div class="mb-5 flex justify-center sm:mb-6 [@media(max-height:680px)]:mb-4">
        <span class="auth-brand inline-flex items-center justify-center gap-4 text-[var(--auth-text)] sm:gap-5" role="img" aria-label="All My Days">
          <Logo class="h-9 sm:h-11" />
          <BrandWordmark class="h-5 sm:h-6" />
        </span>
      </div>

      <slot />
    </main>
  </div>
</template>

<style scoped>
.auth-brand {
  view-transition-name: auth-brand;
}

/* The brand-blue canvas: a deep-blue gradient with an accent glow at the top; fixed so it stays put while forms
   scroll. The cards stay darker slate, so they read clearly against it. */
.auth-surface {
  color-scheme: dark;
  background-image:
    radial-gradient(70% 45% at 50% -8%, rgb(59 130 246 / 0.28), transparent 70%),
    linear-gradient(180deg, var(--auth-canvas-top), var(--auth-canvas) 45%, var(--auth-canvas-bottom));
  background-attachment: fixed;
  --login-auth-divider: var(--auth-border);
  --ui-bg: var(--auth-canvas);
  --ui-bg-muted: var(--auth-surface-muted);
  --ui-bg-elevated: var(--auth-surface);
  --ui-border: var(--auth-border);
  --ui-text: var(--auth-text);
  --ui-text-muted: var(--auth-text-muted);
  --ui-text-toned: var(--auth-text-muted);
  --ui-text-highlighted: var(--auth-text);
  --ui-card-bg: var(--auth-surface);
  --ui-card-border: var(--auth-border);
  --ui-primary: var(--auth-primary);
  --ui-primary-foreground: var(--auth-primary-text);
}

.auth-surface :deep(input::placeholder),
.auth-surface :deep(textarea::placeholder) {
  color: var(--auth-placeholder);
  font-size: 0.875rem;
  opacity: 1;
}

@media (max-width: 639px) {
  .auth-surface :deep(.text-xl) {
    font-size: 1.125rem;
    line-height: 1.75rem;
  }

  .auth-surface :deep(.text-lg) {
    font-size: 1rem;
    line-height: 1.5rem;
  }

  .auth-surface :deep(.text-base) {
    font-size: 0.875rem;
    line-height: 1.25rem;
  }

  .auth-surface :deep(.text-sm) {
    font-size: 0.8125rem;
    line-height: 1.125rem;
  }

  .auth-surface :deep(button.text-sm) {
    font-size: 0.875rem;
    line-height: 1.25rem;
  }

  /* Inputs stay at 16px: smaller text makes iOS zoom the page on focus. */
  .auth-surface :deep(input) {
    font-size: 1rem;
    line-height: 1.5rem;
  }
}

</style>
