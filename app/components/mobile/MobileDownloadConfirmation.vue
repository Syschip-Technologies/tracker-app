<script setup lang="ts">
// Invariants: the mobile shell's "Download complete" confirmation, used instead of a toast (useConfirmationToast).
// A centred pill over everything for 1.4 s after each completed save; show() again restarts it and hide() ends it
// early. It never takes pointer events and is announced politely.
const visible = ref(false)
let timer: ReturnType<typeof setTimeout> | null = null

function show() {
  if (timer) clearTimeout(timer)
  visible.value = true
  timer = setTimeout(() => {
    visible.value = false
    timer = null
  }, 1400)
}

function hide() {
  if (timer) clearTimeout(timer)
  timer = null
  visible.value = false
}

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer)
})

defineExpose({ show, hide })
</script>

<template>
  <Teleport to="body">
    <Transition name="mobile-download-confirmation">
      <div v-if="visible" class="mobile-download-confirmation-layer" role="status" aria-live="polite">
        <div class="mobile-download-confirmation-pill">
          <span class="mobile-download-confirmation-icon" aria-hidden="true">
            <UIcon name="i-lucide-check" />
          </span>
          <span class="mobile-download-confirmation-label">Download complete</span>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.mobile-download-confirmation-layer {
  position: fixed;
  z-index: 120;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 24px;
  pointer-events: none;
}
.mobile-download-confirmation-pill {
  min-height: 44px;
  max-width: min(320px, calc(100vw - 48px));
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 10px 14px;
  border: 1px solid color-mix(in srgb, var(--ui-primary) 26%, var(--mobile-today-sheet-border));
  border-radius: 999px;
  background: color-mix(in srgb, var(--ui-primary) 7%, var(--mobile-today-sheet-bg));
  box-shadow: 0 18px 42px -16px rgb(0 0 0 / 0.45), 0 4px 12px rgb(0 0 0 / 0.18);
  color: var(--mobile-today-sheet-text);
}
.mobile-download-confirmation-icon {
  width: 24px;
  height: 24px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ui-primary) 18%, transparent);
  color: var(--ui-primary);
}
.mobile-download-confirmation-icon svg { width: 15px; height: 15px; }
.mobile-download-confirmation-label { font-family: var(--font-display); font-size: 14px; font-weight: 700; line-height: 1.2; }
.mobile-download-confirmation-enter-active,
.mobile-download-confirmation-leave-active { transition: opacity 160ms ease, transform 160ms ease; }
.mobile-download-confirmation-enter-from,
.mobile-download-confirmation-leave-to { opacity: 0; transform: translateY(5px) scale(0.98); }
@media (prefers-reduced-motion: reduce) {
  .mobile-download-confirmation-enter-active,
  .mobile-download-confirmation-leave-active { transition-duration: 0.01ms; }
}
</style>
