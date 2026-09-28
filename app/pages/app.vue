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
onMounted(() => { void acquisition.check(route.fullPath) })
watch(() => route.fullPath, (path) => { void acquisition.check(path) })
</script>

<template>
  <div class="contents">
    <template v-if="canRenderApp">
      <NuxtPage />
      <PaywallModal
        v-model:open="acquisition.open.value"
        @close="acquisition.dismiss"
      />
      <PaywallModal
        v-model:open="contextualPaywall.open.value"
        :reason="contextualPaywall.reason.value"
      />
    </template>

    <AuthSplash v-else-if="isCapacitorBuild" loading />
    <WebAuthSplash v-else />
  </div>
</template>
