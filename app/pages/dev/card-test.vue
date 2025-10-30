<script setup lang="ts">
definePageMeta({ ssr: false });
</script>

<template>
  <div class="min-h-[60vh] flex items-center justify-center p-8">
    <UCard class="max-w-lg w-full">
      <template #header>
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-archive" class="size-5 text-muted" />
          <h2 class="text-base font-semibold">Deprecated Test Page</h2>
        </div>
      </template>
      <p class="text-sm text-muted leading-relaxed">
        The dynamic ExpandableCard dev test has been retired. This route remains as a placeholder for
        future demos. If you no longer need it, the route can be safely removed.
      </p>
    </UCard>
  </div>
  
</template>
