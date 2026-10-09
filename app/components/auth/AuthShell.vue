<!--
  Invariants:
  Auth is always light: pins color-scheme light and remaps Nuxt UI tokens; on native it forces a light status-bar style on mount and restores it on unmount.
  Outfit throughout, low color load, one clear primary action, shared semantic action/error/success styling on every auth route.
  Phone: one-step tighter type than tablet/desktop, but inputs stay 16px (smaller triggers iOS focus zoom); logo/title block starts near the top safe area.
  Elsewhere: full-viewport splash is WebAuthSplash/AuthSplash (chosen in pages/login.vue); password requirements stay quiet until a failed Create account, then remain until valid (login.vue).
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
  await native.setStatusBarStyleForSurface('light')
})

onBeforeUnmount(() => {
  if (!isCapacitorNativeRuntime()) return
  void native.configureStatusBar()
})
</script>

<template>
  <div class="auth-surface native-safe-area-inset flex min-h-dvh flex-col overflow-x-hidden bg-[var(--auth-canvas)] font-['Outfit',var(--font-display),sans-serif] text-[var(--auth-text)]">
    <header v-if="props.backLabel" class="mx-auto flex min-h-14 w-[min(100%,30rem)] items-center gap-0.5 px-[max(1rem,var(--native-safe-area-left))] py-2 font-display text-[14px] font-semibold text-[var(--auth-text)] sm:text-[15px]">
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
        <div v-if="props.showBrand" class="flex items-center justify-center gap-2.5">
          <Logo class="size-9 rounded-xl shadow-[0_12px_24px_-16px_color-mix(in_srgb,var(--auth-primary)_42%,transparent)]" />
          <h1 class="auth-shell-title font-display text-2xl font-bold leading-[1.12] tracking-[-0.03em] text-[var(--auth-text)] sm:text-[clamp(1.65rem,7vw,2rem)]">All My Days</h1>
        </div>
        <slot name="leading" />
        <h1 v-if="!props.showBrand" class="auth-shell-title font-display text-2xl font-bold leading-[1.12] tracking-[-0.03em] text-[var(--auth-text)] sm:text-[clamp(1.65rem,7vw,2rem)]">{{ props.title }}</h1>
        <p v-if="props.description" class="mx-auto mt-2 max-w-[23rem] text-[14px] leading-[1.45] text-[var(--auth-text-muted)] sm:text-[15px]">{{ props.description }}</p>
      </div>

      <slot />
    </main>
  </div>
</template>

<style scoped>
.auth-surface {
  color-scheme: light;
  --login-auth-divider: var(--auth-border);
  --ui-bg: var(--auth-canvas);
  --ui-bg-muted: var(--auth-surface-muted);
  --ui-bg-elevated: var(--auth-surface);
  --ui-border: var(--auth-border);
  --ui-text: var(--auth-text);
  --ui-text-muted: var(--auth-text-muted);
  --ui-text-toned: var(--color-slate-700);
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
