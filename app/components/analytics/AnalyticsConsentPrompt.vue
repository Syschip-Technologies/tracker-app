<!--
  Invariants:
  Shown only inside the signed-in app after account consent loads; never on auth screens or the /app/welcome first run. Choices: Accept / Deny / Not now, plus a top-right close X that means Not now (a dismissal is never consent; repeated dismissals end as Deny like Not now). While a Deny is pending the X retries that Deny.
  Not now hides the prompt for the current sign-in (sessionStorage per user, cleared on sign-out in useAnalyticsConsent). The server counts deferrals and the third becomes Deny (server/db/repositories/analyticsConsent.ts + DB check); an uncertain Not now response is reconciled with the server before another increment. Every choice hides the prompt at once (optimistic); a Not now confirmed lost brings it back with the error.
  While a device-local Deny is not yet saved to the account (denialPending) the prompt stays visible and Not now is disabled. Privacy settings can change a final decision.
  Banner keeps full touch-safe labels and clears mobile tabs/safe areas (hidden on /app/settings/* like the tabs).
-->
<script setup lang="ts">
import { LIFE_SETUP_WELCOME_PATH } from '~/utils/firstRunLifeSetup'

const route = useRoute()
const user = useSupabaseUser()
const consent = useAnalyticsConsent()
const { useMobileShell } = useMobileShellRuntime()
const { ready: authReady, waitUntilReady } = useAuthBootstrap()
const ready = ref(false)

const userId = computed(() => user.value?.id || (user.value as { sub?: string } | null)?.sub || null)
const visible = computed(() => ready.value && authReady.value && Boolean(userId.value)
  && (route.path === '/app' || route.path.startsWith('/app/')) && route.path !== LIFE_SETUP_WELCOME_PATH
  && (!useMobileShell.value || route.path === '/app/settings')
  && consent.ownerId.value === userId.value && consent.accountReady.value
  && !consent.promptDismissed.value
  && (consent.state.value === 'unknown' || consent.denialPending.value))
const hasBottomTabs = computed(() => useMobileShell.value
  && (route.path === '/app/settings' || !route.path.startsWith('/app/settings/')))
const choosing = ref<'allowed' | 'denied' | 'deferred' | null>(null)
const busy = computed(() => Boolean(choosing.value) || consent.saving.value || consent.loading.value)

onMounted(() => {
  void waitUntilReady().then(() => { ready.value = true })
})

const choose = async (state: 'allowed' | 'denied' | 'deferred') => {
  if (busy.value) return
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
    class="analytics-consent-banner fixed z-[400] flex flex-col overflow-y-auto border bg-muted shadow-lg"
    :class="[
      useMobileShell
        ? 'gap-1.5 p-2.5 pr-10 rounded-card border-[var(--mobile-ledger-border)]'
        : 'gap-3 p-4 pr-12 rounded-card border-default sm:flex-row sm:items-center sm:justify-between sm:gap-4',
      { 'analytics-consent-banner-mobile': useMobileShell, 'analytics-consent-banner-tabs': hasBottomTabs }
    ]"
    aria-label="Optional analytics preference"
  >
    <UButton
      color="error"
      variant="ghost"
      square
      icon="i-lucide-x"
      :size="useMobileShell ? 'xs' : 'sm'"
      class="!absolute"
      :class="useMobileShell ? 'mobile-icon-button mobile-icon-button--close right-1.5 top-1.5' : 'web-close-x right-2 top-2'"
      aria-label="Close for now"
      :disabled="busy"
      @click="choose(consent.denialPending.value ? 'denied' : 'deferred')"
    />
    <div class="min-w-0">
      <p class="leading-relaxed text-muted" :class="useMobileShell ? 'text-xs' : 'text-sm'">
        Help improve All My Days by sharing basic usage data.
      </p>
      <p v-if="consent.error.value" role="alert" class="mt-1 text-xs text-error">{{ consent.error.value }}</p>
    </div>
    <div class="analytics-consent-actions grid shrink-0 gap-1.5" :class="{ 'analytics-consent-actions-mobile': useMobileShell }" :aria-busy="busy">
      <UButton color="primary" variant="solid" :size="useMobileShell ? 'xs' : 'sm'" class="justify-center" :class="useMobileShell ? '!py-1.5 !text-xs font-semibold' : undefined" :disabled="busy" :loading="choosing === 'allowed'" @click="choose('allowed')">Accept</UButton>
      <UButton color="error" variant="soft" :size="useMobileShell ? 'xs' : 'sm'" class="justify-center" :class="useMobileShell ? '!py-1.5 !text-xs font-semibold' : undefined" :disabled="busy" :loading="choosing === 'denied'" @click="choose('denied')">Deny</UButton>
      <UButton color="neutral" variant="outline" :size="useMobileShell ? 'xs' : 'sm'" class="justify-center" :class="useMobileShell ? '!py-1.5 !text-xs font-semibold' : undefined" :disabled="busy || consent.denialPending.value" :loading="choosing === 'deferred'" @click="choose('deferred')">Not now</UButton>
    </div>
  </aside>
</template>

<style scoped>
.analytics-consent-banner {
  --consent-bottom: max(0.75rem, var(--native-safe-area-bottom));
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  max-width: calc(100vw - max(1.5rem, calc(var(--native-safe-area-left) + var(--native-safe-area-right))));
  bottom: var(--consent-bottom);
  max-height: calc(100dvh - var(--consent-bottom) - var(--native-safe-area-top) - 0.75rem);
}
.analytics-consent-banner-mobile {
  width: calc(100vw - max(1rem, calc(var(--native-safe-area-left) + var(--native-safe-area-right))));
  max-width: calc(100vw - max(1rem, calc(var(--native-safe-area-left) + var(--native-safe-area-right))));
}
.analytics-consent-banner-tabs {
  --consent-bottom: calc(var(--mobile-tabbar-height) + var(--mobile-tabbar-overhang) + var(--mobile-home-indicator-height) + var(--native-safe-area-bottom));
}
.analytics-consent-actions {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 5rem), 1fr));
}
@media (min-width: 640px) {
  .analytics-consent-actions:not(.analytics-consent-actions-mobile) { width: 17rem; }
}
</style>
