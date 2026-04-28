import { homePayloadSchema, type HomeHabitsSummary, type HomePayload } from '~~/lib/domain/home';
import type { DayColor } from '~~/lib/domain/appData';
import type { JournalStatusSelections } from '~~/lib/domain/journal';
import { readJsonFromStorage, removeStorageKey, writeJsonToStorage } from '~~/lib/utils/browserStorage';

type RefreshOptions = {
  force?: boolean;
  silent?: boolean;
  forDate?: string;
};

type HomeSnapshot = {
  payload: HomePayload;
  fetchedAt: number;
};

const HOME_STORAGE_KEY_PREFIX = 'tracker.home.session.v1';

export function useHomeData() {
  const nuxtApp = useNuxtApp();
  const user = useSupabaseUser();
  const supabase = useSupabaseClient();
  const { isDemoMode } = useDemoMode();
  const payload = useState<HomePayload | null>('home.payload', () => null);
  const loading = useState<boolean>('home.loading', () => false);
  const error = useState<string | null>('home.error', () => null);
  const ready = useState<boolean>('home.ready', () => false);
  const lastFetchedAt = useState<number | null>('home.lastFetchedAt', () => null);
  const hydratedForUid = useState<string | null>('home.hydratedForUid', () => null);
  const lastAuthUid = useState<string | null>('home.lastAuthUid', () => null);
  const inflightKey = '__trackerHomeInFlight';
  const authUserId = computed<string | null>(() => {
    const u = user.value as any;
    const id = (u?.sub ?? u?.id ?? null) as string | null;
    return typeof id === 'string' && id.length > 0 ? id : null;
  });
  const storageKey = (uid: string) => `${HOME_STORAGE_KEY_PREFIX}.${uid}`;

  const getInFlight = (): Promise<void> | null =>
    ((nuxtApp as unknown as Record<string, unknown>)[inflightKey] as Promise<void> | null) ?? null;
  const setInFlight = (next: Promise<void> | null) => {
    (nuxtApp as unknown as Record<string, unknown>)[inflightKey] = next;
  };

  const isStale = (now = Date.now()) => {
    const ts = lastFetchedAt.value ?? 0;
    return now - ts > 30_000;
  };

  const readPersisted = (uid: string | null) => {
    if (!import.meta.client || isDemoMode.value || !uid) return null;
    const snapshot = readJsonFromStorage<HomeSnapshot>('session', storageKey(uid));
    if (!snapshot?.payload || !Number.isFinite(snapshot.fetchedAt)) return null;
    try {
      return {
        payload: homePayloadSchema.parse(snapshot.payload),
        fetchedAt: snapshot.fetchedAt
      } satisfies HomeSnapshot;
    } catch {
      return null;
    }
  };

  const persist = () => {
    if (!import.meta.client || isDemoMode.value || !payload.value) return;
    const uid = authUserId.value ?? lastAuthUid.value;
    if (!uid) return;
    writeJsonToStorage('session', storageKey(uid), {
      payload: payload.value,
      fetchedAt: lastFetchedAt.value ?? Date.now()
    } satisfies HomeSnapshot);
  };

  const resetLocal = (uidOverride?: string | null) => {
    payload.value = null;
    loading.value = false;
    error.value = null;
    ready.value = false;
    lastFetchedAt.value = null;

    if (!import.meta.client) return;
    const uid = uidOverride ?? authUserId.value ?? lastAuthUid.value;
    if (!uid) return;
    removeStorageKey('session', storageKey(uid));
  };

  const hydrateFromStorage = (uid: string) => {
    if (!import.meta.client || isDemoMode.value) return;
    if (hydratedForUid.value === uid) return;
    hydratedForUid.value = uid;
    const snapshot = readPersisted(uid);
    if (!snapshot) return;
    if (
      ready.value
      && lastFetchedAt.value != null
      && snapshot.fetchedAt != null
      && lastFetchedAt.value >= snapshot.fetchedAt
    ) {
      return;
    }
    payload.value = snapshot.payload;
    ready.value = true;
    loading.value = false;
    error.value = null;
    lastFetchedAt.value = snapshot.fetchedAt;
  };

  const setPayload = (next: HomePayload, options: { fetchedAt?: number } = {}) => {
    payload.value = next;
    ready.value = true;
    loading.value = false;
    error.value = null;
    lastFetchedAt.value = options.fetchedAt ?? Date.now();
    persist();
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
        const response = await $fetch('/api/home', {
          query: options.forDate ? { forDate: options.forDate } : undefined
        });
        payload.value = homePayloadSchema.parse(response);
        ready.value = true;
        lastFetchedAt.value = Date.now();
        persist();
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
    persist();
  };

  const patchHabits = (summary: HomeHabitsSummary) => {
    const current = payload.value;
    if (!current) return;
    payload.value = {
      ...current,
      habits: summary
    };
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

    const authListenerKey = '__trackerHomeAuthListenerAttached';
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
        const nextUid = typeof uid === 'string' && uid.length > 0 ? uid : null;

        if (evt === 'SIGNED_OUT') {
          const prevUid = lastAuthUid.value ?? authUserId.value;
          lastAuthUid.value = null;
          hydratedForUid.value = null;
          resetLocal(prevUid ?? null);
          return;
        }

        if (evt === 'SIGNED_IN' && nextUid) {
          const prevUid = lastAuthUid.value;
          lastAuthUid.value = nextUid;
          if (prevUid && prevUid !== nextUid) {
            resetLocal(prevUid);
          }
          hydrateFromStorage(nextUid);
        }
      });
    }
  }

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
