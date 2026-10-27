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
// `/app?upgrade=pro` (public pricing page) opens Pro details once the app shell is ready.
const router = useRouter()
watch([canRenderApp, () => route.query.upgrade], ([ready, upgrade]) => {
  if (!import.meta.client || !ready || upgrade !== 'pro') return
  void router.replace({ query: { ...route.query, upgrade: undefined } })
  contextualPaywall.showPlanDetails()
}, { immediate: true })
// Checking claims the offer server-side, so the first run (T0049) and the page it hands over to skip the
// check rather than hide the modal; the next ordinary navigation shows it.
const onboardingPath = (path: string | undefined) => !!path && path.startsWith(LIFE_SETUP_WELCOME_PATH)
onMounted(() => { if (!onboardingPath(route.path)) void acquisition.check(route.fullPath) })
// T0051: the first authenticated visit starts the 7-day trial (server side) and loads the trial status shown on Today.
const billing = useBilling()
watch(canRenderApp, (ready) => {
  if (import.meta.client && ready && !billing.status.value) void billing.fetchStatus().catch(() => undefined)
}, { immediate: true })
// A write refused because the trial ended (any API path) opens the archive's Pro offer once.
const onAccessArchived = () => {
  void billing.fetchStatus(true).catch(() => undefined)
  if (!onboardingPath(route.path)) contextualPaywall.showArchivedOffer()
}
onMounted(() => window.addEventListener(ACCESS_ARCHIVED_EVENT, onAccessArchived))
onBeforeUnmount(() => window.removeEventListener(ACCESS_ARCHIVED_EVENT, onAccessArchived))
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
