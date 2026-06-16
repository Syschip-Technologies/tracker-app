<script setup lang="ts">
useSeoMeta({
  title: 'Tracker App',
  description: 'A personal life logging and habit tracker app.'
})

const overlayScrollBody = { padding: 0, margin: 0 } as const;
</script>

<template>
  <UApp :toaster="{ position: 'bottom-right' }" :scroll-body="overlayScrollBody">
    <Body>
      <NuxtLayout>
        <NuxtPage />
      </NuxtLayout>
    </Body>
  </UApp>
</template>
