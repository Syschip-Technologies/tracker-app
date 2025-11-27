import type { AppData, DayEntry } from '../../lib/domain/appData';

const STORAGE_KEY = 'tracker.journal.v1';
const STORAGE_LAST_KEY = 'tracker.journal.last.v1';
const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes

export function useJournalData() {
  const supabase = useSupabaseClient();
  const { isDemoMode } = useDemoMode();

  const createEmptyState = (): AppData => ({ version: 1, days: [], habits: [] });

  const data = useState<AppData>('journal:data', createEmptyState);
  const loading = useState<boolean>('journal:loading', () => false);
  const initialLoaded = useState<boolean>('journal:ready', () => false);
  const error = useState<string | null>('journal:error', () => null);
  const lastFetchedAt = useState<number | null>('journal:lastFetched', () => null);
  const hydrated = useState<boolean>('journal:hydrated', () => false);
  const inFlightState = useState<Promise<void> | null>('journal:inflight', () => null);

  const isClient = import.meta.client;

  const readPersisted = () => {
    if (!isClient || isDemoMode.value) return null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as AppData;
      if (parsed && Array.isArray(parsed.days) && Array.isArray(parsed.habits)) {
        return parsed;
      }
    } catch (err) {
      console.warn('[useJournalData] Failed to read cached journal data', err);
    }
    return null;
  };

  const readLastFetched = () => {
    if (!isClient || isDemoMode.value) return null;
    try {
      const raw = localStorage.getItem(STORAGE_LAST_KEY);
      if (!raw) return null;
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    } catch (err) {
      console.warn('[useJournalData] Failed to read journal cache timestamp', err);
    }
    return null;
  };

  const persist = () => {
    if (!isClient || isDemoMode.value) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data.value));
      if (lastFetchedAt.value != null) {
        localStorage.setItem(STORAGE_LAST_KEY, String(lastFetchedAt.value));
      }
    } catch (err) {
      console.warn('[useJournalData] Failed to persist journal cache', err);
    }
  };

  const resetLocal = () => {
    data.value = createEmptyState();
    initialLoaded.value = false;
    lastFetchedAt.value = null;
    if (isClient && !isDemoMode.value) {
      try {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(STORAGE_LAST_KEY);
      } catch (err) {
        console.warn('[useJournalData] Failed to clear journal cache', err);
      }
    }
  };

  const isStale = (now = Date.now()) => {
    const ts = lastFetchedAt.value ?? 0;
    return now - ts > CACHE_TTL_MS;
  };

  if (isClient && !hydrated.value && !isDemoMode.value) {
    const cached = readPersisted();
    if (cached) {
      data.value = cached;
      initialLoaded.value = true;
    }
    const ts = readLastFetched();
    if (ts) {
      lastFetchedAt.value = ts;
    }
    hydrated.value = true;
  } else if (!hydrated.value) {
    hydrated.value = true;
  }

  type RetryError = { response?: { status?: number }; statusCode?: number };

  async function retryWithBackoff<T>(
    fn: () => Promise<T>,
    options: { maxRetries?: number; initialDelay?: number; maxDelay?: number; onRetry?: (attempt: number, error: unknown) => void } = {}
  ): Promise<T> {
    const { maxRetries = 3, initialDelay = 300, maxDelay = 3000, onRetry = () => {} } = options;
    let lastError: unknown;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastError = err;
        const typedError = err as RetryError;
        const status = typedError.response?.status ?? typedError.statusCode;
        if (attempt >= maxRetries || (status && status >= 400 && status < 500)) {
          throw err;
        }

        const exponentialDelay = Math.min(initialDelay * Math.pow(2, attempt), maxDelay);
        const jitter = Math.random() * 0.3 * exponentialDelay;
        const delay = exponentialDelay + jitter;
        onRetry(attempt + 1, err);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    throw lastError;
  }

  const loadData = async (opts: { silent?: boolean; force?: boolean } = {}) => {
    if (inFlightState.value) return inFlightState.value;

    const mustFetch = !!opts.force || !initialLoaded.value || isStale();
    if (!mustFetch) {
      return Promise.resolve();
    }

    const silent = initialLoaded.value || !!opts.silent;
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
              const message = err instanceof Error ? err.message : String(err ?? '');
              console.warn(`[useJournalData] Retry attempt ${attempt}/3 after error:`, message);
            }
          }
        );
        data.value = response as AppData;
        initialLoaded.value = true;
        lastFetchedAt.value = Date.now();
        persist();
      } catch (e) {
        const message = e instanceof Error ? e.message : 'Failed to load data';
        error.value = `${message} (after retries)`;
        console.error('[useJournalData] Load failed after all retries:', e);
      } finally {
        if (!silent) loading.value = false;
        inFlightState.value = null;
      }
    })();
    inFlightState.value = p;
    await p;
  };

  if (isClient) {
    supabase.auth.onAuthStateChange(async (event) => {
      if (event === 'SIGNED_OUT') {
        resetLocal();
        return;
      }

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        resetLocal();
        try {
          await loadData({ silent: true, force: true });
        } catch (err) {
          console.warn('[useJournalData] Auth-triggered refresh failed', err);
        }
      }
    });
  }

  const getDay = (dateKey: string): DayEntry | undefined => {
    return data.value.days.find(d => d.date === dateKey);
  };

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
          journalEntry: null,
          color: 'neutral',
          completedHabits: [],
          createdAt: now,
          updatedAt: now
        };

    const completedHabits = patch.completedHabits !== undefined
      ? Array.from(new Set(patch.completedHabits.filter(
        (habitId): habitId is string => typeof habitId === 'string' && habitId.length > 0
      )))
      : [...baseEntry.completedHabits];

    const optimisticEntry: DayEntry = {
      ...baseEntry,
      text: patch.text !== undefined ? patch.text : baseEntry.text ?? '',
      journalEntry: patch.journalEntry !== undefined ? patch.journalEntry : baseEntry.journalEntry ?? null,
      color: patch.color ?? baseEntry.color ?? 'neutral',
      completedHabits,
      createdAt: baseEntry.createdAt ?? now,
      updatedAt: now
    };

    const hasContent =
      optimisticEntry.text.trim().length > 0 ||
      (optimisticEntry.journalEntry ?? '').trim().length > 0 ||
      optimisticEntry.completedHabits.length > 0 ||
      optimisticEntry.color !== 'neutral';

    const applyDay = (entry: DayEntry | null, targetDate: string) => {
      const localDays = data.value.days;
      if (entry === null) {
        const nextDays = localDays.filter(day => day.date !== targetDate);
        data.value = { ...data.value, days: nextDays };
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

    if (!hasContent) {
      applyDay(null, dateKey);
    } else {
      applyDay(optimisticEntry, dateKey);
    }
    persist();

    try {
      const res = await retryWithBackoff(
        () => $fetch.raw(`/api/day/${dateKey}`, {
          method: 'PUT',
          body: patch,
        }),
        {
          maxRetries: 2,
          initialDelay: 200,
          onRetry: (attempt, err) => {
            const message = err instanceof Error ? err.message : String(err ?? '');
            console.warn(`[useJournalData] Save retry ${attempt}/2 for ${dateKey}:`, message);
          }
        }
      );

      if (res && res.status === 204) {
        applyDay(null, dateKey);
      } else {
        const responsePayload = res as { data?: unknown; _data?: unknown } | null | undefined;
        const saved = responsePayload?.data ?? responsePayload?._data ?? null;
        if (saved && typeof saved === 'object') {
          applyDay(saved as DayEntry, (saved as DayEntry).date);
        }
      }
      persist();
    } catch (e) {
      data.value = snapshot;
      error.value = 'Failed to save data';
      console.error('[useJournalData] Save failed after retries:', e);
      persist();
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
