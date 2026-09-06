import { ref, watch } from 'vue';
import { captureHandledError, extractStatusCode } from '~/utils/sentryHandledError'
import {
  JOURNAL_SEARCH_DEFAULT_LIMIT,
  JOURNAL_SEARCH_MIN_CHARS
} from '~~/lib/constants/search';

export type JournalSearchResult = {
  date: string;
  snippet: string;
  fallback: string;
  matchKind: 'summary' | 'journal' | 'tag';
  tagIds?: string[];
  tags?: Array<{ id: string; label: string }>;
  matchedTagIds?: string[];
  hasJournalEntry?: boolean;
  mediaCount?: number;
};

type SearchResponse = {
  query: string;
  results: JournalSearchResult[];
};

export function useJournalSearch() {
  const appApi = useAppApi();
  const results = ref<JournalSearchResult[]>([]);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const lastQuery = ref('');
  const params = ref<{ q: string; limit: number } | null>(null);
  let lastSearchId = 0;
  let activeSearchId = 0;

  const isAbortError = (err: any) => {
    return (
      err?.name === 'AbortError' ||
      err?.code === 'ABORT_ERR' ||
      err?.cause?.name === 'AbortError' ||
      err?.cause?.code === 'ABORT_ERR' ||
      err?.statusCode === 499 ||
      (typeof err?.message === 'string' && err.message.toLowerCase().includes('aborted'))
    );
  };

  const { data, pending, refresh } = useAsyncData<SearchResponse>(
    'journal.search',
    async ({ signal }) => {
      const p = params.value;
      if (!p?.q) {
        return { query: '', results: [] };
      }
      return await appApi.fetchApi<SearchResponse>('/api/search/journal', {
        query: { q: p.q, limit: p.limit },
        signal: signal as AbortSignal | undefined
      });
    },
    {
      immediate: false,
      default: () => ({ query: '', results: [] })
    }
  );

  watch(pending, (value) => {
    loading.value = value;
  });

  watch(
    data,
    (value) => {
      if (!value) return;
      // Only update UI if this corresponds to the most recent search call.
      if (!params.value?.q || value.query !== params.value.q) return;
      results.value = Array.isArray(value.results) ? value.results : [];
      lastQuery.value = params.value.q;
    },
    { deep: false }
  );

  const reset = () => {
    results.value = [];
    error.value = null;
    lastQuery.value = '';
    params.value = null;
    // Cancel any in-flight request and replace with an empty response.
    try {
      void refresh({ dedupe: 'cancel' });
    } catch {
      // ignore
    }
  };

  const search = async (query: string, limit = JOURNAL_SEARCH_DEFAULT_LIMIT) => {
    const trimmed = query.trim();
    if (trimmed.length < JOURNAL_SEARCH_MIN_CHARS) {
      reset();
      return [] as JournalSearchResult[];
    }

    const currentSearchId = ++lastSearchId;
    activeSearchId = currentSearchId;
    error.value = null;
    params.value = { q: trimmed, limit };

    try {
      await refresh({ dedupe: 'cancel' });
      if (activeSearchId !== currentSearchId) {
        // A newer search has started; ignore this result.
        return [] as JournalSearchResult[];
      }
      const response = data.value;
      const list = response?.results ?? [];
      results.value = list;
      lastQuery.value = trimmed;
      return list;
    } catch (err: any) {
      if (isAbortError(err)) return [] as JournalSearchResult[];

      if (activeSearchId !== currentSearchId) {
        // An error from an outdated search should not surface in the UI.
        return [] as JournalSearchResult[];
      }

      // Log the real error for debugging, but only show a generic message in the UI.
       
      console.error('[useJournalSearch] search failed for query:', trimmed, err);
      captureHandledError(err, {
        feature: 'journal_search',
        operation: 'search',
        level: 'error',
        statusCode: extractStatusCode(err),
        tags: {
          query_len: trimmed.length
        }
      })
      error.value = 'Search failed. Please try again.';
      return [] as JournalSearchResult[];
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
