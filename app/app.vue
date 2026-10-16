<script setup lang="ts">
// Share previews need an absolute image URL; the request origin keeps preview and production on their own host.
// og-v1.png is versioned (design/brand/build_assets.py): add og-v2 rather than changing it.
const shareImage = `${useRequestURL().origin}/brand/og-v1.png`
useSeoMeta({
  title: 'All My Days',
  description: 'A personal life logging, memory, and habit tracking app.',
  ogType: 'website',
  ogSiteName: 'All My Days',
  ogTitle: 'All My Days',
  ogDescription: 'Keep your days. See your story.',
  ogImage: shareImage,
  ogImageWidth: 1200,
  ogImageHeight: 630,
  ogImageAlt: 'All My Days: Keep your days. See your story.',
  twitterCard: 'summary_large_image',
  twitterImage: shareImage
})

// Native shell: no page zoom (the web keeps it). iOS otherwise zooms on rapid taps or a focused field, and the
// shell's pan-y scroll surfaces then block pinching back out. Declared through useHead so the head manager owns
// the tag (nuxt.config.ts has the web value) instead of overwriting a direct DOM edit.
if (import.meta.client && isCapacitorNativeRuntime()) {
  useHead({ meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1, user-scalable=no' }] })
}

const overlayScrollBody = { padding: 0, margin: 0 } as const;
const { useMobileShell } = useMobileShellRuntime()
// Mounted only when sign-out could not sync pending changes (see useSignOut).
const signOutUnsyncedOpen = useState<boolean>('auth.signout-unsynced', () => false)
// Toasts sit above sheets (100+) and the media viewer (110/115), below confirm dialogs (160).
const toaster = computed(() => useMobileShell.value
  ? {
      position: 'top-center' as const,
      ui: { viewport: '!top-1/2 !bottom-auto -translate-y-1/2 z-[150]' }
    }
  : { position: 'bottom-right' as const, ui: { viewport: 'z-[150]' } })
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
