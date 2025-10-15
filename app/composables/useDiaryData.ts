import { ref, computed } from 'vue';
import type { AppData, DayEntry } from '../../lib/domain/appData';

export function useDiaryData() {
  const supabase = useSupabaseClient();
  const createEmptyState = (): AppData => ({
    version: 1,
    days: [],
    habits: []
  });

  const data = ref<AppData>(createEmptyState());

  const loading = ref(false); // only used for initial load skeleton
  const initialLoaded = ref(false);
  let inFlight: Promise<void> | null = null;
  const error = ref<string | null>(null);

  // Retry helper with exponential backoff for transient network failures
  async function retryWithBackoff<T>(
    fn: () => Promise<T>,
    options: {
      maxRetries?: number;
      initialDelay?: number;
      maxDelay?: number;
      onRetry?: (attempt: number, error: any) => void;
    } = {}
  ): Promise<T> {
    const {
      maxRetries = 3,
      initialDelay = 300,
      maxDelay = 3000,
      onRetry = () => {}
    } = options;

    let lastError: any;
    
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err: any) {
        lastError = err;
        
        // Don't retry on client errors (4xx) or if we've exhausted retries
        const status = err?.response?.status || err?.statusCode;
        if (attempt >= maxRetries || (status >= 400 && status < 500)) {
          throw err;
        }

        // Calculate delay with exponential backoff + jitter
        const exponentialDelay = Math.min(initialDelay * Math.pow(2, attempt), maxDelay);
        const jitter = Math.random() * 0.3 * exponentialDelay; // ±30% jitter
        const delay = exponentialDelay + jitter;

        onRetry(attempt + 1, err);
        
        // Wait before next attempt
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    throw lastError;
  }

  // Load data from API with retry logic
  // Cookie-based API auth; no Authorization headers needed

  const loadData = async (opts: { silent?: boolean } = {}) => {
    if (inFlight) return inFlight;
    const silent = !!opts.silent && initialLoaded.value;
    if (!silent) loading.value = true;
    error.value = null;
    const p = (async () => {
      try {
      const response = await retryWithBackoff(
        () => $fetch('/api/app-data', { query: { ts: Date.now() } }),
        {
          maxRetries: 3,
          initialDelay: 300,
          onRetry: (attempt, err) => {
            console.warn(`[useDiaryData] Retry attempt ${attempt}/3 after error:`, err?.message || err);
          }
        }
      );
      data.value = response as AppData;
      error.value = null;
      initialLoaded.value = true;
    } catch (e: any) {
      const message = e?.message || 'Failed to load data';
      error.value = `${message} (after retries)`;
      console.error('[useDiaryData] Load failed after all retries:', e);
    } finally {
      if (!silent) loading.value = false;
      inFlight = null;
    }})();
    inFlight = p;
    await p;
  };

  // Re-fetch data on auth events (e.g., after token restoration / sign-in)
  if (import.meta.client) {
    supabase.auth.onAuthStateChange(async (event) => {
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        try {
          await loadData({ silent: true });
        } catch {}
      }
    });
  }

  // Save all data (batch) — reserved for dev tools
  const saveData = async (updatedData: AppData) => {
    try {
      const payload = JSON.parse(JSON.stringify(updatedData)) as AppData;
      await $fetch('/api/app-data', { method: 'PUT', body: payload });
      data.value = payload;
    } catch (e) {
      error.value = 'Failed to save data';
      console.error(e);
    }
  };

  // Get day entry
  const getDay = (dateKey: string): DayEntry | undefined => {
    return data.value.days.find(d => d.date === dateKey);
  };

  // Upsert day entry
  const upsertDay = async (dateKey: string, patch: Partial<DayEntry>) => {
    const snapshot = JSON.parse(JSON.stringify(data.value)) as AppData;
    const now = new Date().toISOString();
    error.value = null;

    const currentDays = data.value.days;
    const existingIndex = currentDays.findIndex(d => d.date === dateKey);
    const existingEntry = existingIndex !== -1 ? currentDays[existingIndex] : undefined;

    const baseEntry: DayEntry = existingEntry
      ? { ...existingEntry }
      : {
          date: dateKey,
          text: '',
          diaryEntry: null,
          color: 'neutral',
          completedHabits: [],
          createdAt: now,
          updatedAt: now
        };

    const completedHabits = patch.completedHabits !== undefined
      ? Array.from(
        new Set(
          patch.completedHabits.filter(
            (habitId): habitId is string => typeof habitId === 'string' && habitId.length > 0
          )
        )
      )
      : [...baseEntry.completedHabits];

    const optimisticEntry: DayEntry = {
      ...baseEntry,
      text: patch.text !== undefined ? patch.text : baseEntry.text ?? '',
      diaryEntry: patch.diaryEntry !== undefined ? patch.diaryEntry : baseEntry.diaryEntry ?? null,
      color: patch.color ?? baseEntry.color ?? 'neutral',
      completedHabits,
      createdAt: baseEntry.createdAt ?? now,
      updatedAt: now
    };

    const hasContent =
      optimisticEntry.text.trim().length > 0 ||
      (optimisticEntry.diaryEntry ?? '').trim().length > 0 ||
      optimisticEntry.completedHabits.length > 0 ||
      optimisticEntry.color !== 'neutral';

    const applyDay = (entry: DayEntry | null, targetDate: string) => {
      const localDays = data.value.days;
      if (entry === null) {
        const nextDays = localDays.filter(day => day.date !== targetDate);
        if (nextDays.length === 0 && data.value.habits.length === 0) {
          data.value = createEmptyState();
        } else {
          data.value = { ...data.value, days: nextDays };
        }
        return;
      }

      const idx = localDays.findIndex(day => day.date === entry.date);
      if (idx === -1) {
        data.value = { ...data.value, days: [...localDays, entry] };
      } else {
        const nextDays = localDays.slice();
        nextDays.splice(idx, 1, entry);
        data.value = { ...data.value, days: nextDays };
      }
    };

    // Optimistic update
    if (!hasContent) {
      applyDay(null, dateKey);
    } else {
      applyDay(optimisticEntry, dateKey);
    }

    try {
        // Use raw fetch with retry logic for transient hub failures
        const res = await retryWithBackoff(
          () => $fetch.raw(`/api/day/${dateKey}`, {
            method: 'PUT',
            body: patch,
            
          }),
          {
            maxRetries: 2,
            initialDelay: 200,
            onRetry: (attempt, err) => {
              console.warn(`[useDiaryData] Save retry ${attempt}/2 for ${dateKey}:`, err?.message || err);
            }
          }
        );

        // If server returned No Content, treat as deletion
        if (res && res.status === 204) {
          applyDay(null, dateKey);
        } else {
          // $fetch.raw places parsed payload on _data (ofetch) or data (h3)
          // If server doesn't return a body, keep the optimistic entry
          const saved = (res as any)?.data ?? (res as any)?._data ?? null;
          if (saved && typeof saved === 'object') {
            applyDay(saved as DayEntry, (saved as DayEntry).date);
          }
          // If saved is null/undefined but status is success (200-299), keep optimistic update
          // (don't call applyDay again, optimistic entry is already applied)
        }
    } catch (e) {
      data.value = snapshot;
      error.value = 'Failed to save data';
      console.error('[useDiaryData] Save failed after retries:', e);
      throw e;
    }
  };

  const dataReady = computed(() => initialLoaded.value);

  return {
    data: computed(() => data.value),
    loading: computed(() => loading.value),
    error: computed(() => error.value),
    dataReady,
    loadData,
    getDay,
    upsertDay
  };
}
