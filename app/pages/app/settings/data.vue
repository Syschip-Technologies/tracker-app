<script setup lang="ts">
definePageMeta({ appView: 'settings' })
const route = useRoute()
const { useMobileShell } = useMobileShellRuntime()
const backTo = computed(() => route.query.mobileShell === '1'
  ? { path: '/app/settings', query: { mobileShell: '1' } }
  : '/app/settings')
</script>

<template>
  <div v-if="useMobileShell" class="contents">
    <MobileScrollSurface :padded="false" class="mobile-settings-scroll-viewport">
      <MobileSettingsHeader title="Your data and account" :back-to="backTo" />
      <div class="min-h-full px-[var(--mobile-page-x)] pb-7 pt-4">
        <AccountDataCard />
      </div>
    </MobileScrollSurface>
  </div>
  <div v-else class="mx-auto w-full max-w-4xl py-8 sm:py-10">
    <div class="mb-6">
      <h1 class="font-display text-2xl font-semibold text-highlighted">Your data and account</h1>
      <p class="mt-1 text-sm text-muted">Download your saved history or permanently close your account.</p>
    </div>
    <AccountDataCard />
  </div>
</template>
