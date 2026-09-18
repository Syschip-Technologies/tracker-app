<script setup lang="ts">
import type { StoryDateInput } from '~~/lib/domain/storyDates';
import type { StoryIngestionItem } from '~~/lib/domain/storyIngestion';

const props = withDefaults(defineProps<{
  item: StoryIngestionItem;
  mobile?: boolean;
  issueText?: string;
}>(), {
  mobile: false,
  issueText: ''
});

const emit = defineEmits<{
  'update-title': [value: string];
  'update-event-date': [value: StoryDateInput | null];
  'update-start-date': [value: StoryDateInput | null];
  'update-end-date': [value: StoryDateInput | null];
  'update-category': [value: string | null];
  'request-kind': [kind: 'phase' | 'memory'];
  'update-phase-end-state': [value: unknown];
  'update-description': [value: unknown];
}>();
</script>

<template>
  <div :class="props.mobile ? 'space-y-4' : 'space-y-5'">
    <div>
      <label class="mb-2 block font-semibold" :class="props.mobile ? 'text-[13px] text-[color:var(--mobile-ledger-heading)]' : 'text-sm text-highlighted'">Title</label>
      <UInput
        :model-value="props.item.title"
        maxlength="120"
        class="w-full ph-no-capture"
        placeholder="Title"
        :ui="props.mobile ? { base: 'min-h-11' } : undefined"
        @update:model-value="emit('update-title', String($event ?? ''))"
      />
    </div>

    <div>
      <div class="mb-2 flex items-center gap-1.5">
        <label class="block font-semibold" :class="props.mobile ? 'text-[13px] text-[color:var(--mobile-ledger-heading)]' : 'text-sm text-highlighted'">Kind</label>
        <UTooltip text="Memory: A single dated moment. Phase: A period or chapter with a date range." :content="{ side: 'top' }">
          <span class="inline-flex cursor-pointer text-muted transition-colors hover:text-highlighted" tabindex="0" role="img" aria-label="Kind details">
            <UIcon name="i-lucide-info" class="size-3.5" />
          </span>
        </UTooltip>
      </div>
      <MobileSegmentedControl
        v-if="props.mobile"
        :model-value="props.item.kind"
        :items="[{ label: 'Memory', value: 'memory', icon: 'i-lucide-camera' }, { label: 'Phase', value: 'phase', icon: 'i-lucide-split' }]"
        aria-label="Story item kind"
        block
        compact
        @update:model-value="emit('request-kind', $event)"
      />
      <div
        v-else
        class="inline-flex max-w-full rounded-lg bg-default/70 p-1 ring-1 ring-default"
      >
        <UTooltip text="A single moment, milestone, or event that happened on a date." :content="{ side: 'top' }">
          <button
            type="button"
            class="flex items-center gap-1.5 rounded-md font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            :class="[
              'min-h-8 px-3 py-1.5 text-xs',
              props.item.kind === 'memory' ? 'bg-primary text-inverted shadow-xs' : 'text-muted hover:text-highlighted'
            ]"
            :aria-pressed="props.item.kind === 'memory'"
            @click="emit('request-kind', 'memory')"
          >
            <UIcon name="i-lucide-camera" class="size-3.5" />
            <span>Memory</span>
          </button>
        </UTooltip>
        <UTooltip text="A continuous chapter, era, or period of life with a date range." :content="{ side: 'top' }">
          <button
            type="button"
            class="flex items-center gap-1.5 rounded-md font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            :class="[
              'min-h-8 px-3 py-1.5 text-xs',
              props.item.kind === 'phase' ? 'bg-primary text-inverted shadow-xs' : 'text-muted hover:text-highlighted'
            ]"
            :aria-pressed="props.item.kind === 'phase'"
            @click="emit('request-kind', 'phase')"
          >
            <UIcon name="i-lucide-split" class="size-3.5" />
            <span>Phase</span>
          </button>
        </UTooltip>
      </div>
    </div>

    <StorySetupDateField
      v-if="props.item.kind === 'memory'"
      :model-value="props.item.eventDate"
      label="Date"
      :mobile="props.mobile"
      @update:model-value="emit('update-event-date', $event)"
    />
    <template v-else>
      <StorySetupDateField :model-value="props.item.startDate" label="Start date" :mobile="props.mobile" @update:model-value="emit('update-start-date', $event)" />
      <div>
        <label class="mb-2 block font-semibold" :class="props.mobile ? 'text-[13px] text-[color:var(--mobile-ledger-heading)]' : 'text-sm text-highlighted'">Phase end</label>
        <USelect
          :model-value="props.item.phaseEndState ?? undefined"
          :items="[{ label: 'Ongoing', value: 'ongoing' }, { label: 'Ended', value: 'ended' }, { label: 'Not sure', value: 'unknown' }]"
          value-key="value"
          label-key="label"
          :class="props.mobile ? 'w-full' : 'w-fit min-w-36'"
          :ui="props.mobile ? { base: 'min-h-11' } : undefined"
          @update:model-value="emit('update-phase-end-state', $event)"
        />
      </div>
      <StorySetupDateField
        v-if="props.item.phaseEndState === 'ended'"
        :model-value="props.item.endDate"
        label="End date"
        :mobile="props.mobile"
        @update:model-value="emit('update-end-date', $event)"
      />
    </template>

    <div>
      <label class="mb-2 block font-semibold" :class="props.mobile ? 'text-[13px] text-[color:var(--mobile-ledger-heading)]' : 'text-sm text-highlighted'">Category</label>
      <div class="w-full" :class="props.mobile ? '' : 'max-w-xs'">
        <StoryCategoryPicker :model-value="props.item.categoryId" @update:model-value="emit('update-category', $event)" />
      </div>
    </div>

    <div>
      <label class="mb-2 block font-semibold" :class="props.mobile ? 'text-[13px] text-[color:var(--mobile-ledger-heading)]' : 'text-sm text-highlighted'">Description</label>
      <UTextarea
        :model-value="props.item.description ?? ''"
        maxlength="2000"
        :rows="4"
        autoresize
        class="w-full ph-no-capture"
        placeholder="Add additional details or memories..."
        :ui="props.mobile ? { base: 'min-h-28' } : undefined"
        @update:model-value="emit('update-description', $event)"
      />
    </div>

    <div
      v-if="props.issueText"
      class="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-700 dark:text-amber-400"
      :class="props.mobile ? 'text-[13px]' : 'text-sm'"
      role="alert"
      aria-live="polite"
    >
      <UIcon name="i-lucide-alert-triangle" class="mt-0.5 size-4 shrink-0 text-amber-500" />
      <p class="min-w-0 flex-1 leading-5">{{ props.issueText }}</p>
    </div>
  </div>
</template>
