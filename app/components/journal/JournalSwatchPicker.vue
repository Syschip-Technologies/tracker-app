<script setup lang="ts">
import type { JournalSwatch } from '~~/lib/domain/journal';
import { journalDotStyle } from '~~/app/utils/journalUi';

const props = defineProps<{
  modelValue: JournalSwatch;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: JournalSwatch];
}>();

const pickerOpen = ref(false);
const customModalOpen = ref(false);
const customColor = ref('#3B82F6');
const draftCustomColor = ref('#3B82F6');
const customColorBaseline = ref('#3B82F6');
const tooltipArmed = ref(false);

const HEX_SWATCH_PATTERN = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const PRESET_SWATCH_GRID: Array<{ value: JournalSwatch; label: string }> = [
  { value: 'rose', label: 'Rose' },
  { value: '#EF4444', label: 'Red' },
  { value: '#F97316', label: 'Orange' },
  { value: 'orange', label: 'Tangerine' },
  { value: 'amber', label: 'Amber' },
  { value: '#EAB308', label: 'Yellow' },
  { value: '#84CC16', label: 'Lime' },
  { value: 'lime', label: 'Leaf' },
  { value: 'emerald', label: 'Emerald' },
  { value: '#22C55E', label: 'Green' },
  { value: '#14B8A6', label: 'Teal' },
  { value: 'cyan', label: 'Cyan' },
  { value: '#06B6D4', label: 'Aqua' },
  { value: '#0EA5E9', label: 'Sky' },
  { value: 'blue', label: 'Blue' },
  { value: '#3B82F6', label: 'Cobalt' },
  { value: '#6366F1', label: 'Indigo' },
  { value: 'violet', label: 'Violet' },
  { value: '#8B5CF6', label: 'Lavender' },
  { value: '#A855F7', label: 'Purple' },
  { value: '#D946EF', label: 'Fuchsia' },
  { value: 'pink', label: 'Pink' },
  { value: '#78716C', label: 'Stone' },
  { value: '#111827', label: 'Slate' }
];

const normalizeHex = (value: string) => {
  if (!HEX_SWATCH_PATTERN.test(value)) return null;
  return `#${value.slice(1).toUpperCase()}`;
};

const normalizedValue = (value: JournalSwatch) => value.toLocaleLowerCase();
const isSelected = (value: JournalSwatch) => normalizedValue(props.modelValue) === normalizedValue(value);

watch(
  () => props.modelValue,
  (value) => {
    if (!HEX_SWATCH_PATTERN.test(value)) return;
    customColor.value = normalizeHex(value) ?? value;
  },
  { immediate: true }
);

const updateValue = (value: JournalSwatch) => {
  if (props.disabled) return;
  emit('update:modelValue', value);
};

const selectPreset = (value: JournalSwatch) => {
  updateValue(value);
  pickerOpen.value = false;
};

const openCustomPicker = () => {
  if (props.disabled) return;
  const baseline = HEX_SWATCH_PATTERN.test(props.modelValue)
    ? (normalizeHex(props.modelValue) ?? customColor.value)
    : customColor.value;
  customColorBaseline.value = baseline;
  draftCustomColor.value = baseline;
  pickerOpen.value = false;
  customModalOpen.value = true;
};

const onCustomColorDraftUpdate = (value: string | undefined) => {
  if (!value) return;
  const next = normalizeHex(value);
  if (!next) return;
  draftCustomColor.value = next;
};

const resetCustomColorDraft = () => {
  draftCustomColor.value = customColorBaseline.value;
};

const closeCustomPicker = () => {
  draftCustomColor.value = customColorBaseline.value;
  customModalOpen.value = false;
};

const saveCustomColor = () => {
  if (props.disabled) return;
  customColor.value = draftCustomColor.value;
  customColorBaseline.value = draftCustomColor.value;
  updateValue(draftCustomColor.value);
  customModalOpen.value = false;
};

watch(pickerOpen, (isOpen) => {
  if (!isOpen) {
    tooltipArmed.value = false;
  }
});

watch(customModalOpen, (isOpen) => {
  if (isOpen) return;
  draftCustomColor.value = customColorBaseline.value;
});

const armTooltips = () => {
  if (tooltipArmed.value) return;
  tooltipArmed.value = true;
};
</script>

