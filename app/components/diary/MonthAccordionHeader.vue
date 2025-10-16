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
}>();

const emit = defineEmits<{
  (event: 'toggle'): void;
}>();

const counterChips = computed(() => ([
  {
    key: 'green',
    value: props.counts.green,
    classes: 'bg-green-500/15 text-green-600 dark:text-green-300'
  },
  {
    key: 'yellow',
    value: props.counts.yellow,
    classes: 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
  },
  {
    key: 'red',
    value: props.counts.red,
    classes: 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
  }
]));

const handleClick = () => {
  emit('toggle');
};
</script>

<template>
  <button
    type="button"
    class="group flex w-full items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-muted/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:gap-3.5"
    :aria-expanded="expanded"
    @click="handleClick"
  >
    <span
      class="flex h-6 w-6 items-center justify-center rounded-full bg-muted/40 text-muted transition-transform duration-200 group-focus-visible:ring-1 group-focus-visible:ring-primary/40"
      :class="expanded ? 'rotate-180' : ''"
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
        class="month-accordion-counter inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold transition-opacity"
        :class="[
          chip.classes,
          chip.value === 0 ? 'opacity-60' : ''
        ]"
      >
        {{ chip.value }}
      </span>
    </div>
  </button>
</template>
