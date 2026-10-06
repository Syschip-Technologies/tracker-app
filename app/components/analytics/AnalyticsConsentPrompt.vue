<script setup lang="ts">
const route = useRoute()
const user = useSupabaseUser()
const consent = useAnalyticsConsent()
const { useMobileShell } = useMobileShellRuntime()
const { ready: authReady, waitUntilReady } = useAuthBootstrap()
const ready = ref(false)
const banner = ref<HTMLElement | null>(null)

const userId = computed(() => user.value?.id || (user.value as { sub?: string } | null)?.sub || null)
const visible = computed(() => ready.value && authReady.value && Boolean(userId.value)
  && (route.path === '/app' || route.path.startsWith('/app/'))
  && (!useMobileShell.value || route.path === '/app/settings')
  && consent.ownerId.value === userId.value && consent.accountReady.value
  && !consent.promptDismissed.value
  && (consent.state.value === 'unknown' || consent.denialPending.value))
const hasBottomTabs = computed(() => useMobileShell.value
  && (route.path === '/app/settings' || !route.path.startsWith('/app/settings/')))
const choosing = ref<'allowed' | 'denied' | 'deferred' | null>(null)
const busy = computed(() => Boolean(choosing.value) || consent.saving.value || consent.loading.value)

const dismissOnOutsideInteraction = (event: Event) => {
  if (!useMobileShell.value || !visible.value || !banner.value
    || event.composedPath().includes(banner.value)) return
  consent.dismissPromptForSession()
}

onMounted(() => {
  document.addEventListener('pointerdown', dismissOnOutsideInteraction, true)
  document.addEventListener('click', dismissOnOutsideInteraction, true)
  void waitUntilReady().then(() => { ready.value = true })
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', dismissOnOutsideInteraction, true)
  document.removeEventListener('click', dismissOnOutsideInteraction, true)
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
    ref="banner"
    class="analytics-consent-banner fixed z-[400] flex flex-col overflow-y-auto border bg-muted shadow-lg"
    :class="[
      useMobileShell
        ? 'gap-1.5 p-2.5 rounded-lg border-[var(--mobile-ledger-border)]'
        : 'gap-3 p-4 rounded-lg border-default sm:flex-row sm:items-center sm:justify-between sm:gap-4',
      { 'analytics-consent-banner-mobile': useMobileShell, 'analytics-consent-banner-tabs': hasBottomTabs }
    ]"
    aria-label="Optional analytics preference"
  >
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
