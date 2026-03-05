import type { HabitConfigVersion } from '~~/lib/domain/habits';

type ChartMeta = {
  minEntryDate: string | null;
  maxEntryDate: string | null;
  years: number[];
};

const CHART_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

export function useHabitChartCache() {
  const nuxtApp = useNuxtApp();
  const requestFetch = useRequestFetch();
  const metaByHabitId = useState<Record<string, ChartMeta>>('habits.chart.meta', () => ({}));
  const configsByHabitId = useState<Record<string, HabitConfigVersion[]>>('habits.chart.configs', () => ({}));

  const metaFetchedAt = useState<Record<string, number>>('habits.chart.metaFetchedAt', () => ({}));
  const configsFetchedAt = useState<Record<string, number>>('habits.chart.configsFetchedAt', () => ({}));

  const errorByHabitId = useState<Record<string, string | null>>('habits.chart.error', () => ({}));

  // NOTE: Never store a Promise in useState (it will be serialized into the SSR payload and crash).
  // Keep in-flight requests on the Nuxt app instance (per-request on SSR, persistent on client).
  const inflightKey = '__trackerHabitChartInFlight';
  const getInFlightMap = (): Record<string, Promise<void> | undefined> => {
    const holder = nuxtApp as unknown as Record<string, unknown>;
    const existing = holder[inflightKey];
    if (existing && typeof existing === 'object') {
      return existing as Record<string, Promise<void> | undefined>;
    }
    const map: Record<string, Promise<void> | undefined> = {};
    holder[inflightKey] = map;
    return map;
  };
  const getInFlight = (habitId: string): Promise<void> | null => {
    if (!habitId) return null;
    return getInFlightMap()[habitId] ?? null;
  };
  const setInFlight = (habitId: string, p: Promise<void> | null) => {
    if (!habitId) return;
    const map = getInFlightMap();
    if (p) map[habitId] = p;
    else map[habitId] = undefined;
  };

  const isFresh = (ts: number | undefined) => {
    if (!ts) return false;
    return Date.now() - ts <= CHART_CACHE_TTL_MS;
  };

  const ensureLoaded = async (habitId: string, opts: { force?: boolean } = {}) => {
    if (!habitId) return;

    const inflight = getInFlight(habitId);
    if (inflight) return inflight;

    const hasMeta = !!metaByHabitId.value[habitId];
    const hasConfigs = Array.isArray(configsByHabitId.value[habitId]);

    const metaOk = hasMeta && isFresh(metaFetchedAt.value[habitId]);
    const cfgOk = hasConfigs && isFresh(configsFetchedAt.value[habitId]);
    const mustFetch = !!opts.force || !metaOk || !cfgOk;

    if (!mustFetch) return;

    errorByHabitId.value = { ...errorByHabitId.value, [habitId]: null };

    const p = (async () => {
      try {
        const [metaRes, cfgRes] = await Promise.all([
          requestFetch<ChartMeta>(`/api/habits/${habitId}/chart-meta`),
          requestFetch<HabitConfigVersion[]>(`/api/habits/${habitId}/configs`)
        ]);

        metaByHabitId.value = { ...metaByHabitId.value, [habitId]: metaRes };
        configsByHabitId.value = { ...configsByHabitId.value, [habitId]: cfgRes ?? [] };

        const now = Date.now();
        metaFetchedAt.value = { ...metaFetchedAt.value, [habitId]: now };
        configsFetchedAt.value = { ...configsFetchedAt.value, [habitId]: now };
      } catch (e: any) {
        const msg = (e?.data as any)?.message || e?.message || 'Failed to load chart data';
        errorByHabitId.value = { ...errorByHabitId.value, [habitId]: msg };
      } finally {
        setInFlight(habitId, null);
      }
    })();

    setInFlight(habitId, p);
    await p;
  };

  const invalidate = (habitId: string) => {
    if (!habitId) return;
    metaFetchedAt.value = { ...metaFetchedAt.value, [habitId]: 0 };
    configsFetchedAt.value = { ...configsFetchedAt.value, [habitId]: 0 };
  };

  const noteEntry = (habitId: string, entryDateKey: string) => {
    if (!habitId) return;
    if (!entryDateKey) return;
    const meta = metaByHabitId.value[habitId];
    if (!meta) return;

    const year = Number.parseInt(entryDateKey.slice(0, 4), 10);
    const years = Array.isArray(meta.years) ? meta.years.slice() : [];
    if (Number.isFinite(year) && !years.includes(year)) years.push(year);
    years.sort((a, b) => a - b);

    const minEntryDate = meta.minEntryDate && meta.minEntryDate < entryDateKey ? meta.minEntryDate : entryDateKey;
    const maxEntryDate = meta.maxEntryDate && meta.maxEntryDate > entryDateKey ? meta.maxEntryDate : entryDateKey;

    metaByHabitId.value = {
      ...metaByHabitId.value,
      [habitId]: { ...meta, minEntryDate, maxEntryDate, years }
    };
    // Keep meta fresh for the current session so chart opens don't refetch
    // immediately after a log event.
    metaFetchedAt.value = { ...metaFetchedAt.value, [habitId]: Date.now() };
  };

  return { metaByHabitId, configsByHabitId, errorByHabitId, ensureLoaded, invalidate, noteEntry };
}
