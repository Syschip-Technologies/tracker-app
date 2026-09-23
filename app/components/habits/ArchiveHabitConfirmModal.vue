<script setup lang="ts">
import type { Habit } from '~~/lib/domain/habits';

const props = defineProps<{ open: boolean; habit: Habit | null; loading: boolean; error?: string | null }>();
const emit = defineEmits<{ close: []; confirm: [] }>();
const { useMobileShell } = useMobileShellRuntime();
const title = computed(() => `Archive ${props.habit?.title ?? 'habit'}?`);
const description = 'It will leave your active habits and stop reminders. Your logged history stays. You can restore it later; enabled reminders may resume.';
</script>

<template>
  <MobileConfirmDialog
    v-if="useMobileShell" :open="open" :title="title" :description="description"
    confirm-label="Archive habit" confirm-icon="i-lucide-archive" confirm-color="primary" :loading="loading"
    @update:open="(value) => { if (!value) emit('close'); }" @confirm="emit('confirm')"
  />
  <UModal
    v-else :open="open" :title="title" :description="description"
    :dismissible="!loading"
    :ui="{ overlay: 'z-[80]', content: 'z-[85] w-[calc(100vw-2rem)] max-w-md' }"
    @update:open="(value) => { if (!value) emit('close'); }"
  >
    <template #body>
      <p v-if="error" role="alert" class="text-sm text-error">{{ error }}</p>
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap justify-end gap-2">
        <UButton color="neutral" variant="outline" :disabled="loading" @click="emit('close')">Cancel</UButton>
        <UButton color="primary" icon="i-lucide-archive" :loading="loading" :disabled="!habit || loading" @click="emit('confirm')">Archive habit</UButton>
      </div>
    </template>
  </UModal>
</template>
