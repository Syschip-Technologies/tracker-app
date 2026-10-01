<script setup lang="ts">
import { DEMO_MODE_COOKIE } from '~~/lib/constants/demo'

definePageMeta({
  middleware: ['auth']
});

const user = useSupabaseUser()
const session = useSupabaseSession()
const { ssrPending } = useAuthBootstrap()
const { signingOut } = useSignOut()
const config = useRuntimeConfig()
const isCapacitorBuild = config.public.appTarget === 'capacitor'
const demoFlag = useCookie<string | null>(DEMO_MODE_COOKIE)
const demoExpiresAt = computed(() => Number(demoFlag.value ?? ''))
const isDemo = computed(() =>
  Number.isFinite(demoExpiresAt.value) && demoExpiresAt.value > Date.now()
)
const canRenderApp = computed(() =>
  signingOut.value || (!ssrPending.value && (!!user.value || !!session.value || isDemo.value))
)
const route = useRoute()
const acquisition = useAcquisitionOffer()
const contextualPaywall = useBillingPaywall()
watch(() => contextualPaywall.stage.value, (stage) => {
  if (stage && acquisition.open.value) void acquisition.dismiss()
})
onMounted(() => { void acquisition.check(route.fullPath) })
watch(() => route.fullPath, (path) => { void acquisition.check(path) })
</script>

<template>
  <div class="contents">
    <template v-if="canRenderApp">
      <NuxtPage />
      <PaywallModal
        v-if="!contextualPaywall.stage.value"
        v-model:open="acquisition.open.value"
        trigger="acquisition"
        @close="acquisition.dismiss"
      />
      <LimitReachedModal
        :open="contextualPaywall.open.value"
        :unavailable="contextualPaywall.stage.value === 'unavailable'"
        :context="contextualPaywall.context.value"
        @close="contextualPaywall.dismiss"
        @details="contextualPaywall.showDetails"
        @free="contextualPaywall.useFreeOption"
        @retry="contextualPaywall.retry"
        @after:leave="contextualPaywall.afterLeave('limit')"
      />
      <PaywallModal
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
