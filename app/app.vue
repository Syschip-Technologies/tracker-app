<script setup lang="ts">
useSeoMeta({
  title: 'All My Days',
  description: 'A personal life logging, memory, and habit tracking app.'
})

const overlayScrollBody = { padding: 0, margin: 0 } as const;
</script>

<template>
  <UApp :toaster="{ position: 'bottom-right' }" :scroll-body="overlayScrollBody">
    <Body class="native-safe-area-root">
      <NuxtLayout>
        <NuxtPage />
      </NuxtLayout>
    </Body>
  </UApp>
</template>
