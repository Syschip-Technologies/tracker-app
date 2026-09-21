<script setup lang="ts">
type StoryKind = 'memory' | 'phase';

defineProps<{ modelValue: StoryKind }>();
const emit = defineEmits<{ 'update:modelValue': [value: StoryKind] }>();
const openHelp = ref<StoryKind | null>(null);
const { content: tooltipContent } = useMobileFloatingContent({ side: 'top', align: 'center', sideOffset: 8, mobile: true });

const kinds: { value: StoryKind; label: string; info: string }[] = [
  { value: 'memory', label: 'Memory', info: 'An event you want to remember. Example: moving back to India.' },
  { value: 'phase', label: 'Phase', info: 'A period of your life. Example: living in Delhi from June 2018 to March 2020.' }
];

function setHelpOpen(kind: StoryKind, isOpen: boolean) {
  if (isOpen) openHelp.value = kind;
  else if (openHelp.value === kind) openHelp.value = null;
}
</script>

<template>
  <div class="inline-flex min-h-11 max-w-full items-center gap-1 self-start rounded-full border border-default/70 bg-default/90 p-1" role="group" aria-label="Story item kind">
    <div
      v-for="kind in kinds"
      :key="kind.value"
      class="inline-flex h-9 items-center rounded-full text-sm font-semibold transition-colors"
      :class="modelValue === kind.value
        ? 'bg-[var(--app-primary-surface)] text-[var(--app-primary-surface-text)] ring-1 ring-[var(--app-primary-surface-border)] shadow-sm'
        : 'text-muted hover:bg-muted/35 hover:text-default hover:ring-1 hover:ring-default/80'"
    >
      <button
        type="button"
        class="h-full rounded-full pl-2.5 pr-1 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        :aria-pressed="modelValue === kind.value"
        @click="emit('update:modelValue', kind.value)"
      >
        {{ kind.label }}
      </button>
      <UTooltip
        :open="openHelp === kind.value"
        :content="tooltipContent"
        :ui="{ content: 'z-[90] h-auto min-w-0 w-max max-w-[calc(100vw-2rem)] px-3 py-2 text-center text-xs leading-relaxed sm:max-w-72' }"
        @update:open="setHelpOpen(kind.value, $event)"
      >
        <template #content><span class="block max-w-full whitespace-normal break-words [overflow-wrap:anywhere]">{{ kind.info }}</span></template>
        <button
          type="button"
          class="relative mr-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 before:absolute before:-inset-2"
          :aria-label="`About ${kind.label.toLowerCase()}`"
          :aria-expanded="openHelp === kind.value"
          @click.stop="openHelp = openHelp === kind.value ? null : kind.value"
        >
          <UIcon name="i-lucide-info" class="size-3.5" aria-hidden="true" />
        </button>
      </UTooltip>
    </div>
  </div>
</template>
