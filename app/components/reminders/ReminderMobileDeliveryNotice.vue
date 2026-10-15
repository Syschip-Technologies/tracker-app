<script setup lang="ts">
defineProps<{ deliveryOptIn?: boolean }>()
</script>

<template>
  <div
    class="-mx-5 -mb-5 flex items-center justify-center gap-2 rounded-b-md border-t border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-note text-amber-700 dark:text-amber-400"
  >
    <UIcon name="i-lucide-alert-triangle" class="size-3.5 shrink-0 text-amber-500" />
    <span class="font-normal">
      {{ deliveryOptIn ? 'Receive reminders in the iOS or Android app.' : 'Enable notifications in the iOS or Android app to receive reminders.' }}
    </span>
  </div>
</template>
