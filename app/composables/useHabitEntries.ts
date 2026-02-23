import { computed } from 'vue';
import type { HabitEntry } from '~~/lib/domain/habits';

const HABIT_ENTRIES_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes

const mergeEntries = (existing: HabitEntry[] | undefined, incoming: HabitEntry[] | undefined): HabitEntry[] => {
  const base = Array.isArray(existing) ? existing : [];
  const next = Array.isArray(incoming) ? incoming : [];

  if (!base.length) return next.slice().sort((a, b) => a.entryDate.localeCompare(b.entryDate));
  if (!next.length) return base.slice().sort((a, b) => a.entryDate.localeCompare(b.entryDate));

  const map = new Map<string, HabitEntry>();
  for (const e of base) map.set(e.entryDate, e);
  for (const e of next) map.set(e.entryDate, e);

  return Array.from(map.values()).sort((a, b) => a.entryDate.localeCompare(b.entryDate));
};

export function useHabitEntries() {
  const nuxtApp = useNuxtApp();
  // Persist entries in Nuxt app state so they survive view switches.
  const map = useState<Record<string, HabitEntry[]>>('habits.entries.map', () => ({})); // habitId -> entries
  const loading = useState<boolean>('habits.entries.loading', () => false);
  const error = useState<string | null>('habits.entries.error', () => null);
  const lastFetchedAt = useState<number | null>('habits.entries.lastFetched', () => null);
  const lastRequestKey = useState<string | null>('habits.entries.lastKey', () => null);
  const lastAuthUid = useState<string | null>('habits.entries.lastAuthUid', () => null);
  // NOTE: Never store a Promise in useState (it will be serialized into the SSR payload and crash).
  // Keep the in-flight promise on the Nuxt app instance (per-request on SSR, persistent on client).
  const inflightKey = '__trackerHabitEntriesInFlight';
  const getInFlight = (): Promise<void> | null =>
    ((nuxtApp as unknown as Record<string, unknown>)[inflightKey] as Promise<void> | null) ?? null;
  const setInFlight = (p: Promise<void> | null) => {
    (nuxtApp as unknown as Record<string, unknown>)[inflightKey] = p;
  };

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

  const buildRequestKey = (habitIds: string[], params: { from?: string; to?: string } = {}) => {
    const sortedIds = [...habitIds].sort();
    const from = params.from ?? '';
    const to = params.to ?? '';
    return `${from}::${to}::${sortedIds.join(',')}`;
  };

  const isStale = (now = Date.now()) => {
    const ts = lastFetchedAt.value ?? 0;
    return now - ts > HABIT_ENTRIES_CACHE_TTL_MS;
  };

  const resetLocal = () => {
    map.value = {};
    lastFetchedAt.value = null;
    lastRequestKey.value = null;
    error.value = null;
    loading.value = false;
    setInFlight(null);
  };

  const fetchEntries = async (
    habitIds: string[],
    params: { from?: string; to?: string } = {},
    opts: { force?: boolean } = {}
  ) => {
    if (!habitIds.length) return;

    const requestKey = buildRequestKey(habitIds, params);

    // Collapse concurrent fetches.
    const existingInFlight = getInFlight();
    if (existingInFlight) return existingInFlight;

    const mustFetch =
      !!opts.force ||
      !lastRequestKey.value ||
      lastRequestKey.value !== requestKey ||
      isStale();

    if (!mustFetch) {
      return Promise.resolve();
    }

    loading.value = true;
    error.value = null;

    const p = (async () => {
      try {
        const res = await $fetch<Record<string, HabitEntry[]>>('/api/habits/entries', {
          method: 'POST',
          body: { habitIds, ...params }
        });
        // Merge response into existing map to avoid wiping entries outside the
        // requested window (e.g. charting an older year) or for habits that were
        // not part of this request.
        const next = { ...(map.value || {}) } as Record<string, HabitEntry[]>;
        for (const habitId of habitIds) {
          next[habitId] = mergeEntries(next[habitId], res[habitId]);
        }
        map.value = next;
        lastFetchedAt.value = Date.now();
        lastRequestKey.value = requestKey;
      } catch (e: any) {
        const status = (e as { response?: { status?: number }; statusCode?: number })?.response?.status ?? e?.statusCode;
        if (status === 401) {
          // Treat transient unauthenticated reads as a no-op (auth middleware will redirect).
          // Avoid clobbering existing entries with empty state during auth transitions.
          lastFetchedAt.value = Date.now();
          lastRequestKey.value = requestKey;
          return;
        }
        const msg = (e?.data as any)?.message || e?.message || 'Failed to load entries';
        error.value = msg;
        // Even on failure, mark the requested habits as present so UI can
        // render deterministically (unreported/empty) rather than hanging on
        // a skeleton forever.
        const next = { ...(map.value || {}) } as Record<string, HabitEntry[]>;
        for (const habitId of habitIds) {
          if (!(habitId in next)) next[habitId] = [];
        }
        map.value = next;
      } finally {
        loading.value = false;
        setInFlight(null);
      }
    })();

    setInFlight(p);
    await p;
  };

  const upsertLocal = (entry: HabitEntry) => {
    const existing = map.value[entry.habitId] ?? [];
    const list = [...existing];
    const idx = list.findIndex((e) => e.entryDate === entry.entryDate);
    if (idx === -1) list.push(entry);
    else list.splice(idx, 1, entry);
    map.value = { ...map.value, [entry.habitId]: list.sort((a, b) => a.entryDate.localeCompare(b.entryDate)) };
  };

  const removeLocal = (habitId: string, entryDate: string) => {
    const existing = map.value[habitId] ?? [];
    const list = [...existing];
    const next = list.filter((e) => e.entryDate !== entryDate);
    map.value = { ...map.value, [habitId]: next };
  };

  if (import.meta.client) {
    const authListenerKey = '__trackerHabitEntriesAuthListenerAttached';
    const supabase = useSupabaseClient();
    const user = useSupabaseUser();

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
          resetLocal();
          return;
        }

        if (evt === 'SIGNED_IN') {
          const prevUid = lastAuthUid.value;
          lastAuthUid.value = nextUid;
          if (!prevUid || !nextUid || prevUid !== nextUid) {
            resetLocal();
          }
        }
      });
    }
  }

  return { map, byDate, loading, error, fetchEntries, upsertLocal, removeLocal };
}
