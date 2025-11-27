import { ref } from 'vue';
import {
  JOURNAL_SEARCH_DEFAULT_LIMIT,
  JOURNAL_SEARCH_MIN_CHARS
} from '~~/lib/constants/search';

export type JournalSearchResult = {
  date: string;
  snippet: string;
  fallback: string;
};

type SearchResponse = {
  query: string;
  results: JournalSearchResult[];
};

export function useJournalSearch() {
  const results = ref<JournalSearchResult[]>([]);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const lastQuery = ref('');
  let controller: AbortController | null = null;

  const reset = () => {
    results.value = [];
    error.value = null;
    lastQuery.value = '';
    if (controller) {
      controller.abort();
      controller = null;
    }
  };

  const search = async (query: string, limit = JOURNAL_SEARCH_DEFAULT_LIMIT) => {
    const trimmed = query.trim();
    if (trimmed.length < JOURNAL_SEARCH_MIN_CHARS) {
      reset();
      return [] as JournalSearchResult[];
    }

    if (controller) {
      controller.abort();
    }

    controller = new AbortController();
    loading.value = true;
    error.value = null;

    try {
      const response = await $fetch<SearchResponse>('/api/search/journal', {
        query: { q: trimmed, limit },
        signal: controller.signal
      });
      results.value = response.results;
      lastQuery.value = trimmed;
      return response.results;
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return [] as JournalSearchResult[];
      }
      // Log the real error for debugging, but only show a generic message in the UI.
      // eslint-disable-next-line no-console
      console.error('[useJournalSearch] search failed for query:', trimmed, err);
      error.value = 'Search failed. Please try again.';
      return [] as JournalSearchResult[];
    } finally {
      loading.value = false;
    }
  };

  return {
    results,
    loading,
    error,
    lastQuery,
    search,
    reset,
  };
}

