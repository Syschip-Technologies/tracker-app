<script setup lang="ts">
import { LIFE_SETUP_WELCOME_PATH } from '~/utils/firstRunLifeSetup'
import { ACCESS_ARCHIVED_EVENT } from '~/utils/accessArchived'
import { isPurchasableAccess } from '~~/lib/domain/billing'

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
// `/app?upgrade=pro` (pricing page, tester links) opens Pro details once the app shell is ready,
// but only for an account verified as not paying (trial or archive). Anyone else sees Plan
// (renewal, manage, usage), including a paid account whose store check is unavailable or a status
// that could not load (Plan retries it); a web subscriber whose renewal has failed still gets Pro
// details, to switch payment method. A late answer acts only if the same account is still on the
// same page.
const router = useRouter()
const { useMobileShell } = useMobileShellRuntime()
const optionsLaunch = useOptionsModalLaunch()
let appUnmounted = false
onBeforeUnmount(() => { appUnmounted = true })
const activeUserId = () => {
  const current = user.value as { id?: string; sub?: string } | null
  return current?.id || current?.sub || null
}
async function upgradeDestination(): Promise<'details' | 'plan'> {
  const status = await billing.fetchStatus().catch(() => null)
  if (!status) return 'plan'
  if (isPurchasableAccess(status.accessStatus)) return 'details'
  if (billing.channel !== 'web') return 'plan'
  const subscription = await billing.loadWebSubscription().catch(() => null)
  return subscription && billing.canReplaceWebMandate.value ? 'details' : 'plan'
}
let upgradeInFlight = false
watch([canRenderApp, () => route.query.upgrade], async ([ready, upgrade]) => {
  if (!import.meta.client || !ready || upgrade !== 'pro' || upgradeInFlight) return
  upgradeInFlight = true
  const owner = activeUserId()
  const path = route.path
  const query = { ...route.query }
  delete query.upgrade
  let destination: 'details' | 'plan'
  try { destination = await upgradeDestination() } finally { upgradeInFlight = false }
  if (appUnmounted || activeUserId() !== owner || route.path !== path || route.query.upgrade !== 'pro') return
  if (destination === 'plan' && useMobileShell.value) {
    // One navigation, keeping the rest of the query (the browser preview's mobileShell flag).
    await router.replace({ path: '/app/settings/billing', query })
    return
  }
  await router.replace({ query })
  if (destination === 'plan') optionsLaunch.request('billing')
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
    // A plain read: the server derives the ended trial from the time, and a background failure stays quiet.
    if (endsAt && Date.parse(endsAt) <= accessClock.value) void billing.fetchStatus().catch(() => undefined)
  }, 60_000)
  window.addEventListener('online', recheckAccessOnReconnect)
})
// Back online: re-read quietly at once, so a plan that failed to load (or went stale offline) settles by itself.
const recheckAccessOnReconnect = () => {
  if (!canRenderApp.value) return
  lastAccessCheckAt = Date.now()
  // The read may join one started before the connection returned; if that fails, try once more with a fresh request.
  void billing.fetchStatus().catch(() => {
    if (canRenderApp.value && navigator.onLine) void billing.fetchStatus().catch(() => undefined)
  })
}
// Pro details should open with its prices ready: load them shortly after the account is known to be able to buy.
let offersPrefetch: ReturnType<typeof setTimeout> | undefined
watch(() => billing.status.value, (value) => {
  if (!import.meta.client || !value || billing.offers.value.length) return
  clearTimeout(offersPrefetch)
  offersPrefetch = setTimeout(() => billing.prefetchOffers(), 1500)
}, { immediate: true })
onBeforeUnmount(() => {
  clearTimeout(offersPrefetch)
  window.removeEventListener('online', recheckAccessOnReconnect)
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
        :can-go-back="contextualPaywall.canReturnToLimit.value"
        @close="contextualPaywall.dismiss"
        @back="contextualPaywall.returnToLimit"
        @success="contextualPaywall.completeUpgrade"
        @after:leave="contextualPaywall.afterLeave('details')"
      />
      <FeedbackButton />
    </template>

    <AuthSplash v-else loading />
  </div>
</template>
