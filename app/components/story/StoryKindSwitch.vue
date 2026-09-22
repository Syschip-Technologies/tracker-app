<script setup lang="ts">
import { storyKindHelp } from '~/utils/storyKindHelp';

type StoryKind = 'memory' | 'phase';

defineProps<{ modelValue: StoryKind }>();
const emit = defineEmits<{ 'update:modelValue': [value: StoryKind] }>();

const kinds: { value: StoryKind; label: string; info: string }[] = [
  { value: 'memory', label: 'Memory', info: storyKindHelp.memory },
  { value: 'phase', label: 'Phase', info: storyKindHelp.phase }
];
</script>

<template>
  <div class="inline-flex min-h-11 max-w-full items-center gap-1 self-center rounded-full border border-default/70 bg-default/90 p-1" role="group" aria-label="Story item kind">
    <UTooltip
      v-for="kind in kinds"
      :key="kind.value"
      :text="kind.info"
      :content="{ side: 'bottom' }"
      :delay-duration="1000"
      :ui="{ content: 'z-[90] h-auto max-w-[min(18rem,calc(100vw-2rem))]', text: 'min-w-0 whitespace-normal break-words text-left' }"
    >
      <button
        type="button"
        class="inline-flex h-9 items-center rounded-full px-4 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        :class="modelValue === kind.value
          ? 'bg-[var(--app-primary-surface)] text-[var(--app-primary-surface-text)] ring-1 ring-[var(--app-primary-surface-border)] shadow-sm'
          : 'text-muted hover:bg-muted/35 hover:text-default hover:ring-1 hover:ring-default/80'"
        :aria-pressed="modelValue === kind.value"
        @click="emit('update:modelValue', kind.value)"
      >
        {{ kind.label }}
      </button>
    </UTooltip>
  </div>
</template>
