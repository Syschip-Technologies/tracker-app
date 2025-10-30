<script setup lang="ts">
definePageMeta({
  middleware: 'auth',
  ssr: false
});

const route = useRoute();
const showChild = computed(() => import.meta.client ? (route.path.startsWith('/app/') && route.path !== '/app') : false);
</script>

<template>
  <!-- Render nested child pages like /app/diary under the /app parent -->
  <section v-if="showChild" class="px-0 py-0">
    <NuxtPage />
  </section>

  <!-- Home content for /app route only -->
  <section v-else class="px-3 py-6 sm:px-8 lg:px-12">
    <UCard>
      <template #header>
        <h1 class="font-display text-xl font-semibold tracking-tight">Home</h1>
      </template>
      <p class="text-sm text-muted leading-relaxed">
        Welcome to your tracker. Use the sidebar to open Diary, Habits and other views. This Home view will soon surface quick stats and highlights.
      </p>
    </UCard>
  </section>
</template>
