<script setup lang="ts">
import { JOURNAL_SWATCH_OPTIONS, type JournalSwatch } from '~~/lib/domain/journal';
import { journalDotStyle } from '~~/app/utils/journalUi';

const props = defineProps<{
  modelValue: JournalSwatch;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: JournalSwatch];
}>();

const updateValue = (value: JournalSwatch) => {
  if (props.disabled) return;
  emit('update:modelValue', value);
};
</script>

<template>
  <div class="flex flex-wrap items-center gap-1.5">
    <UTooltip
      v-for="option in JOURNAL_SWATCH_OPTIONS"
      :key="option.value"
      :text="option.label"
      :content="{ side: 'top' }"
    >
      <button
        type="button"
        class="flex size-8 items-center justify-center rounded-full border transition-transform hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
        :class="modelValue === option.value ? 'border-default shadow-sm' : 'border-default/60'"
        :disabled="disabled"
        @click="updateValue(option.value)"
      >
        <span class="size-4 rounded-full" :style="journalDotStyle(option.value)" />
      </button>
    </UTooltip>
  </div>
</template>
