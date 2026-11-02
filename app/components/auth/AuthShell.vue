<!--
  Invariants:
  Auth is always dark (owner, 2026-11-02), on the public site's palette: pins color-scheme dark (dark form controls) and, on iOS, the dark keyboard (restored to default on unmount) and remaps Nuxt UI tokens; pages also force colorMode 'dark'. On native it sets light status-bar content on mount and restores the app theme's on unmount. The brand is Logo + BrandWordmark (light ink), never BrandLockup.
  Outfit throughout, low color load, one clear primary action, shared semantic action/error/success styling on every auth route.
  Phone: one-step tighter type than tablet/desktop, but inputs stay 16px (smaller triggers iOS focus zoom); logo/title block starts near the top safe area.
  Elsewhere: full-viewport splash is AuthSplash (one loading screen for web and native: launch, session check, login → app); password requirements stay quiet until a failed Create account, then remain until valid (login.vue).
-->
<script setup lang="ts">
const props = withDefaults(defineProps<{
  title: string
  description?: string
  backLabel?: string
  showBrand?: boolean
  compact?: boolean
}>(), {
  description: '',
  backLabel: '',
  showBrand: true,
  compact: false
})

const emit = defineEmits<{
  back: []
}>()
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
    <header v-if="props.backLabel" class="mx-auto flex min-h-14 w-[min(100%,30rem)] items-center gap-0.5 px-[max(1rem,var(--native-safe-area-left))] py-2 font-display text-sm font-semibold text-[var(--auth-text)] sm:text-[15px]">
      <UButton
        color="neutral"
        variant="ghost"
        icon="i-lucide-chevron-left"
        :aria-label="`Back to ${props.backLabel}`"
        class="directional-chevron-button min-h-11 min-w-11 !text-[var(--auth-text)]"
        @click="emit('back')"
      />
      <span>{{ props.backLabel }}</span>
    </header>

    <main
      class="mx-auto flex min-h-full w-[min(100%,27rem)] flex-1 flex-col justify-start px-[1.125rem] pb-[max(1.5rem,var(--native-safe-area-bottom))] pt-[clamp(2rem,8vh,5rem)] sm:pt-[clamp(2.5rem,8vh,6rem)] [@media(max-height:680px)]:pt-4"
      :class="props.compact ? 'sm:!pt-[clamp(1.5rem,5vh,3.5rem)]' : ''"
    >
      <div class="mb-6 text-center [@media(max-height:680px)]:mb-4">
        <h1 v-if="props.showBrand" class="flex justify-center">
          <span class="sr-only">All My Days</span>
          <span class="inline-flex items-center gap-2.5 text-[var(--auth-text)]" aria-hidden="true">
            <Logo class="h-10 sm:h-11" />
            <BrandWordmark class="h-[22px] sm:h-6" />
          </span>
        </h1>
        <slot name="leading" />
        <h1 v-if="!props.showBrand" class="auth-shell-title font-display text-2xl font-bold leading-[1.12] tracking-[-0.03em] text-[var(--auth-text)] sm:text-[clamp(1.65rem,7vw,2rem)]">{{ props.title }}</h1>
        <p v-if="props.description" class="mx-auto mt-2 max-w-[23rem] text-sm leading-[1.45] text-[var(--auth-text-muted)] sm:text-[15px]">{{ props.description }}</p>
      </div>

      <slot />
    </main>
  </div>
</template>

<style scoped>
/* A faint accent glow at the top, as behind the public site's hero; fixed so it stays put while forms scroll. */
.auth-surface {
  color-scheme: dark;
  background-image: radial-gradient(70% 45% at 50% -8%, rgb(59 130 246 / 0.16), transparent 70%);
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

@media (max-width: 639px) and (max-height: 680px) {
  .auth-shell-title {
    font-size: 1.45rem;
  }
}

@media (min-width: 640px) and (max-height: 680px) {
  .auth-shell-title {
    font-size: 1.55rem;
  }
}
</style>
