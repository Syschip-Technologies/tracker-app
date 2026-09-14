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
    <header v-if="props.backLabel" class="mx-auto flex min-h-14 w-[min(100%,30rem)] items-center gap-0.5 px-[max(1rem,var(--native-safe-area-left))] py-2 font-display text-[15px] font-semibold text-[var(--auth-text)]">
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
      class="mx-auto flex min-h-full w-[min(100%,27rem)] flex-1 flex-col px-[1.125rem] pb-[max(1.5rem,var(--native-safe-area-bottom))] pt-[clamp(1.5rem,5vh,3.5rem)] [@media(max-height:680px)]:justify-start [@media(max-height:680px)]:pt-4"
      :class="props.compact ? 'justify-start !pt-[clamp(1rem,3.5vh,2.5rem)]' : 'justify-center'"
    >
      <div class="mb-6 text-center [@media(max-height:680px)]:mb-4">
        <Logo v-if="props.showBrand" class="mx-auto mb-3.5 size-14 rounded-2xl shadow-[0_12px_24px_-16px_color-mix(in_srgb,var(--auth-primary)_42%,transparent)] [@media(max-height:680px)]:mb-2.5 [@media(max-height:680px)]:size-12" />
        <slot name="leading" />
        <h1 class="font-display text-[clamp(1.65rem,7vw,2rem)] font-bold leading-[1.12] tracking-[-0.03em] text-[var(--auth-text)] [@media(max-height:680px)]:text-[1.55rem]">{{ props.title }}</h1>
        <p v-if="props.description" class="mx-auto mt-2 max-w-[23rem] text-[15px] leading-[1.45] text-[var(--auth-text-muted)]">{{ props.description }}</p>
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
</style>
