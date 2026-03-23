<script setup lang="ts">
const props = defineProps<{
  titleDraft: string;
  dateDraft: string;
  saveState: 'saved' | 'unsaved' | 'saving' | null;
  saving?: boolean;
}>();

const emit = defineEmits<{
  'update:titleDraft': [value: string];
  'update:dateDraft': [value: string];
  save: [];
  addDetails: [];
  openPage: [];
}>();

const { weekStartsOn } = useUserPreferences();

const saveStatus = computed(() => {
  if (!props.saveState) return null;
  if (props.saveState === 'saving') {
    return {
      label: 'Saving',
      chipClass: 'border-default/60 bg-default/65 text-muted'
    };
  }
  if (props.saveState === 'unsaved') {
    return {
      label: 'Unsaved',
      chipClass:
        'border-[color:color-mix(in_srgb,var(--journal-yellow-text)_22%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-yellow-bg)_70%,var(--ui-bg))] text-[var(--journal-yellow-text)]'
    };
  }
  return {
    label: 'Saved',
    chipClass:
      'border-[color:color-mix(in_srgb,var(--journal-green-text)_20%,transparent)] bg-[color:color-mix(in_srgb,var(--journal-green-bg)_76%,var(--ui-bg))] text-[var(--journal-green-text)]'
  };
});
</script>

<template>
  <UCard
    :ui="{
      root: 'overflow-hidden rounded-[1rem] border border-[color:color-mix(in_srgb,var(--ui-border)_70%,transparent)] bg-[color:color-mix(in_srgb,var(--ui-bg)_90%,var(--ui-bg-muted))] shadow-[0_8px_18px_rgb(15_23_42_/_0.04)] ring-1 ring-[color:color-mix(in_srgb,var(--ui-border)_28%,transparent)]',
      header: 'relative px-5 py-3.5 sm:px-6 after:pointer-events-none after:absolute after:inset-x-5 after:bottom-0 after:h-px after:bg-gradient-to-r after:from-transparent after:via-default/75 after:to-transparent sm:after:inset-x-6',
      body: 'px-5 py-5 sm:px-6'
    }"
  >
    <template #header>
      <div class="flex items-center justify-between gap-3">
        <div class="flex items-center gap-1.5">
          <UIcon name="i-lucide-flag" class="size-4 text-primary" />
          <h2 class="text-xs font-semibold uppercase tracking-[0.12em] text-default">Add Memory</h2>
          <UButton
            icon="i-lucide-arrow-up-right"
            color="neutral"
            variant="ghost"
            size="xs"
            aria-label="Open Milestones page"
            @click="emit('openPage')"
          />
        </div>
        <span
          v-if="saveStatus"
          class="inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-medium tracking-wide"
          :class="saveStatus.chipClass"
        >
          {{ saveStatus.label }}
        </span>
      </div>
    </template>

    <div class="space-y-4">
      <DatePopoverPicker
        :model-value="dateDraft"
        :week-starts-on="weekStartsOn"
        size="md"
        trigger-class="w-full justify-between"
        aria-label="Select memory date"
        @update:model-value="emit('update:dateDraft', String($event ?? ''))"
      />

      <UInput
        class="w-full"
        :model-value="titleDraft"
        placeholder="Title"
        :ui="{ base: 'rounded-[0.95rem] border-default/60 bg-default/35 px-4 py-3 shadow-none focus:border-default/80' }"
        @update:model-value="emit('update:titleDraft', String($event ?? ''))"
        @keydown.enter.prevent="emit('save')"
      />

      <div class="flex justify-end gap-2">
        <UButton
          color="primary"
          variant="solid"
          size="sm"
          class="inline-flex h-9 w-[6.3rem] items-center justify-center rounded-full px-4 text-xs font-semibold leading-none whitespace-nowrap sm:w-[6.9rem]"
          :disabled="saving || !titleDraft.trim()"
          @click="emit('save')"
        >
          {{ saving ? 'Saving…' : 'Save' }}
        </UButton>
        <UButton
          color="neutral"
          variant="soft"
          size="sm"
          class="inline-flex h-9 w-[6.3rem] items-center justify-center rounded-full px-4 text-xs font-semibold leading-none whitespace-nowrap sm:w-[6.9rem]"
          trailing-icon="i-lucide-arrow-up-right"
          @click="emit('addDetails')"
        >
          Add Details
        </UButton>
      </div>
    </div>
  </UCard>
</template>
