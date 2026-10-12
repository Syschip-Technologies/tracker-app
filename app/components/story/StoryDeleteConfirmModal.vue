<script setup lang="ts">
type DeleteTarget = {
  kind: 'phase' | 'event';
  id: string;
  title: string;
};

const props = defineProps<{
  open: boolean;
  target: DeleteTarget | null;
  loading?: boolean;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  confirm: [target: DeleteTarget];
}>();

const modalOpen = computed({
  get: () => props.open,
  set: (value) => emit('update:open', value)
});

const targetLabel = computed(() => props.target?.title?.trim() || `this ${props.target?.kind ?? 'item'}`);
const kindLabel = computed(() => (props.target?.kind === 'phase' ? 'phase' : 'memory'));

function onConfirm() {
  if (!props.target) return;
  emit('confirm', props.target);
}
</script>

<template>
  <UModal
    v-model:open="modalOpen"
    :title="`Delete ${targetLabel}?`"
    :description="`This permanently removes this ${kindLabel}.`"
    :ui="{
      overlay: 'z-[100]',
      content: 'app-modal-content z-[105] w-[calc(100vw-2rem)] max-w-sm'
    }"
  >
    <template #content>
      <UCard :ui="{ root: 'app-modal-card' }">
        <template #header>
          <div class="flex items-start gap-3 py-2">
            <div class="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-error/10 text-error">
              <UIcon name="i-lucide-trash-2" class="size-4" />
            </div>
            <div class="min-w-0">
              <h3 class="text-base font-semibold text-highlighted">
                Delete {{ targetLabel }}?
              </h3>
              <p class="mt-0.5 text-sm text-muted">
                This will permanently delete this {{ kindLabel }}. This action cannot be undone.
              </p>
            </div>
          </div>
        </template>

        <template #footer>
          <div class="flex justify-end gap-2">
            <AppButton
              tone="secondary"
              :disabled="loading"
              @click="modalOpen = false"
            >
              Cancel
            </AppButton>
            <AppButton
              tone="danger"
              icon="i-lucide-trash-2"
              :loading="loading"
              :disabled="!target"
              @click="onConfirm"
            >
              Delete
            </AppButton>
          </div>
        </template>
      </UCard>
    </template>
  </UModal>
</template>
