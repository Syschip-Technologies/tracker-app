<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useJournalSearch, type JournalSearchResult } from '~/composables/useJournalSearch';
import {
  JOURNAL_SEARCH_MIN_CHARS,
  JOURNAL_SEARCH_DEFAULT_LIMIT,
  JOURNAL_SEARCH_SNIPPET_START,
  JOURNAL_SEARCH_SNIPPET_END
} from '~~/lib/constants/search';

const open = defineModel<boolean>('open', { default: false });
const emit = defineEmits<{ select: [date: string] }>();

const searchField = ref('');
const searchInputRef = useTemplateRef<any>('journal-search-input');
const { results, search, loading, error, reset, lastQuery } = useJournalSearch();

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

const escapeHtml = (value: string) =>
  value.replace(/[&<>\"]/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return char;
    }
  });

const parseSnippet = (result: JournalSearchResult) => {
  const source = result.snippet || result.fallback || '';
  const segments: Array<{ text: string; match: boolean }> = [];
  let cursor = 0;
  while (cursor < source.length) {
    const startIdx = source.indexOf(JOURNAL_SEARCH_SNIPPET_START, cursor);
    if (startIdx === -1) {
      const remainder = source.slice(cursor);
      if (remainder) {
        segments.push({ text: remainder, match: false });
      }
      break;
    }

    if (startIdx > cursor) {
      segments.push({ text: source.slice(cursor, startIdx), match: false });
    }

    const highlightStart = startIdx + JOURNAL_SEARCH_SNIPPET_START.length;
    const endIdx = source.indexOf(JOURNAL_SEARCH_SNIPPET_END, highlightStart);
    if (endIdx === -1) {
      segments.push({ text: source.slice(highlightStart), match: true });
      cursor = source.length;
      break;
    }

    segments.push({ text: source.slice(highlightStart, endIdx), match: true });
    cursor = endIdx + JOURNAL_SEARCH_SNIPPET_END.length;
  }

  const matchCount = segments.filter((segment) => segment.match && segment.text.trim().length > 0).length;

  const highlightClass = 'snippet-match bg-primary/15 text-default rounded-sm px-1 py-[1px]';

  const html = segments
    .map((segment) => {
      const safe = escapeHtml(segment.text);
      return segment.match ? `<span class="${highlightClass}">${safe}</span>` : safe;
    })
    .join('');

  return {
    html,
    matchCount
  };
};

const decoratedResults = computed(() =>
  results.value.map((result) => {
    const meta = parseSnippet(result);
    return {
      ...result,
      snippetHtml: meta.html,
      matchCount: meta.matchCount
    };
  })
);

const matchLabel = (count: number) => {
  if (count <= 0) return '';
  return count === 1 ? '1 match' : `${count} matches`;
};

const hitsCapReached = computed(() => decoratedResults.value.length >= JOURNAL_SEARCH_DEFAULT_LIMIT);

const handleSelect = (date: string) => {
  emit('select', date);
  open.value = false;
};
</script>

<template>
  <UModal v-model:open="open" :close="false">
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
            <USkeleton class="h-10 w-full" />
            <div class="space-y-2">
              <USkeleton v-for="n in 4" :key="`sr-${n}`" class="h-16 w-full" />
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
                  <p class="mt-1 text-sm text-muted leading-snug" v-html="result.snippetHtml" />
                </button>
              </div>
            </div>
          </template>
        </div>
      </div>
    </template>
  </UModal>
</template>
