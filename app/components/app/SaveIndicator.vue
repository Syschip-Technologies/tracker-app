<script setup lang="ts">

const props = defineProps<{ status: string }>();

const indicator = computed(() => {
  switch (props.status) {
    case 'Saved':
      return { label: 'Saved', colorVar: 'var(--ui-success)' };
    case 'Saving…':
      return { label: 'Saving…', colorVar: 'var(--ui-warning)' };
    case 'Error saving':
      return { label: 'Error saving', colorVar: 'var(--ui-danger)' };
    default:
      return { label: props.status, colorVar: 'var(--ui-warning)' };
  }
});
</script>

<template>
  <div class="inline-flex min-w-[130px] items-center justify-end">
    <UBadge
      color="neutral"
      variant="soft"
      size="md"
      :ui="{
        base: 'inline-flex items-center gap-1.5',
        rounded: 'rounded-full',
        font: 'font-medium',
        padding: 'px-3 py-1'
      }"
    >
      <span class="h-2 w-2 rounded-full" :style="{ backgroundColor: indicator.colorVar }" />
      <span>{{ indicator.label }}</span>
    </UBadge>
  </div>
</template>
