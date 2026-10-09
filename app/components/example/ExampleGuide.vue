<!--
  Invariants:
  First-use example guide (web; mirrors MobileExampleGuide):
  - Concise title/subtext on the left, right action column with a centered three-quarter-height divider, sized by its widest action; all actions share that width and a lone action is not stretched vertically.
  - The relevant create action sits above a compact Hide action, including inside opened read-only example modals. A preview that already offers exploration may show only Hide.
  - Each feature keeps its own web placement and reveal behavior; My Story guides attach immediately above their memory or phase card.
-->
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
    class="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-stretch overflow-hidden bg-[color:var(--example-helper-bg)]"
    :class="placementClass"
  >
    <div class="flex min-w-0 flex-col justify-center px-4 py-3">
      <p class="font-semibold leading-snug text-default" :class="props.prominent ? 'text-sm' : 'text-[13px]'">{{ props.label }}</p>
      <p v-if="props.description" class="mt-0.5 leading-snug text-toned" :class="props.prominent ? 'text-[13px]' : 'text-xs'">{{ props.description }}</p>
    </div>

    <div class="relative flex flex-col items-stretch justify-center gap-[0.5625rem] px-[0.5625rem] py-3">
      <span aria-hidden="true" class="pointer-events-none absolute left-0 top-1/2 h-3/4 -translate-y-1/2 border-l border-default/70" />
      <AppButton
        v-if="props.actionLabel"
        size="xs"
        class="min-h-8 w-full justify-center whitespace-nowrap px-1.5 text-center text-xs leading-tight"
        @click="emit('create')"
      >
        <span>{{ props.actionLabel }}</span>
      </AppButton>
      <AppButton
        v-if="props.dismissible"
        tone="example"
        size="xs"
        class="min-h-8 w-full justify-center whitespace-nowrap px-1.5 text-center text-xs leading-tight"
        :aria-label="props.dismissLabel ?? `Hide ${props.label.toLowerCase()}`"
        @click="emit('dismiss')"
      >
        Hide
      </AppButton>
    </div>
  </div>
</template>
