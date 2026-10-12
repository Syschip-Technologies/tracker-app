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
  <div v-if="items.length > 0" class="flex h-4 flex-row-reverse items-center gap-1.5 leading-none">
    <span
      v-for="item in visibleItems"
      :key="item.id"
      class="inline-flex h-4 shrink-0 items-center justify-center"
      :title="item.label"
      :aria-label="item.label"
    >
      <span
        class="inline-flex size-2.5 shrink-0 rounded-full shadow-sm"
        :style="metadataDotStyle(item)"
      />
    </span>

    <span
      v-if="hiddenItems.length > 0"
      class="inline-flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full border border-default/70 px-1 font-display text-micro font-semibold leading-none text-muted"
      :title="overflowLabel"
      :aria-label="overflowLabel"
    >
      +{{ hiddenItems.length }}
    </span>
  </div>
</template>
