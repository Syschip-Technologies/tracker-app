import { computed } from 'vue';
import { z } from 'zod';
import { habitEntrySchema, type HabitEntry } from '~~/lib/domain/habits';
import { todayKey as makeTodayKey } from '~/utils/dates';
import { readJsonFromStorage, removeStorageKey, writeJsonToStorage } from '~~/lib/utils/browserStorage';

const HABIT_ENTRIES_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const HABIT_ENTRIES_STORAGE_KEY_PREFIX = 'tracker.habits.entries.session.v1';

type LoadedRange = {
  from: string;
  to: string;
};

type HabitEntriesSnapshot = {
  map: Record<string, HabitEntry[]>;
  loadedRanges: Record<string, LoadedRange[]>;
  fullyLoaded: Record<string, boolean>;
  lastFetchedAt: number | null;
  lastFetchedAtByHabit?: Record<string, number>;
};

const habitEntriesResponseSchema = z.record(z.string(), z.array(habitEntrySchema));

const reconcileHabitEntries = (
  existing: HabitEntry[] | undefined,
  incoming: HabitEntry[] | undefined,
  range?: LoadedRange
): HabitEntry[] => {
  const base = Array.isArray(existing) ? existing : [];
  const next = Array.isArray(incoming) ? incoming : [];
  const retained = range
    ? base.filter((entry) => entry.entryDate < range.from || entry.entryDate > range.to)
    : [];

  const map = new Map<string, HabitEntry>();
  for (const e of retained) map.set(e.entryDate, e);
  for (const e of next) map.set(e.entryDate, e);

  return Array.from(map.values()).sort((a, b) => a.entryDate.localeCompare(b.entryDate));
};

