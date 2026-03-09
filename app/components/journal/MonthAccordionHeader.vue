<script setup lang="ts">

type MonthCounts = {
  green: number;
  yellow: number;
  red: number;
};

const props = defineProps<{
  label: string;
  counts: MonthCounts;
  isEmpty: boolean;
  expanded: boolean;
  isCurrent?: boolean;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  (event: 'toggle'): void;
}>();

const counterChips = computed(() => ([
  { key: 'green', value: props.counts.green },
  { key: 'yellow', value: props.counts.yellow },
  { key: 'red', value: props.counts.red }
]));

const moodStyle = (key: string) => {
  if (key === 'green') {
    return {
      backgroundColor: 'var(--journal-green-bg)',
      color: 'var(--journal-green-fg)'
    } as Record<string, string>;
  }
  if (key === 'yellow') {
    return {
      backgroundColor: 'var(--journal-yellow-bg)',
      color: 'var(--journal-yellow-fg)'
    } as Record<string, string>;
  }
  if (key === 'red') {
    return {
      backgroundColor: 'var(--journal-red-bg)',
      color: 'var(--journal-red-fg)'
    } as Record<string, string>;
  }
  return {} as Record<string, string>;
};

const handleClick = () => {
  if (props.disabled) {
    return;
  }
  emit('toggle');
};
</script>

<template>
  <button
    type="button"
    class="group flex w-full items-center gap-3 rounded-xl py-1.5 transition-colors sm:gap-3.5"
    :class="[
      props.disabled
        ? 'cursor-default opacity-95'
        : 'hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40'
    ]"
    :aria-expanded="expanded"
    :aria-disabled="props.disabled"
    :tabindex="props.disabled ? -1 : 0"
    @click="handleClick"
  >
    <span
      v-if="!props.disabled"
      class="flex h-6 w-6 items-center justify-center rounded-full bg-muted/40 text-muted transition-transform duration-200 group-focus-visible:ring-1 group-focus-visible:ring-primary/40"
      :class="expanded && !props.disabled ? 'rotate-180' : ''"
    >
      <UIcon name="i-lucide-chevron-down" class="h-4 w-4" />
    </span>

    <span
      class="month-accordion-header text-base font-semibold tracking-tight"
      :class="[
        isEmpty ? 'text-muted' : 'text-default',
        isCurrent ? 'text-default' : ''
      ]"
    >
      {{ label }}
    </span>

    <div
      v-if="!isEmpty"
      class="flex items-center gap-2 pl-1"
    >
      <span
        v-for="chip in counterChips"
        :key="chip.key"
        class="month-accordion-counter inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold transition-opacity backdrop-blur-[2px]"
        :style="moodStyle(chip.key)"
        :class="chip.value === 0 ? 'opacity-60' : ''"
      >
        {{ chip.value }}
      </span>
    </div>
  </button>
</template>
