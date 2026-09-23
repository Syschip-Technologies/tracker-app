<script setup lang="ts">
import type { Habit } from '~~/lib/domain/habits';

const props = defineProps<{ open: boolean; habit: Habit | null; loading: boolean; error?: string | null }>();
const emit = defineEmits<{ close: []; confirm: [] }>();
const { useMobileShell } = useMobileShellRuntime();
const title = computed(() => `Archive ${props.habit?.title ?? 'habit'}?`);
const description = 'Reminders pause. Your history stays and you can restore this habit anytime.';
</script>

<template>
  <MobileConfirmDialog
    v-if="useMobileShell" :open="open" :title="title" :description="description"
    confirm-label="Archive habit" confirm-icon="" confirm-color="primary" :loading="loading"
    @update:open="(value) => { if (!value) emit('close'); }" @confirm="emit('confirm')"
  />
  <UModal
    v-else :open="open" :title="title"
    :dismissible="!loading"
    :ui="{ overlay: 'z-[80]', content: 'z-[85] w-[calc(100vw-2rem)] max-w-md', header: 'p-5 pb-3', body: 'px-5 py-0', footer: 'p-5 pt-4' }"
    @update:open="(value) => { if (!value) emit('close'); }"
  >
    <template #header>
      <div class="flex items-start gap-3 pr-8">
        <div class="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
          <UIcon name="i-lucide-archive" class="size-4" aria-hidden="true" />
        </div>
        <div class="min-w-0">
          <h3 class="text-base font-semibold text-highlighted">{{ title }}</h3>
          <p class="mt-1 text-sm leading-relaxed text-muted">{{ description }}</p>
        </div>
      </div>
    </template>
    <template v-if="error" #body>
      <p role="alert" class="text-sm text-error">{{ error }}</p>
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap justify-end gap-2">
        <UButton color="neutral" variant="outline" :disabled="loading" @click="emit('close')">Cancel</UButton>
        <UButton color="primary" :loading="loading" :disabled="!habit || loading" @click="emit('confirm')">Archive habit</UButton>
      </div>
    </template>
  </UModal>
</template>