export function useHabitEntries() {
  const nuxtApp = useNuxtApp();
  const appApi = useAppApi();
  const user = useSupabaseUser();
  const { isDemoMode } = useDemoMode();
  // Persist entries in Nuxt app state so they survive view switches.
  const map = useState<Record<string, HabitEntry[]>>('habits.entries.map', () => ({})); // habitId -> entries
  const pendingRequests = useState<number>('habits.entries.pending', () => 0);
  const loading = computed(() => pendingRequests.value > 0);
  const error = useState<string | null>('habits.entries.error', () => null);
  const lastFetchedAt = useState<number | null>('habits.entries.lastFetched', () => null);
  const lastFetchedAtByHabit = useState<Record<string, number>>('habits.entries.lastFetchedByHabit', () => ({}));
  const lastLocalMutationAtByHabit = useState<Record<string, number>>('habits.entries.lastLocalMutationByHabit', () => ({}));
  const lastAuthUid = useState<string | null>('habits.entries.lastAuthUid', () => null);
  const hydratedForUid = useState<string | null>('habits.entries.hydratedForUid', () => null);
  const loadedRanges = useState<Record<string, LoadedRange[]>>('habits.entries.loadedRanges', () => ({}));
  const fullyLoaded = useState<Record<string, boolean>>('habits.entries.fullyLoaded', () => ({}));
  // NOTE: Never store a Promise in useState (it will be serialized into the SSR payload and crash).
  // Keep the in-flight promise on the Nuxt app instance (per-request on SSR, persistent on client).
  const inflightKey = '__trackerHabitEntriesInFlight';
  const getInflightMap = (): Record<string, Promise<void> | undefined> => {
    const holder = nuxtApp as unknown as Record<string, unknown>;
    const existing = holder[inflightKey];
    if (existing && typeof existing === 'object') {
      return existing as Record<string, Promise<void> | undefined>;
    }
    const map: Record<string, Promise<void> | undefined> = {};
    holder[inflightKey] = map;
    return map;
  };
  const getInFlight = (requestKey: string): Promise<void> | null => getInflightMap()[requestKey] ?? null;
  const setInFlight = (requestKey: string, promise: Promise<void> | null) => {
    const map = getInflightMap();
    if (promise) map[requestKey] = promise;
    else map[requestKey] = undefined;
  };
  const authUserId = computed<string | null>(() => {
    const u = user.value as any;
    const id = (u?.sub ?? u?.id ?? null) as string | null;
    return typeof id === 'string' && id.length > 0 ? id : null;
  });
  const storageKey = (uid: string) => `${HABIT_ENTRIES_STORAGE_KEY_PREFIX}.${uid}`;

  const byDate = computed(() => {
    const out: Record<string, Record<string, HabitEntry>> = {};
    Object.values(map.value).forEach(list => {
      list.forEach(e => {
        const d = e.entryDate;
        out[d] ||= {};
        out[d][e.habitId] = e;
      });
    });
    return out;
  });

  const normalizeRangeParams = (params: { from?: string; to?: string } = {}) => {
    const today = makeTodayKey();
    const from = params.from;
    const to = params.to && params.to > today ? today : params.to;
    return { from, to };
  };

  const buildRequestKey = (habitIds: string[], params: { from?: string; to?: string } = {}) => {
    const normalized = normalizeRangeParams(params);
    const sortedIds = [...habitIds].sort();
    const from = normalized.from ?? '';
    const to = normalized.to ?? '';
    return `${from}::${to}::${sortedIds.join(',')}`;
  };

  const mergeLoadedRanges = (existing: LoadedRange[] | undefined, incoming: LoadedRange): LoadedRange[] => {
    const ranges = [...(existing ?? []), incoming].sort((left, right) => left.from.localeCompare(right.from));
    const merged: LoadedRange[] = [];

    for (const range of ranges) {
      const previous = merged.at(-1);
      if (!previous) {
        merged.push({ ...range });
        continue;
      }

      if (range.from <= previous.to) {
        if (range.to > previous.to) previous.to = range.to;
        continue;
      }

      merged.push({ ...range });
    }

    return merged;
  };

  const isRangeLoaded = (habitId: string, params: { from?: string; to?: string } = {}) => {
    if (!habitId) return false;
    if (fullyLoaded.value[habitId]) return true;

    const { from, to } = normalizeRangeParams(params);
    if (!from || !to) return false;

    return (loadedRanges.value[habitId] ?? []).some((range) => range.from <= from && range.to >= to);
  };

  const areRangesLoaded = (requests: Array<{ ids: string[]; from: string; to: string }>) => (
    requests.every((request) => request.ids.every((habitId) => isRangeLoaded(habitId, { from: request.from, to: request.to })))
  );

  const isStale = (habitIds: string[], now = Date.now()) => habitIds.some((habitId) => {
    const ts = lastFetchedAtByHabit.value[habitId] ?? lastFetchedAt.value ?? 0;
    return now - ts > HABIT_ENTRIES_CACHE_TTL_MS;
  });

  const persist = () => {
    if (!import.meta.client || isDemoMode.value) return;
    const uid = authUserId.value ?? lastAuthUid.value;
    if (!uid) return;
    writeJsonToStorage('session', storageKey(uid), {
      map: map.value,
      loadedRanges: loadedRanges.value,
      fullyLoaded: fullyLoaded.value,
      lastFetchedAt: lastFetchedAt.value,
      lastFetchedAtByHabit: lastFetchedAtByHabit.value
    } satisfies HabitEntriesSnapshot);
  };

  const hydrateFromStorage = (uid: string) => {
    if (!import.meta.client || isDemoMode.value) return;
    if (hydratedForUid.value === uid) return;
    hydratedForUid.value = uid;
    const snapshot = readJsonFromStorage<HabitEntriesSnapshot>('session', storageKey(uid));
    if (!snapshot) return;
    if (
      Object.keys(map.value).length > 0
      && lastFetchedAt.value != null
      && snapshot.lastFetchedAt != null
      && lastFetchedAt.value >= snapshot.lastFetchedAt
    ) {
      return;
    }
    map.value = snapshot.map ?? {};
    loadedRanges.value = snapshot.loadedRanges ?? {};
    fullyLoaded.value = snapshot.fullyLoaded ?? {};
    lastFetchedAt.value = Number.isFinite(snapshot.lastFetchedAt) ? snapshot.lastFetchedAt : null;
    lastFetchedAtByHabit.value = snapshot.lastFetchedAtByHabit ?? {};
    error.value = null;
  };

  const resetLocal = () => {
    map.value = {};
    lastFetchedAt.value = null;
    lastFetchedAtByHabit.value = {};
    lastLocalMutationAtByHabit.value = {};
    loadedRanges.value = {};
    fullyLoaded.value = {};
    error.value = null;
    pendingRequests.value = 0;
    const inflight = getInflightMap();
    for (const key of Object.keys(inflight)) {
      inflight[key] = undefined;
    }
    if (!import.meta.client || isDemoMode.value) return;
    const uid = authUserId.value ?? lastAuthUid.value;
    if (!uid) return;
    removeStorageKey('session', storageKey(uid));
  };

  const fetchEntries = async (
    habitIds: string[],
    params: { from?: string; to?: string } = {},
    opts: { force?: boolean } = {}
  ) => {
    if (!habitIds.length) return;

    const normalizedParams = normalizeRangeParams(params);
    const requestKey = buildRequestKey(habitIds, normalizedParams);

    const existingInFlight = getInFlight(requestKey);
    if (existingInFlight) return existingInFlight;

    const mustFetch =
      !!opts.force ||
      habitIds.some((habitId) => !isRangeLoaded(habitId, normalizedParams)) ||
      isStale(habitIds);

    if (!mustFetch) {
      return Promise.resolve();
    }

    pendingRequests.value += 1;
    error.value = null;

    const requestStartedAt = Date.now();
    const p = (async () => {
      try {
        const response = await appApi.fetchApi('/api/habits/entries', {
          method: 'POST',
          body: { habitIds, ...normalizedParams }
        });
        const res = habitEntriesResponseSchema.parse(response);
        const fetchedAt = Date.now();
        const next = { ...(map.value || {}) } as Record<string, HabitEntry[]>;
        const nextFetchedAt = { ...lastFetchedAtByHabit.value };
        const appliedHabitIds: string[] = [];
        for (const habitId of habitIds) {
          if ((lastLocalMutationAtByHabit.value[habitId] ?? 0) > requestStartedAt) continue;
          const range = normalizedParams.from && normalizedParams.to
            ? { from: normalizedParams.from, to: normalizedParams.to }
            : undefined;
          next[habitId] = reconcileHabitEntries(next[habitId], res[habitId] ?? [], range);
          nextFetchedAt[habitId] = fetchedAt;
          appliedHabitIds.push(habitId);
        }
        map.value = next;
        lastFetchedAt.value = fetchedAt;
        lastFetchedAtByHabit.value = nextFetchedAt;
        if (normalizedParams.from && normalizedParams.to) {
          const nextRanges = { ...loadedRanges.value };
          for (const habitId of appliedHabitIds) {
            nextRanges[habitId] = mergeLoadedRanges(nextRanges[habitId], { from: normalizedParams.from, to: normalizedParams.to });
          }
          loadedRanges.value = nextRanges;
        } else {
          fullyLoaded.value = {
            ...fullyLoaded.value,
            ...Object.fromEntries(appliedHabitIds.map((habitId) => [habitId, true]))
          };
        }
        persist();
      } catch (e: any) {
        const status = (e as { response?: { status?: number }; statusCode?: number })?.response?.status ?? e?.statusCode;
        if (status === 401) {
          // Treat transient unauthenticated reads as a no-op (auth middleware will redirect).
          // Avoid clobbering existing entries with empty state during auth transitions.
          lastFetchedAt.value = Date.now();
          return;
        }
        const msg = (e?.data as any)?.message || e?.message || 'Failed to load entries';
        error.value = msg;
        throw e;
      } finally {
        pendingRequests.value = Math.max(0, pendingRequests.value - 1);
        setInFlight(requestKey, null);
      }
    })();

    setInFlight(requestKey, p);
    await p;
  };

  const upsertLocal = (entry: HabitEntry) => {
    const existing = map.value[entry.habitId] ?? [];
    const list = [...existing];
    const idx = list.findIndex((e) => e.entryDate === entry.entryDate);
    if (idx === -1) list.push(entry);
    else list.splice(idx, 1, entry);
    map.value = { ...map.value, [entry.habitId]: list.sort((a, b) => a.entryDate.localeCompare(b.entryDate)) };
    const mutatedAt = Date.now();
    lastFetchedAt.value = mutatedAt;
    lastLocalMutationAtByHabit.value = { ...lastLocalMutationAtByHabit.value, [entry.habitId]: mutatedAt };
    persist();
  };

  const removeLocal = (habitId: string, entryDate: string) => {
    const existing = map.value[habitId] ?? [];
    const list = [...existing];
    const next = list.filter((e) => e.entryDate !== entryDate);
    map.value = { ...map.value, [habitId]: next };
    const mutatedAt = Date.now();
    lastFetchedAt.value = mutatedAt;
    lastLocalMutationAtByHabit.value = { ...lastLocalMutationAtByHabit.value, [habitId]: mutatedAt };
    persist();
  };

  const removeHabitEntries = (habitId: string) => {
    const { [habitId]: _removedEntries, ...nextMap } = map.value;
    const { [habitId]: _removedRanges, ...nextLoadedRanges } = loadedRanges.value;
    const { [habitId]: _removedFullyLoaded, ...nextFullyLoaded } = fullyLoaded.value;
    const { [habitId]: _removedFetchedAt, ...nextFetchedAt } = lastFetchedAtByHabit.value;
    const { [habitId]: _removedMutationAt, ...nextMutationAt } = lastLocalMutationAtByHabit.value;

    map.value = nextMap;
    loadedRanges.value = nextLoadedRanges;
    fullyLoaded.value = nextFullyLoaded;
    lastFetchedAtByHabit.value = nextFetchedAt;
    lastLocalMutationAtByHabit.value = nextMutationAt;
    lastFetchedAt.value = Date.now();
    persist();
  };

  const setEntries = (
    nextEntries: Record<string, HabitEntry[]>,
    options: {
      requests?: Array<{ ids: string[]; from: string; to: string }>;
      fetchedAt?: number;
      requestStartedAt?: number;
    } = {}
  ) => {
    const reconciledMap = { ...(map.value || {}) } as Record<string, HabitEntry[]>;
    const fetchedAt = options.fetchedAt ?? Date.now();
    const requestStartedAt = options.requestStartedAt;
    const nextFetchedAt = { ...lastFetchedAtByHabit.value };
    const requestedHabitIds = new Set<string>();
    const appliedRequestRanges = new Set<string>();
    const requestRangeKey = (habitId: string, request: { from: string; to: string }) => (
      `${habitId}:${request.from}:${request.to}`
    );

    for (const request of options.requests ?? []) {
      for (const habitId of request.ids) {
        requestedHabitIds.add(habitId);
        if (requestStartedAt != null && (lastLocalMutationAtByHabit.value[habitId] ?? 0) > requestStartedAt) continue;
        reconciledMap[habitId] = reconcileHabitEntries(
          reconciledMap[habitId],
          nextEntries[habitId] ?? [],
          { from: request.from, to: request.to }
        );
        nextFetchedAt[habitId] = fetchedAt;
        appliedRequestRanges.add(requestRangeKey(habitId, request));
      }
    }

    for (const [habitId, entries] of Object.entries(nextEntries)) {
      if (requestedHabitIds.has(habitId)) continue;
      if (requestStartedAt != null && (lastLocalMutationAtByHabit.value[habitId] ?? 0) > requestStartedAt) continue;
      reconciledMap[habitId] = reconcileHabitEntries(reconciledMap[habitId], entries);
      nextFetchedAt[habitId] = fetchedAt;
    }

    map.value = reconciledMap;
    error.value = null;
    lastFetchedAt.value = fetchedAt;
    lastFetchedAtByHabit.value = nextFetchedAt;

    if (options.requests?.length) {
      const nextRanges = { ...loadedRanges.value };
      for (const request of options.requests) {
        for (const habitId of request.ids) {
          if (!appliedRequestRanges.has(requestRangeKey(habitId, request))) continue;
          nextRanges[habitId] = mergeLoadedRanges(nextRanges[habitId], {
            from: request.from,
            to: request.to
          });
        }
      }
      loadedRanges.value = nextRanges;
    }
    persist();
  };

  if (import.meta.client) {
    watch(
      () => authUserId.value,
      (uid) => {
        if (!uid) return;
        lastAuthUid.value = uid;
        hydrateFromStorage(uid);
      },
      { immediate: true }
    );

    const authListenerKey = '__trackerHabitEntriesAuthListenerAttached';
    const supabase = useSupabaseClient();

    if (!(nuxtApp as any)[authListenerKey]) {
      (nuxtApp as any)[authListenerKey] = true;

      supabase.auth.onAuthStateChange(async (event, session) => {
        const evt = String(event || '').toUpperCase();
        const uid =
          (session as any)?.user?.id ??
          (session as any)?.user?.sub ??
          (user.value as any)?.id ??
          (user.value as any)?.sub ??
          null;
        const nextUid = typeof uid === 'string' && uid.length > 0 ? uid : null;

        if (evt === 'SIGNED_OUT') {
          lastAuthUid.value = null;
          hydratedForUid.value = null;
          resetLocal();
          return;
        }

        if (evt === 'SIGNED_IN') {
          const prevUid = lastAuthUid.value;
          if (prevUid && nextUid && prevUid !== nextUid) {
            resetLocal();
          }
          lastAuthUid.value = nextUid;
          hydratedForUid.value = null;
          if (nextUid) {
            hydrateFromStorage(nextUid);
          }
        }
      });
    }
  }

  return { map, byDate, loading, error, fetchEntries, setEntries, upsertLocal, removeLocal, removeHabitEntries, isRangeLoaded, areRangesLoaded };
}
