<script setup lang="ts">
useSeoMeta({
  title: 'Tracker App',
  description: 'A personal life logging and habit tracker app.'
})
</script>

<template>
  <UApp :toaster="{ position: 'bottom-right' }">
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
