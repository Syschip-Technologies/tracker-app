import type { HabitConfigVersion } from '~~/lib/domain/habits';

type ChartMeta = {
  minEntryDate: string | null;
  maxEntryDate: string | null;
  years: number[];
};

const CHART_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const CHART_NETWORK_RETRY_DELAY_MS = 280;

function chartLoadErrorMessage(cause: unknown) {
  const error = cause as { data?: { message?: string }; message?: string } | null;
  return error?.data?.message || error?.message || 'Failed to load chart data';
}

function isTransientChartNetworkError(cause: unknown) {
  const message = chartLoadErrorMessage(cause);
  return cause instanceof TypeError || /failed to fetch|networkerror|load failed|no response/i.test(message);
}

async function fetchChartResource<T>(request: () => Promise<T>) {
  try {
    return await request();
  } catch (cause) {
    if (!isTransientChartNetworkError(cause)) throw cause;
    await new Promise(resolve => setTimeout(resolve, CHART_NETWORK_RETRY_DELAY_MS));
    return await request();
  }
}

export function useHabitChartCache() {
  const nuxtApp = useNuxtApp();
  const appApi = useAppApi();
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
    const fetchMeta = !!opts.force || !metaOk;
    const fetchConfigs = !!opts.force || !cfgOk;
    const mustFetch = fetchMeta || fetchConfigs;

    if (!mustFetch) return;

    errorByHabitId.value = { ...errorByHabitId.value, [habitId]: null };

    const p = (async () => {
      try {
        const [metaResult, configsResult] = await Promise.allSettled([
          fetchMeta
            ? fetchChartResource(() => appApi.fetchApi<ChartMeta>(`/api/habits/${habitId}/chart-meta`))
            : Promise.resolve(metaByHabitId.value[habitId]!),
          fetchConfigs
            ? fetchChartResource(() => appApi.fetchApi<HabitConfigVersion[]>(`/api/habits/${habitId}/configs`))
            : Promise.resolve(configsByHabitId.value[habitId] ?? [])
        ] as const);

        const now = Date.now();
        const errors: string[] = [];

        if (metaResult.status === 'fulfilled') {
          if (fetchMeta) {
            metaByHabitId.value = { ...metaByHabitId.value, [habitId]: metaResult.value };
            metaFetchedAt.value = { ...metaFetchedAt.value, [habitId]: now };
          }
        } else {
          errors.push(chartLoadErrorMessage(metaResult.reason));
        }

        if (configsResult.status === 'fulfilled') {
          if (fetchConfigs) {
            configsByHabitId.value = { ...configsByHabitId.value, [habitId]: configsResult.value ?? [] };
            configsFetchedAt.value = { ...configsFetchedAt.value, [habitId]: now };
          }
        } else {
          errors.push(chartLoadErrorMessage(configsResult.reason));
        }

        errorByHabitId.value = {
          ...errorByHabitId.value,
          [habitId]: errors.length ? [...new Set(errors)].join(' ') : null
        };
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
