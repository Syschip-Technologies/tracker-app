import { homePayloadSchema, type HomeHabitsSummary, type HomePayload } from '~~/lib/domain/home';
import type { DayColor } from '~~/lib/domain/appData';
import type { JournalStatusSelections } from '~~/lib/domain/journal';

type RefreshOptions = {
  force?: boolean;
  silent?: boolean;
  forDate?: string;
};

export function useHomeData() {
  const nuxtApp = useNuxtApp();
  const appApi = useAppApi();
  const payload = useState<HomePayload | null>('home.payload', () => null);
  const loading = useState<boolean>('home.loading', () => false);
  const error = useState<string | null>('home.error', () => null);
  const ready = useState<boolean>('home.ready', () => false);
  const lastFetchedAt = useState<number | null>('home.lastFetchedAt', () => null);
  const inflightKey = '__trackerHomeInFlight';

  const getInFlight = (): Promise<void> | null =>
    ((nuxtApp as unknown as Record<string, unknown>)[inflightKey] as Promise<void> | null) ?? null;
  const setInFlight = (next: Promise<void> | null) => {
    (nuxtApp as unknown as Record<string, unknown>)[inflightKey] = next;
  };

  const isStale = (now = Date.now()) => {
    const ts = lastFetchedAt.value ?? 0;
    return now - ts > 30_000;
  };

  const setPayload = (next: HomePayload, options: { fetchedAt?: number } = {}) => {
    payload.value = next;
    ready.value = true;
    loading.value = false;
    error.value = null;
    lastFetchedAt.value = options.fetchedAt ?? Date.now();
  };

  const refresh = async (options: RefreshOptions = {}) => {
    const existing = getInFlight();
    if (existing) return existing;

    const mustFetch =
      options.force
      || !ready.value
      || !payload.value
      || isStale()
      || (options.forDate != null && payload.value?.forDate !== options.forDate);
    if (!mustFetch) return Promise.resolve();

    const silent = !!options.silent || ready.value;
    if (!silent) loading.value = true;
    error.value = null;

    const request = (async () => {
      try {
        const response = await appApi.fetchApi('/api/home', {
          query: options.forDate ? { forDate: options.forDate } : undefined
        });
        payload.value = homePayloadSchema.parse(response);
        ready.value = true;
        lastFetchedAt.value = Date.now();
      } catch (err: any) {
        error.value = err?.message ? String(err.message) : 'Failed to load home';
        throw err;
      } finally {
        if (!silent) loading.value = false;
        setInFlight(null);
      }
    })();

    setInFlight(request);
    await request;
  };

  const patchJournal = (patch: {
    summary?: string;
    journalEntry?: string | null;
    color?: DayColor;
    statusSelections?: JournalStatusSelections;
    tagIds?: string[];
    mediaCount?: number;
  }) => {
    const current = payload.value;
    if (!current) return;
    const journal = current.journal;
    payload.value = {
      ...current,
      journal: {
        ...journal,
        summary: patch.summary ?? journal.summary,
        journalEntry: patch.journalEntry === undefined ? journal.journalEntry : patch.journalEntry,
        color: patch.color ?? journal.color,
        statusSelections: patch.statusSelections ?? journal.statusSelections,
        tagIds: patch.tagIds ?? journal.tagIds,
        mediaCount: patch.mediaCount ?? journal.mediaCount,
        hasJournalEntry: patch.journalEntry === undefined ? journal.hasJournalEntry : !!(patch.journalEntry && patch.journalEntry.trim())
      }
    };
  };

  const patchHabits = (summary: HomeHabitsSummary) => {
    const current = payload.value;
    if (!current) return;
    payload.value = {
      ...current,
      habits: summary
    };
  };

  return {
    payload: computed(() => payload.value),
    loading: computed(() => loading.value),
    error: computed(() => error.value),
    ready: computed(() => ready.value),
    refresh,
    setPayload,
    patchJournal,
    patchHabits
  };
}
