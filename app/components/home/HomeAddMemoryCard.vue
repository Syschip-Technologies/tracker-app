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
      chipClass: 'home-dashboard-pill bg-[var(--home-panel-secondary-bg)] text-[var(--home-panel-secondary-text)]'
    };
  }
  if (props.saveState === 'unsaved') {
    return {
      label: 'Unsaved',
      chipClass: 'home-dashboard-pill bg-[color:color-mix(in_srgb,var(--home-panel-orange)_18%,var(--home-panel-secondary-bg))] text-[color:color-mix(in_srgb,var(--home-panel-orange)_82%,white)]'
    };
  }
  return {
    label: 'Saved',
    chipClass: 'home-dashboard-pill bg-[color:color-mix(in_srgb,var(--home-panel-green)_18%,var(--home-panel-secondary-bg))] text-[color:color-mix(in_srgb,var(--home-panel-green)_82%,white)]'
  };
});
</script>

<template>
  <UCard
    :ui="{
      root: 'home-dashboard-card overflow-hidden rounded-[0.8rem] border border-transparent ring-0 shadow-none',
      header: 'px-5 py-3.5 sm:px-6',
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
            class="home-dashboard-secondary-button rounded-full"
            aria-label="Open Milestones page"
            @click="emit('openPage')"
          />
        </div>
        <span
          v-if="saveStatus"
          class="inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-medium tracking-wide"
          :class="saveStatus.chipClass"
        >
          {{ saveStatus.label }}
        </span>
      </div>
    </template>

    <div class="space-y-3">
      <DatePopoverPicker
        :model-value="dateDraft"
        :week-starts-on="weekStartsOn"
        size="md"
        trigger-class="home-dashboard-input w-full justify-between"
        aria-label="Select memory date"
        @update:model-value="emit('update:dateDraft', String($event ?? ''))"
      />

      <UInput
        class="w-full"
        :model-value="titleDraft"
        placeholder="Title"
        :ui="{ base: 'home-dashboard-input rounded-[0.8rem] px-4 py-3 shadow-none focus:ring-1 focus:ring-[color:color-mix(in_srgb,var(--home-panel-primary)_42%,transparent)]' }"
        @update:model-value="emit('update:titleDraft', String($event ?? ''))"
        @keydown.enter.prevent="emit('save')"
      />

      <div class="flex justify-end gap-2">
        <UButton
          color="primary"
          variant="solid"
          size="sm"
          class="home-dashboard-primary-button inline-flex h-9 w-[6.3rem] items-center justify-center rounded-full px-4 text-xs font-semibold leading-none whitespace-nowrap sm:w-[6.9rem]"
          :disabled="saving || !titleDraft.trim()"
          @click="emit('save')"
        >
          {{ saving ? 'Saving…' : 'Save' }}
        </UButton>
        <UButton
          color="neutral"
          variant="soft"
          size="sm"
          class="home-dashboard-secondary-button inline-flex h-9 w-[6.3rem] items-center justify-center rounded-full px-4 text-xs font-semibold leading-none whitespace-nowrap sm:w-[6.9rem]"
          trailing-icon="i-lucide-arrow-up-right"
          @click="emit('addDetails')"
        >
          Add Details
        </UButton>
      </div>
    </div>
  </UCard>
</template>
