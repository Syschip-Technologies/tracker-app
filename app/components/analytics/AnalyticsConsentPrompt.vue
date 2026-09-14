<script setup lang="ts">
const route = useRoute()
const user = useSupabaseUser()
const consent = useAnalyticsConsent()
const acquisition = useAnalyticsAcquisition()
const analytics = useAnalytics()
const { ready: authReady, waitUntilReady } = useAuthBootstrap()
const ready = ref(false)

const surface = computed<'landing' | 'pricing' | 'auth' | null>(() => {
  if (route.path === '/') return 'landing'
  if (route.path === '/pricing') return 'pricing'
  if (['/login', '/confirm', '/forgot-password', '/update-password'].includes(route.path)) return 'auth'
  return null
})
const visible = computed(() => ready.value && authReady.value && !user.value && Boolean(surface.value)
  && consent.state.value === 'unknown')

onMounted(async () => {
  await waitUntilReady()
  if (user.value) {
    ready.value = true
    return
  }
  await consent.initializeAnonymous()
  ready.value = true
})

const choose = async (state: 'allowed' | 'denied') => {
  const saved = await consent.setAnonymousConsent(state)
  if (saved && state === 'allowed' && surface.value) {
    const touch = acquisition.captureFirstTouch()
    analytics.capture('public_entry_viewed', { surface: surface.value, ...touch })
  }
}
</script>

<template>
  <aside
    v-if="visible"
    class="fixed inset-x-[max(0.75rem,var(--native-safe-area-left))] bottom-[max(0.75rem,var(--native-safe-area-bottom))] z-[400] mx-auto flex max-w-3xl flex-col gap-3 rounded-xl border border-default bg-default p-4 shadow-lg sm:inset-x-6 sm:flex-row sm:items-center sm:justify-between"
    aria-label="Optional analytics preference"
  >
    <p class="max-w-[65ch] text-sm leading-relaxed text-muted">
      Help improve All My Days with optional, content-free usage analytics. No advertising, session replay, or automatic page tracking.
      <NuxtLink to="/privacy" class="font-medium text-primary underline decoration-primary/40 underline-offset-4">Privacy details</NuxtLink>
    </p>
    <div class="grid shrink-0 grid-cols-2 gap-2">
      <UButton color="neutral" variant="outline" size="md" class="min-w-24 justify-center" @click="choose('denied')">Not now</UButton>
      <UButton color="primary" variant="solid" size="md" class="min-w-24 justify-center" @click="choose('allowed')">Allow</UButton>
    </div>
  </aside>
</template>
