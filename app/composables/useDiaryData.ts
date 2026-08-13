import type { AppData, DayEntry } from '../../lib/domain/appData';
import {
  cloneJournalTags,
  deriveLegacyColorFromStatusSelections,
  mergeJournalDayMetadata,
  normalizeJournalStatusSelections,
  normalizeJournalTagIds,
  pickAutoJournalTagSwatch
} from '~~/lib/domain/journal';
import {
  readJsonFromStorage,
  readStringFromStorage,
  removeStorageKey,
  writeJsonToStorage
} from '~~/lib/utils/browserStorage';
import { captureHandledError, extractStatusCode } from '~/utils/sentryHandledError'

const STORAGE_KEY_PREFIX = 'tracker.journal.session.v1';
const LEGACY_STORAGE_KEY_PREFIX = 'tracker.journal.v3';
const LEGACY_STORAGE_LAST_KEY_PREFIX = 'tracker.journal.last.v3';
const LEGACY_STORAGE_RANGE_KEY_PREFIX = 'tracker.journal.range.v3';
const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes

type JournalMeta = {
  earliestDate: string | null;
  yearsWithEntries: number[];
};

type DateRange = { from: string; to: string };
type JournalSnapshot = {
  data: AppData;
  lastFetchedAt: number | null;
  loadedRange: DateRange | null;
};

const isDateKey = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

