import type { AppData, DayEntry } from '../../lib/domain/appData';

export function useDiaryData() {
  const supabase = useSupabaseClient();
  const { isDemoMode } = useDemoMode();
  const demoDiaryBase = useState<AppData | null>('demo:diary-base', () => null);
  const demoDiaryOverlay = useState<Record<string, DayEntry | null>>('demo:diary-overlay', () => ({}));
  const createEmptyState = (): AppData => ({
    version: 1,
    days: [],
    habits: []
  });

  // Shared state across navigation
  const data = useState<AppData>('diary:data', createEmptyState);
  const loading = useState<boolean>('diary:loading', () => false); // skeleton only when not ready yet
  const initialLoaded = useState<boolean>('diary:ready', () => false);
  const error = useState<string | null>('diary:error', () => null);
  const lastFetchedAt = useState<number | null>('diary:lastFetched', () => null);
  const hydrated = useState<boolean>('diary:hydrated', () => false);
  const inFlightState = useState<Promise<void> | null>('diary:inflight', () => null);

  const rebuildDemoDiaryData = () => {
    const base = demoDiaryBase.value ?? createEmptyState();
    const overlayEntries = demoDiaryOverlay.value;
    const overlayList = Object.entries(overlayEntries)
      .filter(([, entry]) => entry)
      .map(([, entry]) => entry!)
    const deletedDates = new Set(
      Object.entries(overlayEntries)
        .filter(([, entry]) => entry === null)
        .map(([date]) => date)
    );
    const replacedDates = new Set(overlayList.map((entry) => entry.date));
    const filteredBaseDays = base.days.filter((day) => !deletedDates.has(day.date) && !replacedDates.has(day.date));
    const mergedDays = [...filteredBaseDays, ...overlayList].sort((a, b) => a.date.localeCompare(b.date));
    data.value = { version: base.version ?? 1, days: mergedDays, habits: base.habits };
    initialLoaded.value = true;
    dataReady.value = true;
    lastFetchedAt.value = Date.now();
  };

  const findBaseDay = (dateKey: string) => demoDiaryBase.value?.days.find(day => day.date === dateKey);

  const resolveDemoDay = (dateKey: string): DayEntry | null => {
    const overlayEntry = demoDiaryOverlay.value[dateKey];
    if (overlayEntry === null) return null;
    if (overlayEntry) return overlayEntry;
    return findBaseDay(dateKey) ?? null;
  };

  const setDemoOverlayDay = (dateKey: string, entry: DayEntry | null | undefined) => {
    const current = { ...demoDiaryOverlay.value };
    if (entry === undefined) {
      const { [dateKey]: _removed, ...rest } = current;
      demoDiaryOverlay.value = rest;
      return;
    }
    current[dateKey] = entry;
    demoDiaryOverlay.value = current;
  };

  const STORAGE_KEY = 'tracker.diary.v1';
  const STORAGE_LAST_KEY = 'tracker.diary.last.v1';
  const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes

  const isClient = import.meta.client;

  const readPersisted = () => {
    if (!isClient) return null as AppData | null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as AppData;
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.days) && Array.isArray(parsed.habits)) {
        return parsed;
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err ?? '');
      console.warn('[useDiaryData] Failed to read cached diary data', message);
    }
    return null;
  };

  const readLastFetched = () => {
    if (!isClient) return null as number | null;
    try {
      const raw = localStorage.getItem(STORAGE_LAST_KEY);
      if (!raw) return null;
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err ?? '');
      console.warn('[useDiaryData] Failed to read diary cache timestamp', message);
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
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err ?? '');
      console.warn('[useDiaryData] Failed to persist diary cache', message);
    }
  };

  const isStale = (now = Date.now()) => {
    const ts = lastFetchedAt.value ?? 0;
    return now - ts > CACHE_TTL_MS;
  };

  // One-time hydration from localStorage (client-only)
  if (isClient && !hydrated.value) {
    if (isDemoMode.value) {
      hydrated.value = true;
    } else {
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
    }
  }

  // Retry helper with exponential backoff for transient network failures
  type RetryError = { response?: { status?: number }; statusCode?: number };

  async function retryWithBackoff<T>(
    fn: () => Promise<T>,
    options: {
      maxRetries?: number;
      initialDelay?: number;
      maxDelay?: number;
      onRetry?: (attempt: number, error: unknown) => void;
    } = {}
  ): Promise<T> {
    const {
      maxRetries = 3,
      initialDelay = 300,
      maxDelay = 3000,
      onRetry = () => {}
    } = options;

    let lastError: unknown;
    
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err: unknown) {
        lastError = err;
        
        // Don't retry on client errors (4xx) or if we've exhausted retries
        const typedError = err as RetryError;
        const status = typedError.response?.status ?? typedError.statusCode;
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

  const loadDemoData = async (opts: { silent?: boolean } = {}) => {
    const silent = !!opts.silent;
    if (!silent) loading.value = true;
    error.value = null;
    try {
      const response = await $fetch<AppData>('/api/app-data', { query: { ts: Date.now() } });
      demoDiaryBase.value = response;
      rebuildDemoDiaryData();
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Failed to load demo data';
      error.value = message;
      console.error('[useDiaryData] Demo load failed:', e);
    } finally {
      if (!silent) loading.value = false;
    }
  };

  // Load data from API with retry logic
  // Cookie-based API auth; no Authorization headers needed

  const loadData = async (opts: { silent?: boolean; force?: boolean } = {}) => {
    if (isDemoMode.value) {
      await loadDemoData({ silent: opts.silent });
      return;
    }

    if (inFlightState.value) return inFlightState.value;

    const mustFetch = !!opts.force || !initialLoaded.value || isStale();
    if (!mustFetch) {
      // Fresh enough; no fetch, no skeleton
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
            onRetry: (attempt, err: unknown) => {
              const message = err instanceof Error ? err.message : String(err ?? '');
              console.warn(`[useDiaryData] Retry attempt ${attempt}/3 after error:`, message);
            }
          }
        );
        data.value = response as AppData;
        error.value = null;
        initialLoaded.value = true;
        lastFetchedAt.value = Date.now();
        persist();
      } catch (e: unknown) {
        const message = e instanceof Error ? e.message : 'Failed to load data';
        error.value = `${message} (after retries)`;
        console.error('[useDiaryData] Load failed after all retries:', e);
      } finally {
        if (!silent) loading.value = false;
        inFlightState.value = null;
      }
    })();
    inFlightState.value = p;
    await p;
  };

  // Re-fetch data on auth events (e.g., after token restoration / sign-in)
  if (isClient) {
    supabase.auth.onAuthStateChange(async (event) => {
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        try {
          await loadData({ silent: true, force: true });
        } catch (err: unknown) {
          console.warn('[useDiaryData] Auth-triggered refresh failed', err);
        }
      }
    });
  }

  // Get day entry
  const getDay = (dateKey: string): DayEntry | undefined => {
    return data.value.days.find(d => d.date === dateKey);
  };

  const upsertDemoDay = (dateKey: string, patch: Partial<DayEntry>) => {
    const now = new Date().toISOString();
    const source = resolveDemoDay(dateKey);
    const baseEntry: DayEntry = source
      ? { ...source }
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
      ? Array.from(new Set(patch.completedHabits.filter((habitId): habitId is string => typeof habitId === 'string' && habitId.length > 0)))
      : [...baseEntry.completedHabits];

    const updatedEntry: DayEntry = {
      ...baseEntry,
      text: patch.text !== undefined ? patch.text : baseEntry.text ?? '',
      diaryEntry: patch.diaryEntry !== undefined ? patch.diaryEntry : baseEntry.diaryEntry ?? null,
      color: patch.color ?? baseEntry.color ?? 'neutral',
      completedHabits,
      createdAt: baseEntry.createdAt ?? now,
      updatedAt: now
    };

    const hasContent =
      updatedEntry.text.trim().length > 0 ||
      (updatedEntry.diaryEntry ?? '').trim().length > 0 ||
      updatedEntry.completedHabits.length > 0 ||
      updatedEntry.color !== 'neutral';

    if (!hasContent) {
      const baseDayExists = !!findBaseDay(dateKey);
      if (baseDayExists) {
        setDemoOverlayDay(dateKey, null);
      } else {
        setDemoOverlayDay(dateKey, undefined);
      }
    } else {
      setDemoOverlayDay(dateKey, updatedEntry);
    }

    rebuildDemoDiaryData();
  };

  // Upsert day entry
  const upsertDay = async (dateKey: string, patch: Partial<DayEntry>) => {
    if (isDemoMode.value) {
      upsertDemoDay(dateKey, patch);
      return;
    }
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
    // Persist optimistic change to survive refresh; server remains source of truth
    persist();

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
            onRetry: (attempt, err: unknown) => {
              const message = err instanceof Error ? err.message : String(err ?? '');
              console.warn(`[useDiaryData] Save retry ${attempt}/2 for ${dateKey}:`, message);
            }
          }
        );

        // If server returned No Content, treat as deletion
        if (res && res.status === 204) {
          applyDay(null, dateKey);
        } else {
          // $fetch.raw places parsed payload on _data (ofetch) or data (h3)
          // If server doesn't return a body, keep the optimistic entry
          const responsePayload = res as { data?: unknown; _data?: unknown } | null | undefined;
          const saved = responsePayload?.data ?? responsePayload?._data ?? null;
          if (saved && typeof saved === 'object') {
            applyDay(saved as DayEntry, (saved as DayEntry).date);
          }
          // If saved is null/undefined but status is success (200-299), keep optimistic update
          // (don't call applyDay again, optimistic entry is already applied)
        }
        // Persist post-save state
        persist();
    } catch (e: unknown) {
      data.value = snapshot;
      error.value = 'Failed to save data';
      console.error('[useDiaryData] Save failed after retries:', e);
      // Persist rollback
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
