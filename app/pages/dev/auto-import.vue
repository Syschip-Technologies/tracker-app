<script setup lang="ts">
const count = ref(0)
const probe = useAutoImportProbe()

const inc = () => { count.value += 1 }
</script>

<template>
  <UCard class="max-w-xl mx-auto mt-10 space-y-4">
    <template #header>
      <div class="flex items-center justify-between">
        <h2 class="text-base font-semibold">Auto Import Test</h2>
        <!-- TestBadge comes from app/components/dev without explicit import -->
        <TestBadge label="Auto-imported" />
      </div>
    </template>

    <div class="space-y-2">
      <p class="text-sm text-muted">
        If you can see the badge above and this button works, auto imports are configured.
      </p>
      <UButton size="sm" @click="inc">Clicked {{ count }}</UButton>
      <p class="text-xs text-muted">Probe: {{ probe.message }} @ {{ probe.startedAt }}</p>
    </div>
  </UCard>
</template>
