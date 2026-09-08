<script setup lang="ts">
import { DEMO_MODE_COOKIE } from '~~/lib/constants/demo'

definePageMeta({
  middleware: ['auth', 'app-warmup']
});

const user = useSupabaseUser()
const session = useSupabaseSession()
const { ssrPending } = useAuthBootstrap()
const demoFlag = useCookie<string | null>(DEMO_MODE_COOKIE)
const demoExpiresAt = computed(() => Number(demoFlag.value ?? ''))
const isDemo = computed(() =>
  Number.isFinite(demoExpiresAt.value) && demoExpiresAt.value > Date.now()
)
const canRenderApp = computed(() =>
  !ssrPending.value && (!!user.value || !!session.value || isDemo.value)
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

    <div
      v-else
      class="min-h-screen bg-default text-default flex items-center justify-center p-4"
    >
      <div class="login-flow-card home-dashboard-card flex flex-col items-center gap-3 rounded-md px-6 py-5 text-center">
        <Logo class="h-10 w-10" />
        <UIcon name="i-lucide-loader-circle" class="h-6 w-6 animate-spin text-primary" />
        <div class="text-sm font-medium text-default">Checking your session</div>
      </div>
    </div>
  </div>
</template>
