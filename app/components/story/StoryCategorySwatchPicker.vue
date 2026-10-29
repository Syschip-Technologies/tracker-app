<script setup lang="ts">
import type { JournalPresetSwatch } from '~~/lib/domain/journal';
import { STORY_CATEGORY_SWATCH_OPTIONS } from '~~/lib/domain/story';

const props = defineProps<{
  modelValue: JournalPresetSwatch;
  disabledValues?: JournalPresetSwatch[];
}>();

const emit = defineEmits<{
  'update:modelValue': [value: JournalPresetSwatch];
}>();

const open = ref(false);
const unavailableSwatches = computed(() => new Set(props.disabledValues ?? []));
const swatchColor = (swatch: JournalPresetSwatch) => `var(--story-phase-${swatch}-500)`;
const isUnavailable = (swatch: JournalPresetSwatch) => (
  swatch !== props.modelValue && unavailableSwatches.value.has(swatch)
);

function selectSwatch(swatch: JournalPresetSwatch) {
  if (isUnavailable(swatch)) return;
  emit('update:modelValue', swatch);
  open.value = false;
}
</script>

<template>
  <UPopover v-model:open="open" :content="{ side: 'bottom', align: 'start', sideOffset: 6, collisionPadding: 12 }">
    <button
      type="button"
      class="inline-flex h-9 w-11 shrink-0 items-center justify-center rounded-md border border-default/70 bg-default text-default transition-colors hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
      aria-label="Select category color"
    >
      <span class="inline-flex items-center gap-1.5">
        <span
          class="size-3 shrink-0 rounded-full border border-black/8 dark:border-white/15"
          :style="{ backgroundColor: swatchColor(modelValue) }"
        />
        <UIcon name="i-lucide-chevron-down" class="size-3 text-muted" />
      </span>
    </button>

    <template #content>
      <div class="w-[16rem] p-3">
        <div class="grid grid-cols-7 gap-2">
          <button
            v-for="option in STORY_CATEGORY_SWATCH_OPTIONS"
            :key="option.value"
            type="button"
            class="relative flex size-7 items-center justify-center rounded-full border transition-[opacity,transform,border-color] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
            :class="[
              modelValue === option.value
                ? 'border-[color:var(--ui-text-highlighted)] ring-1 ring-[color:var(--ui-text-highlighted)]/30'
                : 'border-default/60',
              isUnavailable(option.value)
                ? 'cursor-not-allowed opacity-25 grayscale'
                : 'hover:scale-105'
            ]"
            :disabled="isUnavailable(option.value)"
            :aria-label="isUnavailable(option.value) ? `${option.label} is already used` : option.label"
            :title="isUnavailable(option.value) ? `${option.label} is already used` : option.label"
            @click="selectSwatch(option.value)"
          >
            <span
              class="size-3 rounded-full border border-black/8 dark:border-white/15"
              :style="{ backgroundColor: swatchColor(option.value) }"
            />
            <span
              v-if="modelValue === option.value"
              class="absolute -right-0.5 -top-0.5 inline-flex size-3 items-center justify-center rounded-full bg-default text-primary"
            >
              <UIcon name="i-lucide-check" class="size-[70%]" />
            </span>
          </button>
        </div>
      </div>
    </template>
  </UPopover>
</template>
