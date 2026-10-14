<script setup lang="ts">
definePageMeta({
  middleware: ['auth']
});

const user = useSupabaseUser()
const session = useSupabaseSession()
const { ssrPending } = useAuthBootstrap()
const config = useRuntimeConfig()
const isCapacitorBuild = config.public.appTarget === 'capacitor'
// No session, no app: during sign-out the views unmount as soon as the session clears, so nothing refetches
// or renders 401 errors while the login page loads; the auth splash covers that gap.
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
onMounted(() => { void acquisition.check(route.fullPath) })
watch(() => route.fullPath, (path) => { void acquisition.check(path) })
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

    <AuthSplash v-else-if="isCapacitorBuild" loading />
    <WebAuthSplash v-else />
  </div>
</template>
