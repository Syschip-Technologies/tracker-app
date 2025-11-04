<script setup lang="ts">
definePageMeta({ ssr: false, appView: 'home' });
</script>

<template>
  <section class="px-3 py-6 sm:px-8 lg:px-12">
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
