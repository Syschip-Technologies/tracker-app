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
  let lastSearchId = 0;
  let activeSearchId = 0;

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

    const currentSearchId = ++lastSearchId;
    activeSearchId = currentSearchId;

    const localController = new AbortController();
    controller = localController;
    loading.value = true;
    error.value = null;

    try {
      const response = await $fetch<SearchResponse>('/api/search/journal', {
        query: { q: trimmed, limit },
        signal: localController.signal
      });
      if (activeSearchId !== currentSearchId) {
        // A newer search has started; ignore this result.
        return [] as JournalSearchResult[];
      }
      results.value = response.results;
      lastQuery.value = trimmed;
      return response.results;
    } catch (err: any) {
      const isAbort =
        localController.signal.aborted ||
        err?.name === 'AbortError' ||
        err?.code === 'ABORT_ERR' ||
        err?.statusCode === 499 ||
        (typeof err?.message === 'string' &&
          err.message.toLowerCase().includes('aborted'));

      if (isAbort) {
        // Treat aborted/cancelled searches as a no-op.
        return [] as JournalSearchResult[];
      }

      if (activeSearchId !== currentSearchId) {
        // An error from an outdated search should not surface in the UI.
        return [] as JournalSearchResult[];
      }

      // Log the real error for debugging, but only show a generic message in the UI.
      // eslint-disable-next-line no-console
      console.error('[useJournalSearch] search failed for query:', trimmed, err);
      error.value = 'Search failed. Please try again.';
      return [] as JournalSearchResult[];
    } finally {
      if (activeSearchId === currentSearchId) {
        loading.value = false;
      }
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
