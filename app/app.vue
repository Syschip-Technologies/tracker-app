<script setup lang="ts">
// Share previews need an absolute image URL; the request origin keeps preview and production on their own host.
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
useHead({
  link: [
    { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico?v=3' },
    { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32x32.png?v=3' },
    { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png?v=3' }
  ]
})
</script>

<template>
  <UApp :toaster="{ position: 'bottom-right' }">
    <Body>
      <NuxtLayout>
        <NuxtPage />
      </NuxtLayout>
    </Body>
  </UApp>
</template>
