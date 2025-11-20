import { ref } from 'vue';
import {
  DIARY_SEARCH_DEFAULT_LIMIT,
  DIARY_SEARCH_MIN_CHARS
} from '~~/lib/constants/search';

export type DiarySearchResult = {
  date: string;
  snippet: string;
  fallback: string;
};

type SearchResponse = {
  query: string;
  results: DiarySearchResult[];
};

export function useDiarySearch() {
  const results = ref<DiarySearchResult[]>([]);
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

  const search = async (query: string, limit = DIARY_SEARCH_DEFAULT_LIMIT) => {
    const trimmed = query.trim();
    if (trimmed.length < DIARY_SEARCH_MIN_CHARS) {
      reset();
      return [] as DiarySearchResult[];
    }

    if (controller) {
      controller.abort();
    }

    controller = new AbortController();
    loading.value = true;
    error.value = null;

    try {
      const response = await $fetch<SearchResponse>('/api/search/diary', {
        query: { q: trimmed, limit },
        signal: controller.signal
      });
      results.value = response.results;
      lastQuery.value = trimmed;
      return response.results;
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return [] as DiarySearchResult[];
      }
      console.error('[useDiarySearch] search failed', err);
      error.value = 'Search failed. Please retry in a moment.';
      throw err;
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
