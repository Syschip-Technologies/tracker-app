<script setup lang="ts">
defineProps<{ pending: boolean }>()
</script>

<template>
  <p v-if="pending" role="status" class="text-xs text-muted">Saved on this device. Waiting to sync.</p>
</template>
