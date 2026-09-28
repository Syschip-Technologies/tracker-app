<script setup lang="ts">
const props = withDefaults(defineProps<{
  label: string;
  actionLabel?: string;
  description?: string;
  dismissible?: boolean;
  dismissLabel?: string;
  placement?: 'attached-header' | 'attached-footer' | 'standalone';
}>(), {
  placement: 'standalone'
});

const emit = defineEmits<{
  create: [];
  dismiss: [];
}>();

const placementClass = computed(() => {
  switch (props.placement) {
    case 'attached-header':
      return 'rounded-t-md border border-b-0 border-default/70';
    case 'attached-footer':
      return 'rounded-b-md border border-t-0 border-default/70 shadow-lg';
    default:
      return 'rounded-md border border-default/70 shadow-sm';
  }
});
</script>

<template>
  <div
    class="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(6.5rem,auto)] items-stretch overflow-hidden bg-[color:var(--example-helper-bg)]"
    :class="placementClass"
  >
    <div class="flex min-w-0 flex-col justify-center px-4 py-3">
      <p class="text-[13px] font-semibold leading-snug text-default">{{ props.label }}</p>
      <p v-if="props.description" class="mt-0.5 text-xs leading-snug text-toned">{{ props.description }}</p>
    </div>

    <div class="flex min-w-[6.5rem] flex-col justify-center gap-1.5 border-l border-default/70 p-2">
      <AppButton
        v-if="props.actionLabel"
        size="xs"
        class="min-h-8 w-full justify-center px-2 text-center text-xs leading-tight"
        @click="emit('create')"
      >
        <span class="whitespace-normal">{{ props.actionLabel }}</span>
      </AppButton>
      <AppButton
        v-if="props.dismissible"
        tone="example"
        size="xs"
        class="min-h-8 w-full justify-center px-2 text-center text-xs leading-tight"
        :aria-label="props.dismissLabel ?? `Hide ${props.label.toLowerCase()}`"
        @click="emit('dismiss')"
      >
        Hide
      </AppButton>
    </div>
  </div>
</template>
