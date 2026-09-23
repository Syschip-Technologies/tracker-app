<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useJournalSearch, type JournalSearchResult } from '~/composables/useJournalSearch';
import {
  countJournalSnippetMatches,
  parseJournalSnippetSegments
} from '~/utils/journalSearchSnippet';
import {
  JOURNAL_SEARCH_MIN_CHARS,
  JOURNAL_SEARCH_DEFAULT_LIMIT
} from '~~/lib/constants/search';

const open = defineModel<boolean>('open', { default: false });
const emit = defineEmits<{ select: [result: JournalSearchResult] }>();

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

const formatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric'
});

const parseSearchResultDate = (raw: string | null | undefined): Date | null => {
  const normalized = typeof raw === 'string' ? raw.trim() : '';
  if (!normalized) return null;

  const dateKeyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized);
  if (dateKeyMatch) {
    const year = Number.parseInt(dateKeyMatch[1], 10);
    const month = Number.parseInt(dateKeyMatch[2], 10) - 1;
    const day = Number.parseInt(dateKeyMatch[3], 10);
    const localDate = new Date(year, month, day);
    if (
      localDate.getFullYear() === year
      && localDate.getMonth() === month
      && localDate.getDate() === day
    ) {
      return localDate;
    }
    return null;
  }

  const fallback = new Date(normalized);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
};

const formatDate = (date: string) => {
  const parsed = parseSearchResultDate(date);
  if (!parsed) {
    const fallbackLabel = date.trim();
    return fallbackLabel || 'Unknown date';
  }
  return formatter.format(parsed);
};

const decoratedResults = computed(() =>
  results.value.map((result) => {
    const snippetSegments = parseJournalSnippetSegments(result);
    const matchedTagIdSet = new Set(result.matchedTagIds ?? []);
    const tags = (result.tags ?? []).map((tag) => ({
      ...tag,
      match: matchedTagIdSet.has(tag.id)
    }));
    return {
      ...result,
      snippetSegments,
      matchCount: countJournalSnippetMatches(snippetSegments),
      tags
    };
  })
	);

const hitsCapReached = computed(() => decoratedResults.value.length >= JOURNAL_SEARCH_DEFAULT_LIMIT);

const handleSelect = (result: JournalSearchResult) => {
  emit('select', result);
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
      content: 'app-modal-content z-[85] w-[calc(100vw-2rem)] max-w-xl',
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
            class="min-w-0 flex-1"
            :ui="{ root: 'min-w-0 flex-1', base: 'min-w-0' }"
            autofocus
          />
          <UButton
            icon="i-lucide-x"
            color="error"
            variant="ghost"
            size="xs"
            class="web-close-x shrink-0"
            aria-label="Close journal search"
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
                  @click="handleSelect(result)"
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
                  <div v-if="result.tags.length" class="mt-2 flex flex-wrap gap-1.5">
                    <span
                      v-for="tag in result.tags"
                      :key="`${result.date}-${tag.id}`"
                      class="inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none"
                      :class="tag.match
                        ? 'border-primary/40 bg-primary/15 text-default'
                        : 'border-default/70 bg-default/50 text-muted'"
                    >
                      #{{ tag.label }}
                    </span>
                  </div>
                </button>
              </div>
            </div>
          </template>
        </div>
      </div>
    </template>
  </UModal>
</template>
