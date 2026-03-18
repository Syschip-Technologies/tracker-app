<script setup lang="ts">
const props = defineProps<{
  titleDraft: string;
  dateDraft: string;
  saving?: boolean;
}>();

const emit = defineEmits<{
  'update:titleDraft': [value: string];
  'update:dateDraft': [value: string];
  save: [];
  addDetails: [];
}>();

const { weekStartsOn } = useUserPreferences();
</script>

<template>
  <UCard
    :ui="{
      root: 'overflow-hidden rounded-[0.95rem] border-default/55 bg-[color-mix(in_srgb,var(--ui-bg)_94%,rgb(255_255_255_/_0.44))] shadow-[0_1px_0_rgb(255_255_255_/_0.38)]',
      header: 'border-b border-default/50 px-5 py-3.5 sm:px-6',
      body: 'px-5 py-4 sm:px-6'
    }"
  >
    <template #header>
      <div class="flex items-center justify-between gap-3">
        <h2 class="text-sm font-semibold tracking-wide text-default">Add Memory</h2>
      </div>
    </template>

    <div class="space-y-3.5">
      <DatePopoverPicker
        :model-value="dateDraft"
        :week-starts-on="weekStartsOn"
        size="sm"
        trigger-class="w-full"
        aria-label="Select memory date"
        @update:model-value="emit('update:dateDraft', String($event ?? ''))"
      />

      <UInput
        :model-value="titleDraft"
        placeholder="Title"
        :ui="{ base: 'rounded-[0.95rem] border-default/60 bg-default/35 px-4 py-2.5 shadow-none focus:border-default/80' }"
        @update:model-value="emit('update:titleDraft', String($event ?? ''))"
        @keydown.enter.prevent="emit('save')"
      />

      <div class="flex items-center justify-between gap-2">
        <UButton
          color="primary"
          variant="solid"
          size="sm"
          :disabled="saving || !titleDraft.trim()"
          @click="emit('save')"
        >
          {{ saving ? 'Adding…' : 'Add' }}
        </UButton>
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          trailing-icon="i-lucide-arrow-up-right"
          @click="emit('addDetails')"
        >
          Add Details
        </UButton>
      </div>
    </div>
  </UCard>
</template>
