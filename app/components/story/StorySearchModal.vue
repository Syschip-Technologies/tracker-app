<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story';
import { storyCategoryColorKey } from '~~/lib/domain/story';
import { formatStoryDate, formatStoryPhaseRange } from '~~/lib/domain/storyDates';
import { storyColorValue } from '~/utils/storyUi';

type SearchResult =
  | { kind: 'memory'; item: StoryEvent; date: string }
  | { kind: 'phase'; item: StoryPhase; date: string };

const open = defineModel<boolean>('open', { default: false });
const props = defineProps<{
  events: StoryEvent[];
  phases: StoryPhase[];
  categories: StoryCategory[];
}>();
const emit = defineEmits<{ 'jump-date': [date: string] }>();

const query = ref('');
const normalizedQuery = computed(() => query.value.trim().toLocaleLowerCase());
const numberFormatter = new Intl.NumberFormat('en');

const allResults = computed<SearchResult[]>(() => [
  ...props.events.map(item => ({ kind: 'memory' as const, item, date: item.eventDate })),
  ...props.phases.map(item => ({ kind: 'phase' as const, item, date: item.startDate }))
].sort((left, right) => right.date.localeCompare(left.date)
  || left.item.title.localeCompare(right.item.title)
  || left.kind.localeCompare(right.kind)));

const results = computed(() => normalizedQuery.value
  ? allResults.value.filter(result => result.item.title.toLocaleLowerCase().includes(normalizedQuery.value))
  : allResults.value);

const summary = computed(() => {
  if (normalizedQuery.value) {
    const count = results.value.length;
    return `${numberFormatter.format(count)} ${count === 1 ? 'match' : 'matches'}`;
  }
  const memories = props.events.length;
  const phases = props.phases.length;
  return `${numberFormatter.format(memories)} ${memories === 1 ? 'memory' : 'memories'} · ${numberFormatter.format(phases)} ${phases === 1 ? 'phase' : 'phases'}`;
});

const resultDate = (result: SearchResult) => result.kind === 'memory'
  ? formatStoryDate({ date: result.item.eventDate, precision: result.item.eventDatePrecision })
  : formatStoryPhaseRange(result.item);

const resultColor = (result: SearchResult) => storyColorValue(
  storyCategoryColorKey(
    props.categories,
    result.item.categoryId,
    result.kind === 'memory' ? result.item.colorKey : 'neutral'
  )
);

function selectResult(result: SearchResult) {
  open.value = false;
  emit('jump-date', result.date);
}

watch(open, isOpen => { if (isOpen) query.value = ''; });
</script>

<template>
  <UModal
    v-model:open="open"
    title="Search My Story"
    :ui="{ content: 'w-[calc(100vw-2rem)] max-w-xl', body: 'min-h-0 p-0' }"
  >
    <template #body>
      <div class="border-b border-[color:var(--story-right-panel-divider)] px-4 pb-3 pt-4">
        <UInput
          v-model="query"
          autofocus
          icon="i-lucide-search"
          size="lg"
          placeholder="Search memory and phase titles"
          aria-label="Search memory and phase titles"
          class="w-full"
        />
        <p class="mt-2 text-xs font-medium text-muted" aria-live="polite">{{ summary }}</p>
      </div>

      <div class="max-h-[min(60dvh,32rem)] overflow-y-auto overscroll-contain">
        <p v-if="!results.length" class="px-4 py-9 text-center text-sm text-muted">
          {{ normalizedQuery ? 'No matching titles. Try another search.' : 'No memories or phases yet.' }}
        </p>
        <button
          v-for="result in results"
          :key="`${result.kind}:${result.item.id}`"
          type="button"
          class="flex w-full items-start gap-3 border-b border-[color:var(--story-right-panel-divider)] px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-[color:var(--story-right-panel-block-bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
          :style="{ '--timeline-item-color': resultColor(result) }"
          @click="selectResult(result)"
        >
          <span class="mt-1 flex size-5 shrink-0 items-center justify-center" aria-hidden="true">
            <UIcon v-if="result.kind === 'phase'" name="i-ph-intersection-duotone" class="size-4 text-[color:var(--timeline-item-color)]" />
            <span v-else class="size-3 rounded-full border-2 border-[color:var(--timeline-item-color)]" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span class="break-words text-sm font-semibold text-default">{{ result.item.title }}</span>
              <span class="text-[10px] font-bold uppercase tracking-wider text-muted">{{ result.kind }}</span>
            </span>
            <span class="mt-1 block text-xs text-muted">{{ resultDate(result) }}</span>
          </span>
        </button>
      </div>
    </template>
  </UModal>
</template>
