<script setup lang="ts">
import type { Habit } from '~~/lib/domain/habits';

const props = defineProps<{
  open: boolean;
  habit: Habit | null;
  loading?: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
  (e: 'confirm', habit: Habit): void;
}>();

const modalOpen = computed({
  get: () => props.open,
  set: (v) => emit('update:open', v)
});

const title = computed(() => props.habit?.title ?? 'this habit');

const onConfirm = () => {
  if (!props.habit) return;
  emit('confirm', props.habit);
};
</script>

<template>
  <UModal
    v-model:open="modalOpen"
    :title="`Delete ${title}?`"
    :description="`This permanently removes ${title} and its history.`"
    :ui="{
      overlay: 'z-[80]',
      content: 'app-modal-content z-[85] w-[calc(100vw-2rem)] max-w-sm'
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
              <h3 class="text-base font-semibold text-highlighted">Delete {{ title }}?</h3>
              <p class="mt-0.5 text-sm text-muted">
                This will permanently delete <span class="font-medium text-default">{{ title }}</span> and its history.
              </p>
            </div>
          </div>
        </template>

        <template #footer>
          <div class="flex justify-end gap-2">
            <AppButton tone="secondary" :disabled="loading" @click="modalOpen = false">
              Cancel
            </AppButton>
            <AppButton tone="danger" icon="i-lucide-trash-2" :loading="loading" :disabled="!habit" @click="onConfirm">
              Delete
            </AppButton>
          </div>
        </template>
      </UCard>
    </template>
  </UModal>
</template>
