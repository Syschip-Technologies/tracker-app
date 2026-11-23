<script setup lang="ts">
import { LIFE_SETUP_WELCOME_PATH } from '~/utils/firstRunLifeSetup'
import { ACCESS_ARCHIVED_EVENT } from '~/utils/accessArchived'

definePageMeta({
  middleware: ['auth']
});

const user = useSupabaseUser()
const session = useSupabaseSession()
const { ssrPending } = useAuthBootstrap()
// No session, no app. Sign-out normally leaves /app before the session clears (useSignOut); if it
// could not, the views still unmount here rather than refetch into 401s.
const canRenderApp = computed(() => !ssrPending.value && (!!user.value || !!session.value))
const route = useRoute()
const acquisition = useAcquisitionOffer()
const contextualPaywall = useBillingPaywall()
watch(() => contextualPaywall.stage.value, (stage) => {
  if (stage && acquisition.open.value) void acquisition.dismiss()
})
// Checking claims the offer server-side, so the first run (T0049) and the page it hands over to skip the
// check rather than hide the modal; the next ordinary navigation shows it.
const onboardingPath = (path: string | undefined) => !!path && path.startsWith(LIFE_SETUP_WELCOME_PATH)
onMounted(() => { if (!onboardingPath(route.path)) void acquisition.check(route.fullPath) })
// T0051: the first authenticated visit starts the 7-day trial (server side) and loads the trial status shown on Today.
const billing = useBilling()
watch(canRenderApp, (ready) => {
  if (import.meta.client && ready && !billing.status.value) void billing.fetchStatus().catch(() => undefined)
}, { immediate: true })
// `/app?upgrade=pro` (pricing page, tester links) opens Pro details once the app shell is ready. A
// member already on Pro sees their plan instead (renewal, manage, unlimited usage), not the sales
// screen; a web subscriber whose renewal is failing still gets Pro details to switch payment method.
const router = useRouter()
const { useMobileShell } = useMobileShellRuntime()
const settingsSectionCookie = useCookie<string>('tracker-settings-last-section', { sameSite: 'lax', maxAge: 60 * 60 * 24 * 365 })
function openPlanSettings() {
  if (useMobileShell.value) { void navigateTo('/app/settings/billing'); return }
  settingsSectionCookie.value = 'billing'
  window.dispatchEvent(new CustomEvent('open-options-modal'))
}
watch([canRenderApp, () => route.query.upgrade], async ([ready, upgrade]) => {
  if (!import.meta.client || !ready || upgrade !== 'pro') return
  void router.replace({ query: { ...route.query, upgrade: undefined } })
  const status = billing.status.value ?? await billing.fetchStatus().catch(() => null)
  if (status?.isPro && !billing.canReplaceWebMandate.value) openPlanSettings()
  else contextualPaywall.showPlanDetails()
}, { immediate: true })
// A write refused because the trial ended (any API path) opens the archive's Pro offer once.
const onAccessArchived = () => {
  void billing.fetchStatus(true).catch(() => undefined)
  if (!onboardingPath(route.path)) contextualPaywall.showArchivedOffer()
}
// Tick the shared access clock each minute; when the trial's end passes, reload status so the archive shows
// (and editors turn read-only) before a write is refused.
const accessClock = useState<number>('access-clock', () => Date.now())
let accessTimer: ReturnType<typeof setInterval> | null = null
// Access can change elsewhere (Pro bought on another device, a renewal lapsing), so a return to the app rechecks it,
// at most every 5 minutes; otherwise a stale "trial ended" keeps editors read-only until a reload. A status that never
// loaded (opened offline, request failed) is retried on every return.
let lastAccessCheckAt = Date.now()
const recheckAccessOnReturn = () => {
  if (document.visibilityState !== 'visible' || !canRenderApp.value) return
  if (billing.status.value && Date.now() - lastAccessCheckAt < 300_000) return
  lastAccessCheckAt = Date.now()
  void billing.fetchStatus().catch(() => undefined)
}
onMounted(() => {
  window.addEventListener(ACCESS_ARCHIVED_EVENT, onAccessArchived)
  document.addEventListener('visibilitychange', recheckAccessOnReturn)
  accessTimer = setInterval(() => {
    accessClock.value = Date.now()
    const endsAt = billing.status.value?.accessStatus === 'trial' ? billing.status.value.trial?.endsAt : null
    if (endsAt && Date.parse(endsAt) <= accessClock.value) void billing.fetchStatus(true).catch(() => undefined)
  }, 60_000)
})
onBeforeUnmount(() => {
  window.removeEventListener(ACCESS_ARCHIVED_EVENT, onAccessArchived)
  document.removeEventListener('visibilitychange', recheckAccessOnReturn)
  if (accessTimer) clearInterval(accessTimer)
})
watch(() => route.fullPath, (path, previous) => {
  if (onboardingPath(path) || onboardingPath(previous)) return
  void acquisition.check(path)
})
</script>

<template>
  <div class="contents">
    <template v-if="canRenderApp">
      <NuxtPage />
      <LazyPaywallModal
        v-if="!contextualPaywall.stage.value"
        v-model:open="acquisition.open.value"
        trigger="acquisition"
        @close="acquisition.dismiss"
      />
      <LazyLimitReachedModal
        :open="contextualPaywall.open.value"
        :unavailable="contextualPaywall.stage.value === 'unavailable'"
        :context="contextualPaywall.context.value"
        @close="contextualPaywall.dismiss"
        @details="contextualPaywall.showDetails"
        @free="contextualPaywall.useFreeOption"
        @retry="contextualPaywall.retry"
        @after:leave="contextualPaywall.afterLeave('limit')"
      />
      <LazyPaywallModal
        :open="contextualPaywall.stage.value === 'details'"
        :reason="contextualPaywall.reason.value"
        :context="contextualPaywall.context.value"
        :trigger="contextualPaywall.context.value ? 'contextual' : 'settings'"
        @close="contextualPaywall.dismiss"
        @back="contextualPaywall.returnToLimit"
        @success="contextualPaywall.completeUpgrade"
        @after:leave="contextualPaywall.afterLeave('details')"
      />
    </template>

    <AuthSplash v-else loading />
  </div>
</template>
