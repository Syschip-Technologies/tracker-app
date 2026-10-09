<!--
  Invariants:
  Shown only inside the signed-in app after account consent loads; never on auth screens. Choices: Accept / Deny / Not now.
  Not now hides the prompt for the current sign-in (sessionStorage per user, cleared on sign-out in useAnalyticsConsent). The server counts deferrals and the third becomes Deny (server/db/repositories/analyticsConsent.ts + DB check); an uncertain Not now response is reconciled with the server before another increment.
  While a device-local Deny is not yet saved to the account (denialPending) the prompt stays visible and Not now is disabled. Privacy settings can change a final decision.
  Banner keeps full touch-safe labels and clears mobile tabs/safe areas (hidden on /app/settings/* like the tabs).
-->
<script setup lang="ts">
const route = useRoute()
const user = useSupabaseUser()
const consent = useAnalyticsConsent()
const { useMobileShell } = useMobileShellRuntime()
const { ready: authReady, waitUntilReady } = useAuthBootstrap()
const ready = ref(false)

const userId = computed(() => user.value?.id || (user.value as { sub?: string } | null)?.sub || null)
const visible = computed(() => ready.value && authReady.value && Boolean(userId.value)
  && (route.path === '/app' || route.path.startsWith('/app/'))
  && consent.ownerId.value === userId.value && consent.accountReady.value && !consent.loading.value
  && !consent.promptDismissed.value
  && (consent.state.value === 'unknown' || consent.denialPending.value))
const hasBottomTabs = computed(() => useMobileShell.value
  && (route.path === '/app/settings' || !route.path.startsWith('/app/settings/')))
const choosing = ref<'allowed' | 'denied' | 'deferred' | null>(null)

onMounted(async () => {
  await waitUntilReady()
  ready.value = true
})

const choose = async (state: 'allowed' | 'denied' | 'deferred') => {
  if (choosing.value || consent.saving.value) return
  choosing.value = state
  try {
    if (state === 'deferred') await consent.deferAccountConsent()
    else await consent.setAccountConsent(state)
  } finally { choosing.value = null }
}
</script>

<template>
  <aside
    v-if="visible"
    class="analytics-consent-banner fixed z-[400] mx-auto flex max-w-3xl flex-col gap-3 overflow-y-auto rounded-lg border border-default bg-default p-4 shadow-lg sm:flex-row sm:items-center sm:justify-between"
    :class="{ 'analytics-consent-banner-mobile': useMobileShell, 'analytics-consent-banner-tabs': hasBottomTabs }"
    aria-label="Optional analytics preference"
  >
    <div class="min-w-0">
      <p class="max-w-[65ch] text-sm leading-relaxed text-muted">
      Help improve All My Days with optional, content-free usage analytics. No advertising, session replay, or automatic page tracking.
      <NuxtLink to="/privacy" class="font-medium text-primary underline decoration-primary/40 underline-offset-4">Privacy details</NuxtLink>
      </p>
      <p v-if="consent.error.value" role="alert" class="mt-2 text-sm text-error">{{ consent.error.value }}</p>
    </div>
    <div class="analytics-consent-actions grid shrink-0 gap-2" :aria-busy="Boolean(choosing) || consent.saving.value">
      <UButton color="primary" variant="solid" size="md" class="min-h-11 justify-center" :disabled="Boolean(choosing) || consent.saving.value" :loading="choosing === 'allowed'" @click="choose('allowed')">Accept</UButton>
      <UButton color="neutral" variant="outline" size="md" class="min-h-11 justify-center" :disabled="Boolean(choosing) || consent.saving.value" :loading="choosing === 'denied'" @click="choose('denied')">Deny</UButton>
      <UButton color="neutral" variant="ghost" size="md" class="min-h-11 justify-center" :disabled="Boolean(choosing) || consent.saving.value || consent.denialPending.value" :loading="choosing === 'deferred'" @click="choose('deferred')">Not now</UButton>
    </div>
  </aside>
</template>

<style scoped>
.analytics-consent-banner {
  --consent-bottom: max(0.75rem, var(--native-safe-area-bottom));
  inset-inline: max(0.75rem, var(--native-safe-area-left)) max(0.75rem, var(--native-safe-area-right));
  bottom: var(--consent-bottom);
  max-height: calc(100dvh - var(--consent-bottom) - var(--native-safe-area-top) - 0.75rem);
}
.analytics-consent-banner-mobile {
  inset-inline: max(var(--mobile-page-x), var(--native-safe-area-left)) max(var(--mobile-page-x), var(--native-safe-area-right));
}
.analytics-consent-banner-tabs {
  --consent-bottom: calc(var(--mobile-tabbar-height) + var(--mobile-tabbar-overhang) + var(--mobile-home-indicator-height) + var(--native-safe-area-bottom));
}
.analytics-consent-actions {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 5rem), 1fr));
}
@media (min-width: 640px) {
  .analytics-consent-actions { width: 17rem; }
}
</style>
