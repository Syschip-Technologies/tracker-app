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
  const user = useSupabaseUser();
  const accountKey = computed(() => {
    const value = user.value as { id?: string; sub?: string } | null;
    return value?.id ?? value?.sub ?? 'anonymous';
  });
  const loadedAccount = useState<string>('home.account', () => accountKey.value);
  const payload = useState<HomePayload | null>('home.payload', () => null);
  const loading = useState<boolean>('home.loading', () => false);
  const error = useState<string | null>('home.error', () => null);
  const ready = useState<boolean>('home.ready', () => false);
  const lastFetchedAt = useState<number | null>('home.lastFetchedAt', () => null);
  const inflightKey = '__trackerHomeInFlightByScope';
  const app = nuxtApp as unknown as Record<string, unknown>;
  type HomeRequest = { revision: number; promise: Promise<void> };
  if (!(app[inflightKey] instanceof Map)) app[inflightKey] = new Map<string, HomeRequest>();
  const inFlight = app[inflightKey] as Map<string, HomeRequest>;
  const requestRevision = useState<number>('home.requestRevision', () => 0);
  // The Home payload is a derived view: any successful write anywhere (useAppApi) makes a payload fetched before it
  // stale, and a response that started before a local patch never overwrites that patch.
  const lastWriteAt = useState<number>('api.lastWriteAt', () => 0);
  const localPatchedAt = useState<number>('home.localPatchedAt', () => 0);
  const localPatchedForDate = useState<string | null>('home.localPatchedForDate', () => null);
  const resetAccount = (account: string) => {
    if (loadedAccount.value === account) return;
    loadedAccount.value = account;
    requestRevision.value += 1;
    payload.value = null;
    ready.value = false;
    loading.value = false;
    error.value = null;
    lastFetchedAt.value = null;
  };
  resetAccount(accountKey.value);
  watch(accountKey, resetAccount, { flush: 'sync' });

  const isStale = (now = Date.now()) => {
    const ts = lastFetchedAt.value ?? 0;
    return now - ts > 30_000 || ts < lastWriteAt.value;
  };

  const setPayload = (next: HomePayload, options: { fetchedAt?: number } = {}) => {
    payload.value = next;
    ready.value = true;
    loading.value = false;
    error.value = null;
    lastFetchedAt.value = options.fetchedAt ?? Date.now();
  };

  const refresh = async (options: RefreshOptions = {}) => {
    const account = accountKey.value;
    const requestKey = `${account}:${options.forDate ?? 'today'}`;
    const existing = inFlight.get(requestKey);
    if (existing?.revision === requestRevision.value) return existing.promise;

    const mustFetch =
      options.force
      || !ready.value
      || !payload.value
      || isStale()
      || (options.forDate != null && payload.value?.forDate !== options.forDate);
    if (!mustFetch) return Promise.resolve();
    const revision = ++requestRevision.value;
    const startedAt = Date.now();

    const silent = !!options.silent || ready.value;
    if (!silent) loading.value = true;
    error.value = null;

    const request = (async () => {
      try {
        const response = await appApi.fetchApi('/api/home', {
          query: options.forDate ? { forDate: options.forDate } : undefined
        });
        const next = homePayloadSchema.parse(response);
        if (accountKey.value !== account || revision !== requestRevision.value) return;
        // Only a response for the same day yields to a newer local patch; a new day's payload always replaces yesterday's.
        if (ready.value && payload.value && startedAt < localPatchedAt.value && next.forDate === localPatchedForDate.value) return;
        payload.value = next;
        ready.value = true;
        lastFetchedAt.value = startedAt;
      } catch (err: any) {
        if (accountKey.value === account && revision === requestRevision.value) {
          error.value = err?.message ? String(err.message) : 'Failed to load home';
        }
        throw err;
      } finally {
        if (revision === requestRevision.value) loading.value = false;
        if (inFlight.get(requestKey)?.revision === revision) inFlight.delete(requestKey);
      }
    })();

    inFlight.set(requestKey, { revision, promise: request });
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
    localPatchedAt.value = Date.now();
    localPatchedForDate.value = current.forDate ?? null;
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
    localPatchedAt.value = Date.now();
    localPatchedForDate.value = current.forDate ?? null;
    payload.value = {
      ...current,
      habits: summary
    };
  };

  return {
    accountKey,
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
