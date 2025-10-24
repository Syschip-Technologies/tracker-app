<script setup lang="ts">
useSeoMeta({
  title: 'Tracker App',
  description: 'A personal life logging and habit tracker app.'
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
