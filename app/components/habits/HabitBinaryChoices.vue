<script setup lang="ts">
const props = defineProps<{
  value: 'done' | 'not-done';
  hasSelection: boolean;
  avoid: boolean;
  mobile?: boolean;
}>();
const emit = defineEmits<{ select: [value: 'done' | 'not-done'] }>();
const choices = computed(() => props.avoid
  ? [
      { value: 'not-done' as const, label: 'Avoided', icon: 'i-lucide-shield-check', tone: 'success' },
      { value: 'done' as const, label: 'Not avoided', icon: 'i-lucide-circle-x', tone: 'error' }
    ]
  : [
      { value: 'not-done' as const, label: 'Not done', icon: 'i-lucide-circle-x', tone: 'error' },
      { value: 'done' as const, label: 'Done', icon: 'i-lucide-circle-check', tone: 'success' }
    ]);
</script>

<template>
  <div :class="mobile ? 'mobile-habit-boolean-options' : 'grid w-full grid-cols-2 gap-3'" role="group" aria-label="Habit status">
    <button
      v-for="choice in choices"
      :key="choice.value"
      type="button"
      :data-selected="hasSelection && value === choice.value"
      :data-tone="choice.tone"
      :aria-pressed="hasSelection && value === choice.value"
      :class="mobile ? '' : [
        'flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-lg border px-3 py-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none',
        hasSelection && value === choice.value
          ? choice.tone === 'success'
            ? 'border-[var(--habit-state-success-border)] bg-[var(--habit-state-success-surface)] text-[var(--habit-mark-success)]'
            : 'border-[var(--habit-state-error-border)] bg-[var(--habit-state-error-surface)] text-[var(--habit-mark-error)]'
          : 'border-default text-muted hover:bg-elevated'
      ]"
      @click="emit('select', choice.value)"
    >
      <UIcon :name="choice.icon" class="size-5 shrink-0" />
      <span>{{ choice.label }}</span>
    </button>
  </div>
</template>