export function useJournalData() {
  const nuxtApp = useNuxtApp();
  const appApi = useAppApi();
  const supabase = useSupabaseClient();
  const user = useSupabaseUser();
  const { isDemoMode } = useDemoMode();
  const { journalTags, setJournalTags } = useUserPreferences();

  const authUserId = computed<string | null>(() => {
    const u = user.value as any;
    const id = (u?.sub ?? u?.id ?? null) as string | null;
    return typeof id === 'string' && id.length > 0 ? id : null;
  });

  const createEmptyState = (): AppData => ({ version: 1, days: [], habits: [] });
  const createEmptyMeta = (): JournalMeta => ({ earliestDate: null, yearsWithEntries: [] });

  const data = useState<AppData>('journal:data', createEmptyState);
  const meta = useState<JournalMeta>('journal:meta', createEmptyMeta);
  const loading = useState<boolean>('journal:loading', () => false);
  const initialLoaded = useState<boolean>('journal:ready', () => false);
  const error = useState<string | null>('journal:error', () => null);
  const lastFetchedAt = useState<number | null>('journal:lastFetched', () => null);
  const loadedRange = useState<DateRange | null>('journal:range', () => null);
  const lastUnauthorizedAt = useState<number | null>('journal:lastUnauthorizedAt', () => null);
  const hydratedForUid = useState<string | null>('journal:hydratedForUid', () => null);
  const lastAuthUid = useState<string | null>('journal:lastAuthUid', () => null);
  // NOTE: Never store a Promise in useState (it will be serialized into the SSR payload and crash).
  // Keep the in-flight promise on the Nuxt app instance (per-request on SSR, persistent on client).
  type InFlightJournalLoad = {
    promise: Promise<void>;
    range: DateRange | null;
    force: boolean;
  };
  const inflightKey = '__trackerJournalInFlight';
  const getInFlight = (): InFlightJournalLoad | null => (
    ((nuxtApp as unknown as Record<string, unknown>)[inflightKey] as InFlightJournalLoad | null) ?? null
  );
  const setInFlight = (value: InFlightJournalLoad | null) => {
    (nuxtApp as unknown as Record<string, unknown>)[inflightKey] = value;
  };

  const isClient = import.meta.client;

  const ensureKnownJournalTags = (entries: Array<Pick<DayEntry, 'tagIds'>>) => {
    const currentTags = cloneJournalTags(journalTags.value);
    const existingIds = new Set(currentTags.map((tag) => tag.id));
    const missingIds = new Set<string>();

    for (const entry of entries) {
      for (const tagId of normalizeJournalTagIds(entry.tagIds)) {
        if (!existingIds.has(tagId)) {
          missingIds.add(tagId);
        }
      }
    }

    if (missingIds.size === 0) return;

    const nextTags = [...currentTags];
    for (const tagId of missingIds) {
      nextTags.push({
        id: tagId,
        label: tagId.replace(/[-_]+/g, ' ').trim().replace(/\b\w/g, (char) => char.toUpperCase()) || tagId,
        swatch: pickAutoJournalTagSwatch(nextTags, tagId),
        enabled: true,
        sortOrder: nextTags.length
      });
    }

    setJournalTags(nextTags);
  };

  const storageKey = (uid: string) => `${STORAGE_KEY_PREFIX}.${uid}`;
  const legacyStorageKeys = (uid: string) => ({
    data: `${LEGACY_STORAGE_KEY_PREFIX}.${uid}`,
    last: `${LEGACY_STORAGE_LAST_KEY_PREFIX}.${uid}`,
    range: `${LEGACY_STORAGE_RANGE_KEY_PREFIX}.${uid}`
  });

  const readPersisted = (uid: string | null): JournalSnapshot | null => {
    if (!isClient || isDemoMode.value) return null;
    if (!uid) return null;

    const snapshot = readJsonFromStorage<JournalSnapshot>('session', storageKey(uid));
    if (
      snapshot
      && snapshot.data
      && Array.isArray(snapshot.data.days)
      && Array.isArray(snapshot.data.habits)
    ) {
      const range = snapshot.loadedRange;
      return {
        data: snapshot.data,
        lastFetchedAt: Number.isFinite(snapshot.lastFetchedAt) ? snapshot.lastFetchedAt : null,
        loadedRange: range && isDateKey(range.from) && isDateKey(range.to)
          ? (range.from <= range.to ? range : { from: range.to, to: range.from })
          : null
      };
    }

    try {
      const keys = legacyStorageKeys(uid);
      const raw = readStringFromStorage('local', keys.data);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as AppData;
      if (!parsed || !Array.isArray(parsed.days) || !Array.isArray(parsed.habits)) {
        return null;
      }

      const rawLast = readStringFromStorage('local', keys.last);
      const last = rawLast ? Number(rawLast) : null;
      const range = readJsonFromStorage<Partial<DateRange>>('local', keys.range);

      return {
        data: parsed,
        lastFetchedAt: Number.isFinite(last) ? last : null,
        loadedRange: range && isDateKey(range.from) && isDateKey(range.to)
          ? (range.from <= range.to ? { from: range.from, to: range.to } : { from: range.to, to: range.from })
          : null
      };
    } catch (err) {
      console.warn('[useJournalData] Failed to read cached journal data', err);
      return null;
    }
  };

  const persist = () => {
    if (!isClient || isDemoMode.value) return;
    const uid = authUserId.value ?? lastAuthUid.value;
    if (!uid) return;
    const didPersist = writeJsonToStorage('session', storageKey(uid), {
      data: data.value,
      lastFetchedAt: lastFetchedAt.value,
      loadedRange: loadedRange.value
    } satisfies JournalSnapshot);
    if (!didPersist) {
      console.warn('[useJournalData] Failed to persist journal cache');
    }
  };

  const resetLocal = (uidOverride?: string | null) => {
    data.value = createEmptyState();
    meta.value = createEmptyMeta();
    initialLoaded.value = false;
    lastFetchedAt.value = null;
    loadedRange.value = null;
    lastUnauthorizedAt.value = null;
    hydratedForUid.value = null;
    if (isClient && !isDemoMode.value) {
      const uid = uidOverride ?? authUserId.value ?? lastAuthUid.value;
      try {
        if (uid) {
          removeStorageKey('session', storageKey(uid));
          const legacyKeys = legacyStorageKeys(uid);
          removeStorageKey('local', legacyKeys.data);
          removeStorageKey('local', legacyKeys.last);
          removeStorageKey('local', legacyKeys.range);
        }
        // Back-compat cleanup (old unscoped keys).
        removeStorageKey('local', 'tracker.journal.v1');
        removeStorageKey('local', 'tracker.journal.last.v1');
        removeStorageKey('local', 'tracker.journal.range.v1');
        removeStorageKey('local', 'tracker.journal.v2');
        removeStorageKey('local', 'tracker.journal.last.v2');
        removeStorageKey('local', 'tracker.journal.range.v2');
      } catch (err) {
        console.warn('[useJournalData] Failed to clear journal cache', err);
      }
    }
  };

  const isStale = (now = Date.now()) => {
    const ts = lastFetchedAt.value ?? 0;
    return now - ts > CACHE_TTL_MS;
  };

  const hydrateFromStorage = (uid: string) => {
    if (!isClient || isDemoMode.value) return;
    if (hydratedForUid.value === uid) return;

    hydratedForUid.value = uid;
    const cached = readPersisted(uid);
    if (cached) {
      if (
        initialLoaded.value
        && lastFetchedAt.value != null
        && cached.lastFetchedAt != null
        && lastFetchedAt.value >= cached.lastFetchedAt
      ) {
        return;
      }
      data.value = cached.data;
      ensureKnownJournalTags(cached.data.days);
      initialLoaded.value = true;
      lastFetchedAt.value = cached.lastFetchedAt;
      loadedRange.value = cached.loadedRange;
    }
  };

  if (isClient) {
    watch(
      () => authUserId.value,
      (uid) => {
        if (!uid) return;
        hydrateFromStorage(uid);
      },
      { immediate: true }
    );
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

  const loadMeta = async (opts: { force?: boolean } = {}) => {
    if (isDemoMode.value) {
      // Demo-mode writes are overlayed client-side; we derive year options from loaded data.
      const years = new Set<number>();
      for (const day of data.value.days) {
        const [yStr = '0'] = day.date.split('-');
        const y = Number.parseInt(yStr, 10);
        if (!Number.isNaN(y)) years.add(y);
      }
      meta.value = { earliestDate: null, yearsWithEntries: Array.from(years).sort((a, b) => a - b) };
      return;
    }

    if (!opts.force && meta.value.yearsWithEntries.length > 0) {
      return;
    }

    try {
      const payload = await appApi.fetchApi<JournalMeta>('/api/journal/meta');
      if (payload && Array.isArray(payload.yearsWithEntries)) {
        meta.value = {
          earliestDate: typeof payload.earliestDate === 'string' ? payload.earliestDate : null,
          yearsWithEntries: payload.yearsWithEntries.filter((n) => Number.isFinite(n)).sort((a, b) => a - b)
        };
      }
    } catch (err: any) {
      const status = (err as { response?: { status?: number }; statusCode?: number })?.response?.status ?? err?.statusCode;
      if (status === 401) {
        // Ignore unauthenticated fetch errors; auth middleware will redirect.
        return;
      }
      console.warn('[useJournalData] Failed to load journal meta', err);
    }
  };

  const applyFetchedData = (
    incoming: AppData,
    options: { range?: DateRange | null; fetchedAt?: number; persistCache?: boolean } = {}
  ) => {
    const range = options.range ?? null;
    const existingDays = Array.isArray(data.value.days) ? data.value.days : [];
    const keepOutsideRange =
      range?.from && range?.to
        ? existingDays.filter((day) => day.date < range.from || day.date > range.to)
        : [];
    const mergedDays = [...keepOutsideRange, ...(incoming.days || [])].sort((a, b) => a.date.localeCompare(b.date));
    const MAX_CACHED_DAYS = 1800;
    const prunedDays = mergedDays.length > MAX_CACHED_DAYS ? mergedDays.slice(mergedDays.length - MAX_CACHED_DAYS) : mergedDays;

    data.value = {
      version: incoming.version ?? data.value.version ?? 1,
      habits: Array.isArray(incoming.habits) ? incoming.habits : data.value.habits,
      days: prunedDays
    };
    ensureKnownJournalTags(prunedDays);
    initialLoaded.value = true;
    error.value = null;
    lastFetchedAt.value = options.fetchedAt ?? Date.now();
    if (range) {
      loadedRange.value = range;
    }
    if (options.persistCache !== false) {
      persist();
    }
  };

  const loadData = async (opts: { silent?: boolean; force?: boolean; range?: Partial<DateRange> | null } = {}) => {
    // Do not hard-block on client auth hydration. Server cookies may already be
    // valid even when `useSupabaseUser()` is momentarily null after refresh.
    if (
      !isDemoMode.value
      && !opts.force
      && !user.value
      && !lastAuthUid.value
      && lastUnauthorizedAt.value
      && Date.now() - lastUnauthorizedAt.value < 10_000
    ) {
      return Promise.resolve();
    }

    // Avoid noisy retry loops if we recently received a 401 (e.g. stale user
    // state while auth middleware is redirecting).
    if (!opts.force && lastUnauthorizedAt.value && Date.now() - lastUnauthorizedAt.value < 10_000) {
      return Promise.resolve();
    }

    const nextRange: DateRange | null = (() => {
      const from = isDateKey(opts.range?.from) ? opts.range?.from : loadedRange.value?.from;
      const to = isDateKey(opts.range?.to) ? opts.range?.to : loadedRange.value?.to;
      if (isDateKey(from) && isDateKey(to)) {
        return from <= to ? { from, to } : { from: to, to: from };
      }
      return null;
    })();

    const rangeChanged =
      !!nextRange &&
      (!!loadedRange.value === false ||
        loadedRange.value?.from !== nextRange.from ||
        loadedRange.value?.to !== nextRange.to);

    const mustFetch = !!opts.force || !initialLoaded.value || isStale() || rangeChanged;
    if (!mustFetch) {
      return Promise.resolve();
    }

    const existing = getInFlight();
    if (existing) {
      const sameRange =
        (!existing.range && !nextRange)
        || (existing.range?.from === nextRange?.from && existing.range?.to === nextRange?.to);
      if (sameRange && (!!existing.force || !opts.force)) {
        return existing.promise;
      }

      await existing.promise;
      return loadData(opts);
    }

    const silent = initialLoaded.value || !!opts.silent;
    if (!silent) loading.value = true;
    error.value = null;

    const p = (async () => {
      try {
        await loadMeta();
        const response = await retryWithBackoff(
          () => appApi.fetchApi('/api/app-data', {
            query: {
              from: nextRange?.from,
              to: nextRange?.to
            }
          }),
          {
            maxRetries: 3,
            initialDelay: 300,
            onRetry: (attempt, err) => {
              const message = err instanceof Error ? err.message : String(err ?? '');
              console.warn(`[useJournalData] Retry attempt ${attempt}/3 after error:`, message);
            }
          }
        );
        const incoming = response as AppData;
        const from = nextRange?.from;
        const to = nextRange?.to;
        const existingDays = Array.isArray(data.value.days) ? data.value.days : [];
        const keepOutsideRange =
          from && to
            ? existingDays.filter((d) => d.date < from || d.date > to)
            : [];
        const mergedDays = [...keepOutsideRange, ...(incoming.days || [])].sort((a, b) => a.date.localeCompare(b.date));
        // Soft cap to avoid unbounded growth if user scrolls years endlessly.
        const MAX_CACHED_DAYS = 1800;
        const prunedDays = mergedDays.length > MAX_CACHED_DAYS ? mergedDays.slice(mergedDays.length - MAX_CACHED_DAYS) : mergedDays;

        data.value = {
          version: incoming.version ?? data.value.version ?? 1,
          habits: Array.isArray(incoming.habits) ? incoming.habits : data.value.habits,
          days: prunedDays
        };
        ensureKnownJournalTags(prunedDays);
        initialLoaded.value = true;
        lastFetchedAt.value = Date.now();
        loadedRange.value = nextRange;
        persist();
      } catch (e) {
        const err = e as { response?: { status?: number }; statusCode?: number; message?: string } | null | undefined;
        const status = err?.response?.status ?? err?.statusCode;
        if (status === 401) {
          // Treat unauthenticated reads as a no-op. Auth middleware will redirect
          // away from protected pages, and we should not spam errors/retries.
          lastUnauthorizedAt.value = Date.now();
          return;
        }

        const message = err?.message ? String(err.message) : 'Failed to load data';
        error.value = `${message} (after retries)`;
        console.error('[useJournalData] Load failed after all retries:', e);
        captureHandledError(e, {
          feature: 'journal',
          operation: 'load_data',
          level: 'error',
          statusCode: extractStatusCode(e)
        })
      } finally {
        if (!silent) loading.value = false;
        setInFlight(null);
      }
    })();
    setInFlight({
      promise: p,
      range: nextRange,
      force: !!opts.force
    });
    await p;
  };

  if (isClient) {
    const authListenerKey = '__trackerJournalAuthListenerAttached';

    if (!(nuxtApp as any)[authListenerKey]) {
      (nuxtApp as any)[authListenerKey] = true;

      supabase.auth.onAuthStateChange((event, session) => {
        const evt = String(event || '').toUpperCase();
        const uid =
          (session as any)?.user?.id ??
          (session as any)?.user?.sub ??
          (user.value as any)?.id ??
          (user.value as any)?.sub ??
          null;

        if (evt === 'SIGNED_OUT') {
          const prevUid = lastAuthUid.value ?? authUserId.value;
          lastAuthUid.value = null;
          hydratedForUid.value = null;
          resetLocal(prevUid ?? null);
          return;
        }

        if (evt === 'SIGNED_IN') {
          const nextUid = typeof uid === 'string' && uid.length > 0 ? uid : null;
          const prevUid = lastAuthUid.value;
          lastAuthUid.value = nextUid;

          // Only treat SIGNED_IN as a cache boundary when the user actually changed.
          if (prevUid && nextUid && prevUid !== nextUid) {
            resetLocal(prevUid);
          }

          if (nextUid) {
            hydrateFromStorage(nextUid);
          }
          // Supabase runs auth callbacks while holding its session lock.
          setTimeout(() => {
            // On sign-in, always ensure we have a fresh snapshot for this user.
            void loadData({ silent: true, force: true }).catch((err) => {
              console.warn('[useJournalData] Auth-triggered refresh failed', err);
            });
          }, 0);
        }
      });
    }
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
          statusSelections: {},
          tagIds: [],
          completedHabits: [],
          mediaCount: 0,
          createdAt: now,
          updatedAt: now
        };

    const metadata = mergeJournalDayMetadata(baseEntry, {
      color: patch.color,
      statusSelections: patch.statusSelections,
      tagIds: patch.tagIds
    });

    const completedHabits = patch.completedHabits !== undefined
      ? Array.from(new Set(patch.completedHabits.filter(
        (habitId): habitId is string => typeof habitId === 'string' && habitId.length > 0
      )))
      : [...baseEntry.completedHabits];

    const optimisticEntry: DayEntry = {
      ...baseEntry,
      text: patch.text !== undefined ? patch.text : baseEntry.text ?? '',
      journalEntry: patch.journalEntry !== undefined ? patch.journalEntry : baseEntry.journalEntry ?? null,
      color: metadata.color,
      statusSelections: metadata.statusSelections,
      tagIds: metadata.tagIds,
      completedHabits,
      createdAt: baseEntry.createdAt ?? now,
      updatedAt: now
    };

    const hasContent =
      optimisticEntry.text.trim().length > 0 ||
      (optimisticEntry.journalEntry ?? '').trim().length > 0 ||
      optimisticEntry.completedHabits.length > 0 ||
      Object.keys(optimisticEntry.statusSelections).length > 0 ||
      optimisticEntry.tagIds.length > 0;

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

    // Optimistically reflect the day update in-memory for immediate UI feedback
    // across Home and Journal. Do not persist this optimistic state to storage
    // until the server confirms.
    if (hasContent) {
      applyDay(optimisticEntry, dateKey);
      ensureKnownJournalTags([optimisticEntry]);
    } else {
      applyDay(null, dateKey);
    }

    try {
      const res = await retryWithBackoff(
        () => appApi.fetchApiRaw(`/api/day/${dateKey}`, {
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
          const savedEntry = saved as DayEntry;
          const mergedSavedEntry: DayEntry = {
            ...optimisticEntry,
            ...savedEntry,
            mediaCount: savedEntry.mediaCount ?? optimisticEntry.mediaCount ?? 0,
            mediaThumbUrl: savedEntry.mediaThumbUrl ?? optimisticEntry.mediaThumbUrl ?? null,
            mediaThumbPreviewUrl: savedEntry.mediaThumbPreviewUrl ?? optimisticEntry.mediaThumbPreviewUrl ?? null
          };
          applyDay(mergedSavedEntry, mergedSavedEntry.date);
          ensureKnownJournalTags([mergedSavedEntry]);
        } else if (hasContent) {
          applyDay(optimisticEntry, dateKey);
        } else {
          applyDay(null, dateKey);
        }
      }
      persist();
    } catch (e) {
      data.value = snapshot;
      error.value = 'Failed to save data';
      console.error('[useJournalData] Save failed after retries:', e);
      captureHandledError(e, {
        feature: 'journal',
        operation: 'save_day',
        level: 'error',
        statusCode: extractStatusCode(e),
        tags: { has_content: hasContent }
      })
      throw e;
    }
  };

  const dataReady = computed(() => initialLoaded.value);

  // Internal escape hatch for rare cases where the caller needs to replace the
  // cached app-data payload (e.g. client-side prefetch merge). Prefer `upsertDay`
  // for normal writes.
  const setData = (next: AppData) => {
    data.value = next;
    ensureKnownJournalTags(next.days);
  };

  const removeMetadataReferences = (payload: {
    statusOptions?: Array<{ seriesId: string; optionId: string }>;
    tagIds?: string[];
  }) => {
    const statusOptions = (payload.statusOptions ?? [])
      .map((item) => ({
        seriesId: item.seriesId.trim(),
        optionId: item.optionId.trim()
      }))
      .filter((item) => item.seriesId && item.optionId);
    const tagIdsToRemove = new Set(normalizeJournalTagIds(payload.tagIds ?? []));

    if (statusOptions.length === 0 && tagIdsToRemove.size === 0) return;

    let changed = false;
    const nextDays = data.value.days.map((day) => {
      let statusSelections = normalizeJournalStatusSelections(day.statusSelections);
      const tagIds = normalizeJournalTagIds(day.tagIds);
      let dayChanged = false;

      for (const item of statusOptions) {
        if (statusSelections[item.seriesId] === item.optionId) {
          const { [item.seriesId]: _removed, ...rest } = statusSelections;
          statusSelections = rest;
          dayChanged = true;
        }
      }

      const nextTagIds = tagIds.filter((tagId) => !tagIdsToRemove.has(tagId));
      if (nextTagIds.length !== tagIds.length) {
        dayChanged = true;
      }

      if (!dayChanged) return day;

      changed = true;
      return {
        ...day,
        color: deriveLegacyColorFromStatusSelections(statusSelections),
        statusSelections,
        tagIds: nextTagIds
      };
    });

    if (!changed) return;
    data.value = { ...data.value, days: nextDays };
    persist();
  };

  return {
    data: computed(() => data.value),
    meta: computed(() => meta.value),
    loading: computed(() => loading.value),
    error: computed(() => error.value),
    dataReady,
    loadData,
    loadMeta,
    applyFetchedData,
    getDay,
    upsertDay,
    setData,
    removeMetadataReferences
  };
}
