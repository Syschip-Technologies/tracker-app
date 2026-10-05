<script setup lang="ts">
defineProps<{ deliveryOptIn?: boolean }>()
</script>

<template>
  <UAlert
    color="warning"
    variant="soft"
    :title="deliveryOptIn ? 'Receive reminders in the iOS or Android app.' : 'Enable notifications in the iOS or Android app to receive reminders.'"
    :ui="{ title: 'text-center text-xs font-normal whitespace-normal', wrapper: 'min-w-0' }"
  />
</template>
