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
  && consent.ownerId.value === userId.value && consent.accountReady.value
  && !consent.promptDismissed.value
  && (consent.state.value === 'unknown' || consent.denialPending.value))
const hasBottomTabs = computed(() => useMobileShell.value
  && (route.path === '/app/settings' || !route.path.startsWith('/app/settings/')))
const choosing = ref<'allowed' | 'denied' | 'deferred' | null>(null)
const busy = computed(() => Boolean(choosing.value) || consent.saving.value || consent.loading.value)

onMounted(async () => {
  await waitUntilReady()
  ready.value = true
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
    class="analytics-consent-banner fixed z-[400] flex flex-col gap-3 sm:gap-6 overflow-y-auto rounded-lg border border-default bg-default p-4 shadow-lg sm:flex-row sm:items-center sm:justify-between"
    :class="{ 'analytics-consent-banner-mobile': useMobileShell, 'analytics-consent-banner-tabs': hasBottomTabs }"
    aria-label="Optional analytics preference"
  >
    <div class="min-w-0 pr-6 sm:pr-0">
      <p class="text-sm leading-relaxed text-muted">
        <span class="sm:whitespace-nowrap">Help improve All My Days with optional, content-free usage analytics.</span>
        <span class="block sm:whitespace-nowrap">
          No targeted advertising or automated session tracking.
          <NuxtLink to="/privacy" class="font-medium text-primary underline decoration-primary/40 underline-offset-4">Privacy details</NuxtLink>
        </span>
      </p>
      <p v-if="consent.error.value" role="alert" class="mt-2 text-sm text-error">{{ consent.error.value }}</p>
    </div>
    <div class="analytics-consent-actions grid shrink-0 gap-2 sm:mr-7" :aria-busy="busy">
      <UButton color="primary" variant="solid" size="sm" class="justify-center" :disabled="busy" :loading="choosing === 'allowed'" @click="choose('allowed')">Accept</UButton>
      <UButton color="error" variant="soft" size="sm" class="justify-center" :disabled="busy" :loading="choosing === 'denied'" @click="choose('denied')">Deny</UButton>
      <UButton color="neutral" variant="outline" size="sm" class="justify-center" :disabled="busy || consent.denialPending.value" :loading="choosing === 'deferred'" @click="choose('deferred')">Not now</UButton>
    </div>
    <UButton
      icon="i-lucide-x"
      color="error"
      variant="ghost"
      size="xs"
      square
      class="web-close-x absolute right-2.5 top-2.5 text-error"
      aria-label="Dismiss analytics preference for now"
      :disabled="busy || consent.denialPending.value"
      @click="choose('deferred')"
    />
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
  width: calc(100vw - max(calc(var(--mobile-page-x) * 2), calc(var(--native-safe-area-left) + var(--native-safe-area-right))));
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
