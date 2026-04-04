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
      root: 'home-dashboard-card overflow-hidden rounded-[1rem] border border-transparent ring-0 shadow-none',
      header: 'relative px-5 py-3.5 sm:px-6 after:pointer-events-none after:absolute after:inset-x-5 after:bottom-0 after:h-px after:bg-[var(--home-panel-divider)] sm:after:inset-x-6',
      body: '-my-2 -mx-1'
    }"
  >
    <template #header>
      <div class="flex items-center justify-between gap-3">
        <div class="flex items-center gap-1">
          <UIcon name="i-lucide-flag" class="size-4 mr-1" />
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
        input-class="home-dashboard-input rounded-[0.95rem] px-4 py-3 shadow-none !ring-0 !bg-[var(--home-panel-input-bg)] hover:!bg-[var(--home-panel-input-bg)] focus:!bg-[var(--home-panel-input-bg)]"
        aria-label="Select memory date"
        @update:model-value="emit('update:dateDraft', String($event ?? ''))"
      />

      <UInput
        class="w-full"
        :model-value="titleDraft"
        placeholder="Title"
        :ui="{ base: 'home-dashboard-input rounded-[0.95rem] px-4 py-3 shadow-none focus:ring-1 focus:ring-default/15' }"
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
          variant="ghost"
          size="sm"
          class="home-secondary-action inline-flex h-9 w-[6.3rem] items-center justify-center rounded-full px-4 text-xs font-semibold leading-none whitespace-nowrap sm:w-[6.9rem]"
          trailing-icon="i-lucide-arrow-up-right"
          @click="emit('addDetails')"
        >
          Add Details
        </UButton>
      </div>
    </div>
  </UCard>
</template>
