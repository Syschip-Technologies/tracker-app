<script setup lang="ts">
import type { JournalMetadataItem } from '~~/lib/domain/journal';
import { journalDotStyle, journalSwatchColorValue } from '~~/app/utils/journalUi';

const props = withDefaults(defineProps<{
  items: JournalMetadataItem[];
  maxVisible?: number;
}>(), {
  maxVisible: 5
});

const visibleItems = computed(() => props.items.slice(0, props.maxVisible));
const hiddenItems = computed(() => props.items.slice(props.maxVisible));
const overflowLabel = computed(() => hiddenItems.value.map((item) => item.label).join(', '));
const metadataDotStyle = (item: JournalMetadataItem) => ({
  ...journalDotStyle(item.swatch),
  borderColor: `color-mix(in srgb, ${journalSwatchColorValue(item.swatch)} 68%, transparent)`,
  boxShadow: '0 1px 2px rgba(15, 23, 42, 0.12)'
});
</script>

<template>
  <div v-if="items.length > 0" class="flex h-4.5 flex-row-reverse items-center gap-1 leading-none">
    <UTooltip
      v-for="item in visibleItems"
      :key="item.id"
      :text="item.label"
      :content="{ side: 'top' }"
    >
      <span class="inline-flex h-4.5 shrink-0 items-center justify-center">
        <span
          class="inline-flex size-2.5 shrink-0 rounded-full border shadow-sm"
          :style="metadataDotStyle(item)"
        />
      </span>
    </UTooltip>

    <UTooltip
      v-if="hiddenItems.length > 0"
      :text="overflowLabel"
      :content="{ side: 'top', align: 'end' }"
    >
      <span class="inline-flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full border border-default/70 px-1 text-[9px] font-semibold leading-none text-muted">
        +{{ hiddenItems.length }}
      </span>
    </UTooltip>
  </div>
</template>
