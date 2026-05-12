<script setup lang="ts">
definePageMeta({
  middleware: ['auth', 'app-warmup']
});
</script>

<template>
  <NuxtPage />
</template>
