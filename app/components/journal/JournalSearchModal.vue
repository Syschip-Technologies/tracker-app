<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useJournalSearch } from '~/composables/useJournalSearch';
import {
  countJournalSnippetMatches,
  parseJournalSnippetSegments
} from '~/utils/journalSearchSnippet';
import {
  JOURNAL_SEARCH_MIN_CHARS,
  JOURNAL_SEARCH_DEFAULT_LIMIT
} from '~~/lib/constants/search';

const open = defineModel<boolean>('open', { default: false });
const emit = defineEmits<{ select: [date: string] }>();

const searchField = ref('');
const searchInputRef = useTemplateRef<any>('journal-search-input');
const { results, search, loading, error, reset } = useJournalSearch();

const minChars = JOURNAL_SEARCH_MIN_CHARS;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

const hasMinChars = computed(() => searchField.value.trim().length >= minChars);

watch(searchField, (value) => {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }

  if (value.trim().length < minChars) {
    reset();
    return;
  }

  debounceTimer = setTimeout(() => {
    search(value).catch(() => {});
  }, 220);
});

watch(open, async (value) => {
  if (value) {
    await nextTick();
    searchField.value = '';
    reset();
    const inputEl = searchInputRef.value?.input as HTMLInputElement | undefined;
    inputEl?.focus();
  } else {
    searchField.value = '';
    reset();
  }
});

const formatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric'
});

const formatDate = (date: string) => {
  const safeDate = new Date(`${date}T00:00:00`);
  return formatter.format(safeDate);
};

const decoratedResults = computed(() =>
  results.value.map((result) => {
    const snippetSegments = parseJournalSnippetSegments(result);
    return {
      ...result,
      snippetSegments,
      matchCount: countJournalSnippetMatches(snippetSegments)
    };
  })
	);

const hitsCapReached = computed(() => decoratedResults.value.length >= JOURNAL_SEARCH_DEFAULT_LIMIT);

const handleSelect = (date: string) => {
  emit('select', date);
  open.value = false;
};
</script>

<template>
  <UModal
    v-model:open="open"
    :close="false"
    title="Search entries"
    description="Search saved journal entries by keyword."
    :ui="{
      content: 'app-modal-content w-[calc(100vw-2rem)] max-w-xl',
      header: 'sr-only',
      title: 'sr-only',
      description: 'sr-only'
    }"
  >
    <template #body>
      <div class="flex h-[520px] flex-col">
        <div class="flex items-center gap-2">
          <UInput
            ref="journal-search-input"
            v-model="searchField"
            placeholder="Search Entries..."
            class="w-full"
            autofocus
          />
          <UButton
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            size="xs"
            class="shrink-0"
            @click="open = false"
          />
        </div>

        <div class="mt-4 flex-1 min-h-0 overflow-y-auto border-t border-default pt-3 pr-1">
          <div v-if="loading" class="space-y-3 px-1">
            <USkeleton class="app-skeleton h-10 w-full rounded-lg" />
            <div class="space-y-2">
              <USkeleton v-for="n in 4" :key="`sr-${n}`" class="app-skeleton app-skeleton-card h-16 w-full rounded-xl" />
            </div>
          </div>

          <div v-else-if="error" class="text-sm text-error px-1">
            {{ error }}
          </div>

          <template v-else>
            <div
              v-if="decoratedResults.length === 0 && hasMinChars"
              class="flex flex-1 items-center justify-center rounded-md border border-dashed border-default/60 bg-default/40 px-3 py-6 text-center"
            >
              <div>
                <div class="text-[13px] font-medium text-default">No matches found</div>
                <div class="text-xs text-muted mt-1">Try another keyword or widen your search.</div>
              </div>
            </div>

            <div v-else-if="decoratedResults.length > 0" class="flex flex-col gap-2">
              <div class="text-xs text-muted px-1 uppercase tracking-wide flex items-center gap-2">
                <span>{{ decoratedResults.length }} {{ decoratedResults.length === 1 ? 'match' : 'matches' }}</span>
                <span v-if="hitsCapReached" class="text-[11px] text-muted/80 normal-case">
                  Showing top {{ JOURNAL_SEARCH_DEFAULT_LIMIT }} — refine to narrow.
                </span>
              </div>

              <div class="space-y-2">
                <button
                  v-for="result in decoratedResults"
                  :key="result.date + result.snippet"
                  class="w-full text-left rounded-md border border-transparent hover:border-primary/30 hover:bg-muted/40 transition-colors p-3"
                  @click="handleSelect(result.date)"
                >
                  <div class="flex items-center justify-between text-xs font-medium text-default">
                    <span>{{ formatDate(result.date) }}</span>
                  </div>
                  <p class="mt-1 text-sm text-muted leading-snug">
                    <template v-for="(segment, segmentIndex) in result.snippetSegments" :key="`${result.date}-${segmentIndex}`">
                      <span
                        v-if="segment.match"
                        class="snippet-match bg-primary/15 text-default rounded-sm px-1 py-[1px]"
                      >
                        {{ segment.text }}
                      </span>
                      <template v-else>{{ segment.text }}</template>
                    </template>
                  </p>
                </button>
              </div>
            </div>
          </template>
        </div>
      </div>
    </template>
  </UModal>
</template>
