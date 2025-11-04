<script setup lang="ts">
definePageMeta({
  middleware: 'auth',
  ssr: false
});
</script>

<template>
  <Suspense>
    <template #default>
      <NuxtPage />
    </template>
    <template #fallback>
      <!-- Neutral skeleton while leaf view is loading -->
      <div class="px-3 py-6 sm:px-8 lg:px-12">
        <div class="space-y-4">
          <USkeleton class="h-6 w-40" />
          <USkeleton class="h-24 w-full" />
          <USkeleton class="h-24 w-full" />
        </div>
      </div>
    </template>
  </Suspense>
</template>
