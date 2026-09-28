<script setup lang="ts">
const props = withDefaults(defineProps<{
  label: string;
  actionLabel?: string;
  description?: string;
  dismissible?: boolean;
  dismissLabel?: string;
  placement?: 'attached-header' | 'attached-footer' | 'standalone';
  prominent?: boolean;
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
    class="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(6.25rem,auto)] items-stretch overflow-hidden bg-[color:var(--example-helper-bg)]"
    :class="placementClass"
  >
    <div class="flex min-w-0 flex-col justify-center px-4 py-3">
      <p class="font-semibold leading-snug text-default" :class="props.prominent ? 'text-sm' : 'text-[13px]'">{{ props.label }}</p>
      <p v-if="props.description" class="mt-0.5 leading-snug text-toned" :class="props.prominent ? 'text-[13px]' : 'text-xs'">{{ props.description }}</p>
    </div>

    <div class="flex min-w-[6.25rem] flex-col justify-center gap-1.5 border-l border-default/70 px-1.5 py-2">
      <AppButton
        v-if="props.actionLabel"
        size="xs"
        class="min-h-8 w-full justify-center px-1.5 text-center text-xs leading-tight"
        @click="emit('create')"
      >
        <span class="whitespace-normal">{{ props.actionLabel }}</span>
      </AppButton>
      <AppButton
        v-if="props.dismissible"
        tone="example"
        size="xs"
        class="min-h-8 w-full justify-center px-1.5 text-center text-xs leading-tight"
        :aria-label="props.dismissLabel ?? `Hide ${props.label.toLowerCase()}`"
        @click="emit('dismiss')"
      >
        Hide
      </AppButton>
    </div>
  </div>
</template>
