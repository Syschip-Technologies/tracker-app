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
import { billingMutationProblem } from '~~/lib/domain/billingErrors';
import { captureHandledError, extractStatusCode } from '~/utils/sentryHandledError'

const STORAGE_KEY_PREFIX = 'tracker.journal.cache.v2';
const SESSION_STORAGE_KEY_PREFIX = 'tracker.journal.session.v1';
const LEGACY_STORAGE_KEY_PREFIX = 'tracker.journal.v3';
const LEGACY_STORAGE_LAST_KEY_PREFIX = 'tracker.journal.last.v3';
const LEGACY_STORAGE_RANGE_KEY_PREFIX = 'tracker.journal.range.v3';
const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes
const MAX_CACHED_RANGE_DAYS = 730;
const MAX_PERSISTED_CACHE_BYTES = 3 * 1024 * 1024;

type JournalMeta = {
  earliestDate: string | null;
  yearsWithEntries: number[];
};

type DateRange = { from: string; to: string };
type CachedRange = DateRange & { fetchedAt: number; touchedAt: number };
type JournalSnapshot = {
  data: AppData;
  ranges?: CachedRange[];
  // Kept solely to migrate the previous single-range snapshot format.
  lastFetchedAt?: number | null;
  loadedRange?: DateRange | null;
};

const isDateKey = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

