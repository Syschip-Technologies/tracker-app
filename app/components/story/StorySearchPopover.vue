<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story';
import { storyCategoryColorKey } from '~~/lib/domain/story';
import { formatStoryDate, formatStoryPhaseRange } from '~~/lib/domain/storyDates';
import { storyColorValue } from '~/utils/storyUi';

type SearchResult =
  | { kind: 'memory'; item: StoryEvent; date: string }
  | { kind: 'phase'; item: StoryPhase; date: string };

const open = ref(false);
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
  <UPopover
    v-model:open="open"
    :content="{ side: 'bottom', align: 'end', sideOffset: 8, collisionPadding: 12 }"
    :ui="{ content: 'w-72 max-w-[calc(100vw-2rem)] overflow-hidden bg-[color:var(--story-right-panel-block-bg)] p-0 shadow-xl' }"
  >
    <UButton
      size="sm"
      icon="i-lucide-search"
      color="neutral"
      variant="ghost"
      square
      class="h-8 w-8 aspect-square justify-center rounded-sm p-1 text-default hover:bg-[color:var(--story-right-panel-block-bg-hover)]"
      aria-label="Search memories and phases"
      title="Search My Story"
    />

    <template #content>
      <div class="border-b border-[color:var(--story-right-panel-divider)] p-2.5">
        <UInput
          v-model="query"
          autofocus
          icon="i-lucide-search"
          size="md"
          placeholder="Search memories and phases"
          aria-label="Search memory and phase titles"
          class="w-full text-sm"
          :ui="{ base: '!text-sm placeholder:!text-sm h-9' }"
        />
        <div class="mt-2.5 flex items-center justify-center px-1 text-[11px]" aria-live="polite">
          <div v-if="normalizedQuery" class="flex items-center gap-1.5 font-medium text-muted">
            <span class="font-semibold text-highlighted tabular-nums">{{ numberFormatter.format(results.length) }}</span>
            <span>{{ results.length === 1 ? 'match found' : 'matches found' }}</span>
          </div>
          <div v-else class="inline-flex items-center rounded-md border border-default/50 bg-default/40 px-2.5 py-1 text-xs font-medium text-muted">
            <span class="inline-flex items-center gap-1.5">
              <span class="size-2 rounded-full border border-white" aria-hidden="true" />
              <span class="font-semibold text-highlighted tabular-nums">{{ numberFormatter.format(props.events.length) }}</span>
              <span>{{ props.events.length === 1 ? 'Memory' : 'Memories' }}</span>
            </span>
            <span class="mx-2.5 h-3.5 w-px bg-default/60" aria-hidden="true" />
            <span class="inline-flex items-center gap-1.5">
              <UIcon name="i-ph-intersection-duotone" class="size-3.5 text-white" aria-hidden="true" />
              <span class="font-semibold text-highlighted tabular-nums">{{ numberFormatter.format(props.phases.length) }}</span>
              <span>{{ props.phases.length === 1 ? 'Phase' : 'Phases' }}</span>
            </span>
          </div>
        </div>
      </div>

      <div class="max-h-[min(18rem,55dvh)] overflow-y-auto overscroll-contain p-2">
        <p v-if="!results.length" class="px-2 py-4 text-center text-xs font-medium text-muted">
          {{ normalizedQuery ? 'No matching titles. Try another search.' : 'No memories or phases yet.' }}
        </p>
        <button
          v-for="result in results"
          :key="`${result.kind}:${result.item.id}`"
          type="button"
          class="flex w-full items-center gap-3 rounded-sm px-2.5 py-2 text-left transition-colors hover:bg-[color:var(--story-right-panel-block-bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
          :style="{ '--timeline-item-color': resultColor(result) }"
          @click="selectResult(result)"
        >
          <span class="flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
            <UIcon v-if="result.kind === 'phase'" name="i-ph-intersection-duotone" class="size-4 text-[color:var(--timeline-item-color)]" />
            <span v-else class="size-3 rounded-full border-2 border-[color:var(--timeline-item-color)]" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-[13px] font-bold leading-tight text-default">{{ result.item.title }}</span>
            <span class="mt-1 block truncate text-[11px] font-semibold italic leading-snug text-muted">{{ result.kind === 'phase' ? 'Phase' : 'Memory' }} · {{ resultDate(result) }}</span>
          </span>
        </button>
      </div>
    </template>
  </UPopover>
</template>