<template>
  <UPopover v-model:open="pickerOpen" :content="{ side: 'bottom', align: 'start', sideOffset: 6 }">
    <button
      type="button"
      class="inline-flex h-9 w-11 items-center justify-center rounded-md border border-default/70 bg-default text-default transition-colors hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 disabled:cursor-not-allowed disabled:opacity-50"
      :disabled="disabled"
      aria-label="Select color"
    >
      <span class="inline-flex items-center gap-1.5">
        <span class="h-3 w-3 shrink-0 rounded-full border border-default aspect-square " :style="journalDotStyle(modelValue)" />
        <span class="sr-only">Color</span>
        <UIcon name="i-lucide-chevron-down" class="size-3 text-muted" />
      </span>
    </button>

    <template #content>
      <div class="w-[20rem] space-y-3 p-3">
        <div class="grid grid-cols-6 gap-2" @pointermove="armTooltips" @keydown="armTooltips">
          <UTooltip
            v-for="option in PRESET_SWATCH_GRID"
            :key="option.value"
            :text="option.label"
            :content="{ side: 'top' }"
            :delay-duration="110"
            :disabled="!tooltipArmed"
          >
            <button
              type="button"
              class="relative flex size-7 items-center justify-center rounded-full border focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              :class="isSelected(option.value) ? 'border-primary ring-1 ring-primary/35 shadow-sm' : 'border-default/60'"
              :aria-label="option.label"
              @click="selectPreset(option.value)"
            >
              <span class="h-3 w-3 rounded-full aspect-square" :style="journalDotStyle(option.value)" />
              <span
                v-if="isSelected(option.value)"
                class="absolute -right-0.5 -top-0.5 inline-flex h-3 w-3 items-center justify-center rounded-full bg-default text-primary aspect-square"
              >
                <UIcon name="i-lucide-check" class="h-2.5 w-2.5" />
              </span>
            </button>
          </UTooltip>
        </div>

        <div class="h-px bg-default/70" />

        <button
          type="button"
          class="inline-flex w-full items-center justify-between rounded-md border border-default/70 bg-muted/15 px-2.5 py-2 text-left text-sm font-medium text-default transition-colors hover:bg-muted/30"
          @click="openCustomPicker"
        >
          <span class="inline-flex items-center gap-2">
            <span class="h-3 w-3 rounded-full border border-black/10 dark:border-white/15 aspect-square" :style="{ backgroundColor: customColor }" />
            <span>Custom color…</span>
          </span>
          <UIcon name="i-lucide-external-link" class="size-3 text-muted" />
        </button>
      </div>
    </template>
  </UPopover>

  <UModal
    v-model:open="customModalOpen"
    title="Custom color"
    description="Pick a color for this item."
    :ui="{ content: 'w-[calc(100vw-2rem)] max-w-sm rounded-lg' }"
  >
    <template #content>
      <UCard :ui="{ root: 'w-full', header: 'p-3', body: 'space-y-3 p-3', footer: 'p-3' }">
        <template #header>
          <div class="relative flex items-center justify-center">
            <h3 class="text-base font-semibold">Custom color</h3>
            <UButton color="neutral" variant="ghost" icon="i-lucide-x" size="xs" class="absolute right-0 top-1/2 -translate-y-1/2" @click="closeCustomPicker" />
          </div>
        </template>

        <div class="flex items-center justify-center gap-3">
          <UColorPicker
            format="hex"
            size="sm"
            :model-value="draftCustomColor"
            @update:model-value="onCustomColorDraftUpdate"
          />
          <div class="inline-flex h-10 min-w-[8.75rem] items-center justify-center gap-2 rounded-md border border-default/70 bg-muted/15 px-3 text-sm text-muted">
            <span class="h-2.5 w-2.5 rounded-full border border-black/10 dark:border-white/15 aspect-square" :style="{ backgroundColor: draftCustomColor }" />
            <span>{{ draftCustomColor }}</span>
          </div>
        </div>

        <template #footer>
          <div class="flex items-center justify-between gap-2">
            <UButton color="neutral" variant="outline" class="app-soft-secondary-action" @click="resetCustomColorDraft">
              Reset
            </UButton>
            <div class="flex items-center gap-2">
              <UButton color="neutral" variant="outline" class="app-soft-secondary-action" @click="closeCustomPicker">
                Cancel
              </UButton>
              <UButton color="primary" variant="solid" class="app-soft-primary-action" @click="saveCustomColor">
                Save
              </UButton>
            </div>
          </div>
        </template>
      </UCard>
    </template>
  </UModal>
</template>