export function useJournalData() {
  const nuxtApp = useNuxtApp();
  const appApi = useAppApi();
  // Day writes run one at a time per date, shared by every caller (web modal, mobile modal, Today quick journal):
  // a retried older save can never reach the server after a newer one, and each write's rollback snapshot is the
  // settled result of the one before it, never another write's unconfirmed value. Editors keep their own draft, so
  // the short wait is not visible while typing.
  const dayWriteChains: Map<string, Promise<unknown>> = ((nuxtApp as any).__journalDayWriteChains ??= new Map());
  const persistAfterWritesKey = '__journalPersistAfterWrites';
  // Counts write attempts per day across every caller, so a deferred Retry can tell a newer write happened anywhere.
  const dayWriteAttempts: Map<string, number> = ((nuxtApp as any).__journalDayWriteAttempts ??= new Map());
  const supabase = useSupabaseClient();
  const user = useSupabaseUser();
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
  const cachedRanges = useState<CachedRange[]>('journal:cachedRanges', () => []);
  const dataOwnerUid = useState<string | null>('journal:dataOwnerUid', () => null);
  const lastUnauthorizedAt = useState<number | null>('journal:lastUnauthorizedAt', () => null);
  const hydratedForUid = useState<string | null>('journal:hydratedForUid', () => null);
  const lastAuthUid = useState<string | null>('journal:lastAuthUid', () => null);
  // NOTE: Never store a Promise in useState (it will be serialized into the SSR payload and crash).
  // Keep the in-flight promise on the Nuxt app instance (per-request on SSR, persistent on client).
  type InFlightJournalLoad = {
    promise: Promise<void>;
    uid: string | null;
    range: DateRange | null;
    force: boolean;
  };
  const inflightKey = '__trackerJournalInFlightByRange';
  const getInflightLoads = (): Map<string, InFlightJournalLoad> => {
    const app = nuxtApp as unknown as Record<string, unknown>;
    const existing = app[inflightKey];
    if (existing instanceof Map) return existing as Map<string, InFlightJournalLoad>;
    const loads = new Map<string, InFlightJournalLoad>();
    app[inflightKey] = loads;
    return loads;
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
  const sessionStorageKey = (uid: string) => `${SESSION_STORAGE_KEY_PREFIX}.${uid}`;
  const legacyStorageKeys = (uid: string) => ({
    data: `${LEGACY_STORAGE_KEY_PREFIX}.${uid}`,
    last: `${LEGACY_STORAGE_LAST_KEY_PREFIX}.${uid}`,
    range: `${LEGACY_STORAGE_RANGE_KEY_PREFIX}.${uid}`
  });

  const normalizeRange = (range: Partial<DateRange> | null | undefined): DateRange | null => {
    if (!range || !isDateKey(range.from) || !isDateKey(range.to)) return null;
    return range.from <= range.to ? { from: range.from, to: range.to } : { from: range.to, to: range.from };
  };

  const rangeDayCount = (range: DateRange) => {
    const from = Date.parse(`${range.from}T00:00:00Z`);
    const to = Date.parse(`${range.to}T00:00:00Z`);
    if (!Number.isFinite(from) || !Number.isFinite(to)) return Number.POSITIVE_INFINITY;
    return Math.floor((to - from) / 86_400_000) + 1;
  };

  const rangeContains = (outer: DateRange, inner: DateRange) => (
    outer.from <= inner.from && outer.to >= inner.to
  );

  const normalizeCachedRanges = (ranges: unknown, legacyRange?: DateRange | null, legacyFetchedAt?: number | null) => {
    const now = Date.now();
    const values = Array.isArray(ranges) ? ranges : [];
    const normalized = values.flatMap((value) => {
      if (!value || typeof value !== 'object') return [];
      const range = normalizeRange(value as Partial<DateRange>);
      const fetchedAt = Number((value as Partial<CachedRange>).fetchedAt);
      const touchedAt = Number((value as Partial<CachedRange>).touchedAt);
      if (!range || !Number.isFinite(fetchedAt)) return [];
      const safeFetchedAt = Math.min(fetchedAt, now);
      return [{ ...range, fetchedAt: safeFetchedAt, touchedAt: Number.isFinite(touchedAt) ? Math.min(touchedAt, now) : safeFetchedAt }];
    });

    if (normalized.length === 0 && legacyRange && Number.isFinite(legacyFetchedAt)) {
      normalized.push({ ...legacyRange, fetchedAt: legacyFetchedAt!, touchedAt: legacyFetchedAt! });
    }

    return normalized
      .sort((a, b) => b.touchedAt - a.touchedAt || b.fetchedAt - a.fetchedAt)
      .filter((range, index, list) => !list.slice(0, index).some((other) => (
        other.from === range.from && other.to === range.to
      )))
      .slice(0, 24)
      .map((range) => ({ ...range, touchedAt: Math.min(range.touchedAt, now) }));
  };

  const isRangeFresh = (range: DateRange | null, now = Date.now()) => {
    if (!range) return false;
    return cachedRanges.value.some((cached) => (
      rangeContains(cached, range) && now - cached.fetchedAt <= CACHE_TTL_MS
    ));
  };

  const hasRangeCoverage = (range: Partial<DateRange> | null | undefined) => {
    const normalized = normalizeRange(range);
    return normalized
      ? cachedRanges.value.some((cached) => rangeContains(cached, normalized))
      : false;
  };

  const compactCache = (nextRanges = cachedRanges.value, nextDays = data.value.days) => {
    const retained: CachedRange[] = [];
    let usedRangeDays = 0;
    for (const range of [...nextRanges].sort((a, b) => b.touchedAt - a.touchedAt || b.fetchedAt - a.fetchedAt)) {
      const span = rangeDayCount(range);
      if (!Number.isFinite(span) || usedRangeDays + span > MAX_CACHED_RANGE_DAYS) continue;
      retained.push(range);
      usedRangeDays += span;
    }
    const retainedDays = nextDays.filter((day) => retained.some((range) => (
      day.date >= range.from && day.date <= range.to
    )));
    return { ranges: retained, days: retainedDays };
  };

  const readPersisted = (uid: string | null): JournalSnapshot | null => {
    if (!isClient) return null;
    if (!uid) return null;

    const isValidSnapshot = (value: JournalSnapshot | null): value is JournalSnapshot => Boolean(
      value
      && value.data
      && Array.isArray(value.data.days)
      && Array.isArray(value.data.habits)
    );
    const persistedSnapshot = readJsonFromStorage<JournalSnapshot>('local', storageKey(uid));
    const sessionSnapshot = readJsonFromStorage<JournalSnapshot>('session', sessionStorageKey(uid));
    const snapshot = isValidSnapshot(persistedSnapshot)
      ? persistedSnapshot
      : isValidSnapshot(sessionSnapshot)
        ? sessionSnapshot
        : null;
    if (snapshot) {
      const range = normalizeRange(snapshot.loadedRange);
      return {
        data: snapshot.data,
        ranges: normalizeCachedRanges(
          snapshot.ranges,
          range,
          Number.isFinite(snapshot.lastFetchedAt) ? snapshot.lastFetchedAt : null
        )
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
        ranges: normalizeCachedRanges(
          [],
          normalizeRange(range),
          Number.isFinite(last) ? last : null
        )
      };
    } catch {
      console.warn('[useJournalData] cache_read_failed');
      return null;
    }
  };

  const persist = () => {
    if (!isClient) return;
    const uid = authUserId.value ?? lastAuthUid.value;
    if (!uid) return;
    if (dataOwnerUid.value && dataOwnerUid.value !== uid) return;
    const compacted = compactCache();
    if (
      compacted.ranges.length !== cachedRanges.value.length
      || compacted.days.length !== data.value.days.length
    ) {
      cachedRanges.value = compacted.ranges;
      data.value = { ...data.value, days: compacted.days };
    }
    const snapshot: JournalSnapshot = {
      data: {
        ...data.value,
        // Inline previews can be several megabytes; fetchable thumb URLs still render from cache.
        days: data.value.days.map((day) => ({ ...day, mediaThumbPreviewUrl: null }))
      },
      ranges: cachedRanges.value
    };
    const serialized = JSON.stringify(snapshot);
    let didPersist = false;
    if (serialized.length <= MAX_PERSISTED_CACHE_BYTES) {
      didPersist = writeJsonToStorage('local', storageKey(uid), snapshot);
      if (didPersist) {
        removeStorageKey('session', sessionStorageKey(uid));
      } else {
        // Never let an older persistent snapshot mask the fresh session fallback.
        removeStorageKey('local', storageKey(uid));
        didPersist = writeJsonToStorage('session', sessionStorageKey(uid), snapshot);
      }
    } else {
      removeStorageKey('local', storageKey(uid));
      removeStorageKey('session', sessionStorageKey(uid));
    }
    if (!didPersist) {
      console.warn('[useJournalData] Failed to persist journal cache');
    }
  };

  const resetLocal = (uidOverride?: string | null) => {
    data.value = createEmptyState();
    meta.value = createEmptyMeta();
    initialLoaded.value = false;
    cachedRanges.value = [];
    dataOwnerUid.value = null;
    lastUnauthorizedAt.value = null;
    hydratedForUid.value = null;
    if (isClient) {
      const uid = uidOverride ?? authUserId.value ?? lastAuthUid.value;
      try {
        if (uid) {
          removeStorageKey('local', storageKey(uid));
          removeStorageKey('session', sessionStorageKey(uid));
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
      } catch {
        console.warn('[useJournalData] cache_clear_failed');
      }
    }
  };

  const hydrateFromStorage = (uid: string) => {
    if (!isClient) return;
    if (hydratedForUid.value === uid) return;

    hydratedForUid.value = uid;
    const cached = readPersisted(uid);
    if (cached) {
      const compacted = compactCache(cached.ranges ?? [], cached.data.days);
      data.value = { ...cached.data, days: compacted.days };
      cachedRanges.value = compacted.ranges;
      dataOwnerUid.value = uid;
      ensureKnownJournalTags(compacted.days);
      initialLoaded.value = true;
    }
  };

  if (isClient) {
    watch(
      () => authUserId.value,
      (uid) => {
        if (!uid) return;
        const previousUid = lastAuthUid.value;
        const ownerUid = dataOwnerUid.value;
        if ((previousUid && previousUid !== uid) || (ownerUid && ownerUid !== uid)) {
          // Never leave one user's in-memory journal visible while another
          // user's client auth state is settling.
          resetLocal(previousUid ?? ownerUid);
        }
        lastAuthUid.value = uid;
        // SSR may already have rendered this user's data. Only let browser
        // storage hydrate an empty client state.
        if (initialLoaded.value) {
          dataOwnerUid.value = uid;
          return;
        }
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
      console.warn('[useJournalData] metadata_load_failed');
    }
  };

  type DayRevision = { revision: number };
  const dayRevisionsKey = '__trackerJournalDayRevisions';
  const getDayRevisions = () => {
    const app = nuxtApp as unknown as Record<string, unknown>;
    const existing = app[dayRevisionsKey];
    if (existing instanceof Map) return existing as Map<string, DayRevision>;
    const revisions = new Map<string, DayRevision>();
    app[dayRevisionsKey] = revisions;
    return revisions;
  };
  const revisionSequenceKey = '__trackerJournalRevisionSequence';
  const getRevisionSequence = () => Number(
    (nuxtApp as unknown as Record<string, unknown>)[revisionSequenceKey] ?? 0
  ) || 0;
  const markDayChanged = (date: string) => {
    const revision = getRevisionSequence() + 1;
    (nuxtApp as unknown as Record<string, unknown>)[revisionSequenceKey] = revision;
    getDayRevisions().set(date, { revision });
    return revision;
  };
  const dayChangedAfter = (date: string, revision: number) => (
    (getDayRevisions().get(date)?.revision ?? 0) > revision
  );
  const pendingDayWritesKey = '__trackerJournalPendingDayWrites';
  const getPendingDayWrites = () => {
    const app = nuxtApp as unknown as Record<string, unknown>;
    const existing = app[pendingDayWritesKey];
    if (existing instanceof Map) return existing as Map<string, number>;
    const writes = new Map<string, number>();
    app[pendingDayWritesKey] = writes;
    return writes;
  };
  const beginDayWrite = (date: string) => {
    const writes = getPendingDayWrites();
    writes.set(date, (writes.get(date) ?? 0) + 1);
  };
  const endDayWrite = (date: string) => {
    const writes = getPendingDayWrites();
    const count = writes.get(date) ?? 0;
    if (count <= 1) writes.delete(date);
    else writes.set(date, count - 1);
  };
  const hasPendingDayWrite = (date: string) => (getPendingDayWrites().get(date) ?? 0) > 0;

  const markRangeFetched = (range: DateRange, fetchedAt: number, compactData = true) => {
    const next: CachedRange[] = [
      { ...range, fetchedAt, touchedAt: fetchedAt },
      ...cachedRanges.value.filter((cached) => !rangeContains(range, cached))
    ];
    if (!compactData) {
      cachedRanges.value = next;
      return;
    }
    const compacted = compactCache(next);
    cachedRanges.value = compacted.ranges;
    data.value = { ...data.value, days: compacted.days };
  };

  const markDayFetched = (date: string, fetchedAt = Date.now()) => {
    markRangeFetched({ from: date, to: date }, fetchedAt, false);
  };

  const mergeFetchedRange = (
    incoming: AppData,
    range: DateRange,
    requestRevision: number,
    fetchedAt: number,
    clearError = true
  ) => {
    const incomingByDate = new Map(
      (incoming.days ?? [])
        .filter((day) => day.date >= range.from && day.date <= range.to)
        .map((day) => [day.date, day] as const)
    );
    const mergedDays: DayEntry[] = [];
    const seen = new Set<string>();

    for (const existing of data.value.days) {
      const inFetchedRange = existing.date >= range.from && existing.date <= range.to;
      if (!inFetchedRange || dayChangedAfter(existing.date, requestRevision) || hasPendingDayWrite(existing.date)) {
        mergedDays.push(existing);
        seen.add(existing.date);
        continue;
      }
      const fetched = incomingByDate.get(existing.date);
      if (fetched) {
        mergedDays.push(fetched);
        seen.add(existing.date);
      }
    }
    for (const [date, fetched] of incomingByDate) {
      // A day can have been created, updated, or deleted after this request
      // began. Do not resurrect or overwrite that local state with its older
      // response, even when the day no longer exists in the current array.
      if (!seen.has(date) && !dayChangedAfter(date, requestRevision) && !hasPendingDayWrite(date)) {
        mergedDays.push(fetched);
      }
    }

    data.value = {
      version: incoming.version ?? data.value.version ?? 1,
      habits: Array.isArray(incoming.habits) ? incoming.habits : data.value.habits,
      days: mergedDays.sort((a, b) => a.date.localeCompare(b.date))
    };
    ensureKnownJournalTags(data.value.days);
    initialLoaded.value = true;
    if (clearError) error.value = null;
    markRangeFetched(range, fetchedAt);
  };

  const applyFetchedData = (
    incoming: AppData,
    options: {
      range?: DateRange | null;
      fetchedAt?: number;
      persistCache?: boolean;
      requestRevision?: number;
      clearError?: boolean;
    } = {}
  ) => {
    const range = options.range ? normalizeRange(options.range) : null;
    if (!range) return;
    mergeFetchedRange(
      incoming,
      range,
      options.requestRevision ?? getRevisionSequence(),
      options.fetchedAt ?? Date.now(),
      options.clearError !== false
    );
    if (options.persistCache !== false) {
      persist();
    }
  };

  const loadData = async (opts: { silent?: boolean; force?: boolean; range?: Partial<DateRange> | null; background?: boolean } = {}) => {
    // Do not hard-block on client auth hydration. Server cookies may already be
    // valid even when `useSupabaseUser()` is momentarily null after refresh.
    if (
      !opts.force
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

    const nextRange: DateRange = normalizeRange(opts.range) ?? (() => {
      const now = new Date();
      const year = now.getUTCFullYear();
      return { from: `${year}-01-01`, to: now.toISOString().slice(0, 10) };
    })();

    const mustFetch = !!opts.force || !initialLoaded.value || !isRangeFresh(nextRange);
    if (!mustFetch) {
      cachedRanges.value = cachedRanges.value.map((cached) => (
        rangeContains(cached, nextRange) ? { ...cached, touchedAt: Date.now() } : cached
      ));
      return Promise.resolve();
    }

    const requestUid = authUserId.value ?? lastAuthUid.value;
    const requestKey = `${requestUid ?? 'anonymous'}:${nextRange.from}:${nextRange.to}`;
    const inFlightLoads = getInflightLoads();
    const existing = inFlightLoads.get(requestKey);
    if (existing) {
      return existing.promise;
    }

    const silent = initialLoaded.value || !!opts.silent;
    if (!silent) loading.value = true;
    if (!opts.background) error.value = null;
    const requestRevision = getRevisionSequence();

    const p = (async () => {
      try {
        if (!opts.background) {
          await loadMeta();
        }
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
            onRetry: opts.background
              ? () => {}
              : (attempt) => {
                  console.warn('[useJournalData] request_retry', { attempt });
                }
          }
        );
        const activeUid = authUserId.value ?? lastAuthUid.value;
        if (activeUid !== requestUid) return;
        if (requestUid) dataOwnerUid.value = requestUid;
        applyFetchedData(response as AppData, {
          range: nextRange,
          fetchedAt: Date.now(),
          requestRevision,
          clearError: !opts.background
        });
      } catch (e) {
        const err = e as { response?: { status?: number }; statusCode?: number; message?: string } | null | undefined;
        const status = err?.response?.status ?? err?.statusCode;
        if (status === 401) {
          // Treat unauthenticated reads as a no-op. Auth middleware will redirect
          // away from protected pages, and we should not spam errors/retries.
          lastUnauthorizedAt.value = Date.now();
          return;
        }

        if (opts.background) {
          console.warn('[useJournalData] background_prefetch_failed');
        } else {
          error.value = 'Failed to load journal data. Please try again.';
          console.error('[useJournalData] load_failed_after_retries');
          captureHandledError(e, {
            feature: 'journal',
            operation: 'load_data',
            level: 'error',
            statusCode: extractStatusCode(e)
          });
        }
      } finally {
        if (!silent) loading.value = false;
        inFlightLoads.delete(requestKey);
      }
    })();
    inFlightLoads.set(requestKey, {
      promise: p,
      uid: requestUid,
      range: nextRange,
      force: !!opts.force
    });
    await p;
  };

  const prefetchRange = (range: DateRange) => loadData({
    silent: true,
    background: true,
    range
  });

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
          const ownerUid = dataOwnerUid.value;
          lastAuthUid.value = nextUid;

          // Do not reveal a previous account's in-memory data while the new
          // session is becoming available.
          if (nextUid && ((prevUid && prevUid !== nextUid) || (ownerUid && ownerUid !== nextUid))) {
            resetLocal(prevUid ?? ownerUid);
          }

          if (nextUid && !initialLoaded.value) {
            hydrateFromStorage(nextUid);
          }
          // Supabase runs auth callbacks while holding its session lock.
          setTimeout(() => {
            // On sign-in, always ensure we have a fresh snapshot for this user.
            void loadData({ silent: true, force: true }).catch(() => {
              console.warn('[useJournalData] auth_refresh_failed');
            });
          }, 0);
        }
      });
    }
  }

  const getDay = (dateKey: string): DayEntry | undefined => {
    return data.value.days.find(d => d.date === dateKey);
  };

  const upsertDay = (dateKey: string, patch: Partial<DayEntry>): Promise<void> => {
    const owner = authUserId.value;
    dayWriteAttempts.set(dateKey, (dayWriteAttempts.get(dateKey) ?? 0) + 1);
    const previous = dayWriteChains.get(dateKey) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(() => {
      // Queued under another account: never send it or touch the new account's state.
      if (authUserId.value !== owner) throw new Error('journal_write_account_changed');
      return runUpsertDay(dateKey, patch, owner);
    });
    dayWriteChains.set(dateKey, run);
    void run.catch(() => undefined).finally(() => {
      if (dayWriteChains.get(dateKey) === run) dayWriteChains.delete(dateKey);
    });
    return run;
  };

  const runUpsertDay = async (dateKey: string, patch: Partial<DayEntry>, owner: string | null) => {
    const now = new Date().toISOString();
    error.value = null;

    const currentDays = data.value.days;
    const existingIndex = currentDays.findIndex(d => d.date === dateKey);
    const existingEntry = existingIndex !== -1 ? currentDays[existingIndex] : undefined;
    // Rollback needs only this day (cloning the whole cache cost two full serializations per save).
    const snapshotDay = existingEntry ? JSON.parse(JSON.stringify(existingEntry)) as DayEntry : undefined;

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
      const revision = markDayChanged(targetDate);
      if (entry === null) {
        const nextDays = localDays.filter(day => day.date !== targetDate);
        data.value = { ...data.value, days: nextDays };
        return revision;
      }

      const idx = localDays.findIndex(day => day.date === entry.date);
      if (idx === -1) {
        data.value = { ...data.value, days: [...localDays, entry] };
      } else {
        const nextDays = localDays.slice();
        nextDays.splice(idx, 1, entry);
        data.value = { ...data.value, days: nextDays };
      }
      return revision;
    };

    // Optimistically reflect the day update in-memory for immediate UI feedback
    // across Home and Journal. Do not persist this optimistic state to storage
    // until the server confirms.
    beginDayWrite(dateKey);
    const optimisticRevision = hasContent
      ? applyDay(optimisticEntry, dateKey)
      : applyDay(null, dateKey);
    if (hasContent) {
      ensureKnownJournalTags([optimisticEntry]);
    }

    let succeeded = false;
    try {
      const res = await retryWithBackoff(
        () => {
          if (authUserId.value !== owner) throw new Error('journal_write_account_changed');
          return appApi.fetchApiRaw(`/api/day/${dateKey}`, {
            method: 'PUT',
            body: patch,
          });
        },
        {
          maxRetries: 2,
          initialDelay: 200,
          onRetry: (attempt) => {
            console.warn('[useJournalData] save_retry', { attempt });
          }
        }
      );
      if (authUserId.value !== owner) return;
      succeeded = true;

      if (!dayChangedAfter(dateKey, optimisticRevision)) {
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
              mediaThumbPreviewUrl: savedEntry.mediaThumbPreviewUrl ?? optimisticEntry.mediaThumbPreviewUrl ?? null,
              mediaThumbWidth: savedEntry.mediaThumbWidth ?? optimisticEntry.mediaThumbWidth ?? null,
              mediaThumbHeight: savedEntry.mediaThumbHeight ?? optimisticEntry.mediaThumbHeight ?? null
            };
            applyDay(mergedSavedEntry, mergedSavedEntry.date);
            ensureKnownJournalTags([mergedSavedEntry]);
          } else if (hasContent) {
            applyDay(optimisticEntry, dateKey);
          } else {
            applyDay(null, dateKey);
          }
        }
        markDayFetched(dateKey);
      }
    } catch (e) {
      if (authUserId.value !== owner) throw e;
      if (!dayChangedAfter(dateKey, optimisticRevision)) {
        const currentWithoutTarget = data.value.days.filter((day) => day.date !== dateKey);
        data.value = {
          ...data.value,
          days: snapshotDay
            ? [...currentWithoutTarget, snapshotDay].sort((a, b) => a.date.localeCompare(b.date))
            : currentWithoutTarget
        };
        markDayChanged(dateKey);
      }
      // T0051: a write refused in the archive is expected (the app-wide offer answers it), not an error.
      if (billingMutationProblem(e)?.code === 'access_archived') throw e;
      error.value = 'Failed to save data';
      console.error('[useJournalData] save_failed_after_retries');
      captureHandledError(e, {
        feature: 'journal',
        operation: 'save_day',
        level: 'error',
        statusCode: extractStatusCode(e),
        tags: { has_content: hasContent }
      })
      throw e;
    } finally {
      endDayWrite(dateKey);
      // Storage only ever holds settled days: persist once no day write is pending (another day's optimistic,
      // unconfirmed value would otherwise be saved and survive its own rollback).
      const app = nuxtApp as unknown as Record<string, unknown>;
      if (succeeded) app[persistAfterWritesKey] = true;
      if (getPendingDayWrites().size === 0 && app[persistAfterWritesKey] && authUserId.value === owner) {
        app[persistAfterWritesKey] = false;
        persist();
      }
    }
  };

  const dataReady = computed(() => initialLoaded.value);

  // Internal escape hatch for rare client-side state reconciliations (such as
  // media attachment updates). Prefer `upsertDay` for normal writes.
  const setData = (next: AppData) => {
    const currentByDate = new Map(data.value.days.map((day) => [day.date, day] as const));
    const nextByDate = new Map(next.days.map((day) => [day.date, day] as const));
    const changedDates = new Set([...currentByDate.keys(), ...nextByDate.keys()]);
    data.value = next;
    ensureKnownJournalTags(next.days);
    for (const date of changedDates) {
      if (JSON.stringify(currentByDate.get(date)) === JSON.stringify(nextByDate.get(date))) continue;
      markDayChanged(date);
      markDayFetched(date);
    }
    persist();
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
    const previousDays = data.value.days;
    data.value = { ...data.value, days: nextDays };
    for (const day of nextDays) {
      if (previousDays.find((current) => current.date === day.date) !== day) {
        markDayChanged(day.date);
        markDayFetched(day.date);
      }
    }
    persist();
  };

  return {
    data: computed(() => data.value),
    meta: computed(() => meta.value),
    loading: computed(() => loading.value),
    error: computed(() => error.value),
    dataReady,
    hasRangeCoverage,
    loadData,
    prefetchRange,
    loadMeta,
    applyFetchedData,
    getDay,
    upsertDay,
    // Call right after upsertDay: true while that was the latest write attempt for the day under the same account,
    // so a Retry of it can never overwrite newer text saved from any page.
    latestWriteGuard: (dateKey: string) => {
      const attempt = dayWriteAttempts.get(dateKey) ?? 0;
      const owner = authUserId.value;
      return () => (dayWriteAttempts.get(dateKey) ?? 0) === attempt && authUserId.value === owner;
    },
    setData,
    removeMetadataReferences
  };
}
