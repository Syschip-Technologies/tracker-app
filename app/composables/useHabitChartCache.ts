import type { HabitConfigVersion } from '~/lib/domain/habits';

type ChartMeta = {
  minEntryDate: string | null;
  maxEntryDate: string | null;
  years: number[];
};

const CHART_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export function useHabitChartCache() {
  const metaByHabitId = useState<Record<string, ChartMeta>>('habits.chart.meta', () => ({}));
  const configsByHabitId = useState<Record<string, HabitConfigVersion[]>>('habits.chart.configs', () => ({}));

  const metaFetchedAt = useState<Record<string, number>>('habits.chart.metaFetchedAt', () => ({}));
  const configsFetchedAt = useState<Record<string, number>>('habits.chart.configsFetchedAt', () => ({}));

  const inFlight = useState<Record<string, Promise<void> | null>>('habits.chart.inFlight', () => ({}));
  const errorByHabitId = useState<Record<string, string | null>>('habits.chart.error', () => ({}));

  const isFresh = (ts: number | undefined) => {
    if (!ts) return false;
    return Date.now() - ts <= CHART_CACHE_TTL_MS;
  };

  const ensureLoaded = async (habitId: string, opts: { force?: boolean } = {}) => {
    if (!habitId) return;

    const inflight = inFlight.value[habitId];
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
          $fetch<ChartMeta>(`/api/habits/${habitId}/chart-meta`),
          $fetch<HabitConfigVersion[]>(`/api/habits/${habitId}/configs`)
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
        inFlight.value = { ...inFlight.value, [habitId]: null };
      }
    })();

    inFlight.value = { ...inFlight.value, [habitId]: p };
    await p;
  };

  const invalidate = (habitId: string) => {
    if (!habitId) return;
    metaFetchedAt.value = { ...metaFetchedAt.value, [habitId]: 0 };
    configsFetchedAt.value = { ...configsFetchedAt.value, [habitId]: 0 };
  };

  return { metaByHabitId, configsByHabitId, errorByHabitId, ensureLoaded, invalidate };
}

