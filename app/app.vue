<script setup lang="ts">
useSeoMeta({
  title: 'Tracker App',
  description: 'A personal life logging and habit tracker app.'
})

// Email verification is now handled by EmailVerificationAlert component
</script>

<template>
  <UApp :toaster="{ position: 'bottom-right' }">
    <ClientOnly>
      <EmailVerificationAlert />
    </ClientOnly>
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
