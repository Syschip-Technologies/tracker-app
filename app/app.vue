<script setup lang="ts">
useSeoMeta({
  title: 'All My Days',
  description: 'A personal life logging, memory, and habit tracking app.'
})

const overlayScrollBody = { padding: 0, margin: 0 } as const;
const { useMobileShell } = useMobileShellRuntime()
// Mounted only when sign-out could not sync pending changes (see useSignOut).
const signOutUnsyncedOpen = useState<boolean>('auth.signout-unsynced', () => false)
const toaster = computed(() => useMobileShell.value
  ? {
      position: 'top-center' as const,
      ui: { viewport: '!top-1/2 !bottom-auto -translate-y-1/2' }
    }
  : { position: 'bottom-right' as const })
</script>

<template>
  <UApp :toaster="toaster" :scroll-body="overlayScrollBody">
    <Body class="native-safe-area-root">
      <NuxtLayout>
        <NuxtPage />
      </NuxtLayout>
      <AnalyticsConsentPrompt />
      <LazySignOutUnsyncedDialog v-if="signOutUnsyncedOpen" />
    </Body>
  </UApp>
</template>
