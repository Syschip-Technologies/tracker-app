<script setup lang="ts">
definePageMeta({ layout: 'landing', ssr: true });
</script>

<template>
  <section class="space-y-8">
    <div class="text-center space-y-4">
      <h1 class="font-display text-3xl sm:text-4xl font-semibold tracking-tight">Tracker</h1>
      <p class="text-muted max-w-2xl mx-auto">A fast, joyful daily tracker for mood, habits, and notes. Built with Nuxt 4 + Nuxt UI.</p>
      <div class="flex items-center justify-center gap-3 pt-2">
        <UButton color="primary" to="/app">Open App</UButton>
        <UButton color="neutral" variant="ghost" to="/login">Sign In</UButton>
      </div>
    </div>
  </section>
</template>

